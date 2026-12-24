#!/usr/bin/env node
/**
 * Packages every plugin under `plugins/<dir>/` into `dist/packages/<id>-<version>.solomd-plugin`
 * using a deterministic pure-Node ZIP writer (fixed DOS timestamp, sorted POSIX paths,
 * zero external binary dependency -> identical SHA-256 across macOS / Linux / Windows),
 * computes SHA-256 digests, and writes `registry.json` + `dist/registry.json`.
 *
 * Usage:
 *   PUBLIC_BASE_URL=https://plugins.solomd.app node scripts/build-registry.mjs
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const PLUGINS_DIR = path.join(ROOT, 'plugins');
const DIST_DIR = path.join(ROOT, 'dist');
const PACKAGES_DIR = path.join(DIST_DIR, 'packages');

const BASE_URL = (process.env.PUBLIC_BASE_URL || 'https://solomd-plugins.pages.dev').replace(/\/+$/, '');

// Standard IEEE 802.3 CRC-32 lookup table
const CRC32_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  CRC32_TABLE[i] = c >>> 0;
}

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC32_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function collectFiles(rootDir, relDir = '') {
  const out = [];
  const fullDir = relDir ? path.join(rootDir, relDir) : rootDir;
  const items = fs.readdirSync(fullDir, { withFileTypes: true }).sort((a, b) =>
    a.name.localeCompare(b.name, 'en'),
  );
  for (const item of items) {
    if (item.name === '.DS_Store' || item.name === 'Thumbs.db') continue;
    if (item.isSymbolicLink()) {
      throw new Error(`Refusing to package symlink inside plugin: ${path.join(relDir, item.name)}`);
    }
    const relPath = relDir ? `${relDir}/${item.name}` : item.name;
    if (item.isDirectory()) {
      out.push(...collectFiles(rootDir, relPath));
    } else if (item.isFile()) {
      out.push({ relPath, absPath: path.join(fullDir, item.name) });
    }
  }
  return out;
}

/**
 * Pure-Node deterministic ZIP writer (PKWARE 2.0, deflate level 9, fixed DOS time 1980-01-01 00:00:00).
 */
function createDeterministicZip(rootDir) {
  const files = collectFiles(rootDir);
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  // Fixed DOS date (1980-01-01 => 0x0021) & time (00:00:00 => 0x0000) for reproducible builds
  const DOS_TIME = 0x0000;
  const DOS_DATE = 0x0021;

  for (const f of files) {
    const nameBuf = Buffer.from(f.relPath, 'utf8');
    const raw = fs.readFileSync(f.absPath);
    const crc = crc32(raw);
    const deflated = zlib.deflateRawSync(raw, { level: 9 });
    const useDeflate = deflated.length < raw.length;
    const data = useDeflate ? deflated : raw;
    const method = useDeflate ? 8 : 0;

    // Local file header (30 bytes + filename)
    const lfh = Buffer.alloc(30);
    lfh.writeUInt32LE(0x04034b50, 0); // signature
    lfh.writeUInt16LE(20, 4); // version needed
    lfh.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    lfh.writeUInt16LE(method, 8);
    lfh.writeUInt16LE(DOS_TIME, 10);
    lfh.writeUInt16LE(DOS_DATE, 12);
    lfh.writeUInt32LE(crc, 14);
    lfh.writeUInt32LE(data.length, 18);
    lfh.writeUInt32LE(raw.length, 22);
    lfh.writeUInt16LE(nameBuf.length, 26);
    lfh.writeUInt16LE(0, 28); // extra len

    localParts.push(lfh, nameBuf, data);

    // Central directory header (46 bytes + filename)
    const cdh = Buffer.alloc(46);
    cdh.writeUInt32LE(0x02014b50, 0); // signature
    cdh.writeUInt16LE(0x0314, 4); // version made by (Unix, 2.0)
    cdh.writeUInt16LE(20, 6); // version needed
    cdh.writeUInt16LE(0x0800, 8); // UTF-8 flag
    cdh.writeUInt16LE(method, 10);
    cdh.writeUInt16LE(DOS_TIME, 12);
    cdh.writeUInt16LE(DOS_DATE, 14);
    cdh.writeUInt32LE(crc, 16);
    cdh.writeUInt32LE(data.length, 20);
    cdh.writeUInt32LE(raw.length, 24);
    cdh.writeUInt16LE(nameBuf.length, 28);
    cdh.writeUInt16LE(0, 30); // extra len
    cdh.writeUInt16LE(0, 32); // comment len
    cdh.writeUInt16LE(0, 34); // disk number
    cdh.writeUInt16LE(0, 36); // internal attrs
    cdh.writeUInt32LE((0o100644 << 16) >>> 0, 38); // external attrs (-rw-r--r--)
    cdh.writeUInt32LE(offset, 42); // relative offset of local header

    centralParts.push(cdh, nameBuf);
    offset += lfh.length + nameBuf.length + data.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); // EOCD signature
  eocd.writeUInt16LE(0, 4); // disk number
  eocd.writeUInt16LE(0, 6); // central dir start disk
  eocd.writeUInt16LE(files.length, 8); // entries on this disk
  eocd.writeUInt16LE(files.length, 10); // total entries
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20); // comment len

  return Buffer.concat([...localParts, centralDir, eocd]);
}

fs.rmSync(DIST_DIR, { recursive: true, force: true });
fs.mkdirSync(PACKAGES_DIR, { recursive: true });

const dirs = fs
  .readdirSync(PLUGINS_DIR, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name)
  .sort();

const entries = [];

for (const dirName of dirs) {
  const pluginDir = path.join(PLUGINS_DIR, dirName);
  const manifest = JSON.parse(fs.readFileSync(path.join(pluginDir, 'manifest.json'), 'utf8'));
  const archiveName = `${manifest.id}-${manifest.version}.solomd-plugin`;
  const archivePath = path.join(PACKAGES_DIR, archiveName);

  const buf = createDeterministicZip(pluginDir);
  fs.writeFileSync(archivePath, buf);
  const sha256 = crypto.createHash('sha256').update(buf).digest('hex');

  entries.push({
    id: manifest.id,
    name: manifest.name,
    version: manifest.version,
    author: manifest.author || 'SoloMD Official',
    description: manifest.description || '',
    category: manifest.category || 'publisher',
    requiresUnzoo: Boolean(manifest.requiresUnzoo),
    capabilities: manifest.capabilities || [],
    allowedDomains: manifest.permissions?.allowedDomains || [],
    downloadUrl: `${BASE_URL}/packages/${archiveName}`,
    sha256,
    minAppVersion: manifest.minAppVersion || '5.6.8',
  });

  console.log(`  📦 ${archiveName} (${buf.length} bytes, sha256=${sha256.slice(0, 12)}…)`);
}

const registry = {
  schemaVersion: 2,
  updatedAt: new Date().toISOString(),
  plugins: entries,
};

const json = JSON.stringify(registry, null, 2) + '\n';
fs.writeFileSync(path.join(ROOT, 'registry.json'), json, 'utf8');
fs.writeFileSync(path.join(DIST_DIR, 'registry.json'), json, 'utf8');

console.log(`\n✅ Built ${entries.length} deterministic plugin package(s) and wrote registry.json`);
