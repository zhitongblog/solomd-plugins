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
const SKILLS_DIR = path.join(ROOT, 'skills');
const DIST_DIR = path.join(ROOT, 'dist');
const PACKAGES_DIR = path.join(DIST_DIR, 'packages');
const DIST_SKILLS_DIR = path.join(DIST_DIR, 'skills');

const BASE_URL = (process.env.PUBLIC_BASE_URL || 'https://plugins.solomd.app').replace(/\/+$/, '');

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

  const safeHomepage = (() => {
    if (typeof manifest.homepage !== 'string' || !manifest.homepage.trim()) return undefined;
    try {
      const u = new URL(manifest.homepage.trim());
      if (u.protocol !== 'https:' || u.username || u.password) return undefined;
      const host = u.hostname.toLowerCase().replace(/\.+$/, '');
      if (
        !host ||
        !host.includes('.') ||
        host === 'localhost' ||
        host.endsWith('.localhost') ||
        host.endsWith('.local') ||
        host.endsWith('.internal') ||
        host.startsWith('[') ||
        host.includes(':') ||
        /^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)
      ) {
        return undefined;
      }
      return u.toString();
    } catch {
      return undefined;
    }
  })();

  entries.push({
    id: manifest.id,
    name: manifest.name,
    version: manifest.version,
    author: manifest.author || 'SoloMD Official',
    ...(safeHomepage ? { homepage: safeHomepage } : {}),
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

// ---- Build Agent Skills Registry (`skills/*.yml` -> `skills-registry.json`) ----
const skillEntries = [];
if (fs.existsSync(SKILLS_DIR)) {
  fs.mkdirSync(DIST_SKILLS_DIR, { recursive: true });
  const skillFiles = fs
    .readdirSync(SKILLS_DIR)
    .filter((f) => /\.ya?ml$/i.test(f))
    .sort((a, b) => a.localeCompare(b, 'en'));

  const readYamlScalar = (raw, key) => {
    const m = new RegExp(`^${key}:\\s*(.+)$`, 'm').exec(raw);
    if (!m) return '';
    return m[1].trim().replace(/^["']|["']$/g, '');
  };
  const readPromptSummary = (raw) => {
    const idx = raw.search(/^prompt:\s*\|?/m);
    if (idx < 0) return '';
    const lines = raw
      .slice(idx)
      .split(/\r?\n/)
      .slice(1)
      .map((l) => l.trim())
      .filter(Boolean);
    return (lines[0] || '').slice(0, 140);
  };

  for (const file of skillFiles) {
    const abs = path.join(SKILLS_DIR, file);
    const buf = fs.readFileSync(abs);
    const raw = buf.toString('utf8');
    const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
    fs.copyFileSync(abs, path.join(DIST_SKILLS_DIR, file));

    const slug = file.replace(/\.ya?ml$/i, '');
    const name = readYamlScalar(raw, 'name') || slug;
    const trigger = readYamlScalar(raw, 'trigger') || 'manual';
    const description = readYamlScalar(raw, 'description') || readPromptSummary(raw);
    const author = readYamlScalar(raw, 'author') || 'SoloMD Official';
    const category = readYamlScalar(raw, 'category') || 'automation';
    const match = readYamlScalar(raw, 'match');
    const allowWrite = readYamlScalar(raw, 'allow-write') === 'true';

    skillEntries.push({
      id: `solomd.skill.${slug.replace(/^\d+-/, '')}`,
      file,
      name,
      trigger,
      match,
      allowWrite,
      author,
      category,
      description,
      downloadUrl: `${BASE_URL}/skills/${file}`,
      githubUrl: `https://github.com/zhitongblog/solomd-plugins/blob/main/skills/${file}`,
      sha256,
    });
  }

  const skillsPackBuf = createDeterministicZip(SKILLS_DIR);
  const skillsPackName = 'solomd-skills-all.zip';
  fs.writeFileSync(path.join(DIST_SKILLS_DIR, skillsPackName), skillsPackBuf);
  const skillsPackSha = crypto.createHash('sha256').update(skillsPackBuf).digest('hex');

  const skillsRegistry = {
    schemaVersion: 1,
    updatedAt: registry.updatedAt,
    bundleUrl: `${BASE_URL}/skills/${skillsPackName}`,
    bundleSha256: skillsPackSha,
    skills: skillEntries,
  };
  const skillsJson = JSON.stringify(skillsRegistry, null, 2) + '\n';
  fs.writeFileSync(path.join(ROOT, 'skills-registry.json'), skillsJson, 'utf8');
  fs.writeFileSync(path.join(DIST_DIR, 'skills-registry.json'), skillsJson, 'utf8');
  console.log(`  ✨ Packaged ${skillEntries.length} Agent Skill(s) -> skills-registry.json + ${skillsPackName}`);
}

// ---- CORS headers for Cloudflare Pages ----
fs.writeFileSync(
  path.join(DIST_DIR, '_headers'),
  `/*\n  Access-Control-Allow-Origin: *\n  Access-Control-Allow-Methods: GET, HEAD, OPTIONS\n`,
  'utf8',
);

// ---- Visual Storefront index.html at https://solomd-plugins.pages.dev/ ----
const escHtml = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const pluginCards = entries
  .map(
    (p) => `
      <article class="card">
        <div class="card__top">
          <strong>${escHtml(p.name)}</strong>
          <span class="tag">${p.requiresUnzoo ? 'Unzoo' : 'OpenAPI'} · v${escHtml(p.version)}</span>
        </div>
        <p>${escHtml(p.description)}</p>
        <div class="meta"><code>${escHtml(p.id)}</code> · <a href="${escHtml(p.downloadUrl)}">Download .solomd-plugin</a></div>
      </article>`,
  )
  .join('\n');

const skillCards = skillEntries
  .map(
    (s) => `
      <article class="card">
        <div class="card__top">
          <strong>${escHtml(s.name)}</strong>
          <span class="tag">${escHtml(s.trigger)}</span>
        </div>
        <p>${escHtml(s.description)}</p>
        <div class="meta"><code>${escHtml(s.file)}</code> · <a href="${escHtml(s.downloadUrl)}">Raw YAML</a> · <a href="${escHtml(s.githubUrl)}" target="_blank" rel="noopener">GitHub</a></div>
      </article>`,
  )
  .join('\n');

const indexHtml = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>SoloMD Plugins &amp; Skills Registry</title>
  <style>
    :root { color-scheme: light dark; --bg: #0f1115; --card: #171a21; --bd: #282d38; --fg: #eef2f7; --muted: #98a2b3; --accent: #ff9f40; }
    @media (prefers-color-scheme: light) { :root { --bg: #f8fafc; --card: #ffffff; --bd: #e2e8f0; --fg: #0f172a; --muted: #475569; --accent: #d97706; } }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: system-ui, -apple-system, "Segoe UI", "PingFang SC", sans-serif; background: var(--bg); color: var(--fg); line-height: 1.6; }
    main { max-width: 1040px; margin: 0 auto; padding: 40px 20px 72px; }
    h1 { margin: 0 0 10px; font-size: clamp(1.8rem, 3.2vw, 2.5rem); }
    h2 { margin: 40px 0 14px; font-size: 1.35rem; }
    .lead { color: var(--muted); max-width: 720px; margin: 0 0 22px; }
    .actions { display: flex; flex-wrap: wrap; gap: 10px; margin-bottom: 28px; }
    .btn { display: inline-flex; align-items: center; gap: 6px; padding: 9px 15px; border-radius: 8px; border: 1px solid var(--bd); background: var(--card); color: var(--fg); text-decoration: none; font-size: 14px; font-weight: 600; }
    .btn--primary { background: var(--accent); border-color: var(--accent); color: #111827; }
    .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 14px; }
    .card { background: var(--card); border: 1px solid var(--bd); border-radius: 12px; padding: 16px; display: flex; flex-direction: column; gap: 8px; }
    .card__top { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
    .card p { margin: 0; font-size: 13.5px; color: var(--muted); flex: 1; }
    .tag { font-size: 11px; padding: 2px 8px; border-radius: 999px; border: 1px solid var(--bd); color: var(--accent); font-family: ui-monospace, monospace; white-space: nowrap; }
    .meta { font-size: 12px; color: var(--muted); }
    .meta a { color: var(--accent); text-decoration: none; }
    code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; }
  </style>
</head>
<body>
  <main>
    <h1>SoloMD Plugins &amp; Skills Registry</h1>
    <p class="lead">官方与社区插件仓库（SHA-256 校验 · 热更新分发）及 Agent Skills（单 YAML 文件即可投稿）。欢迎提交你的发布插件或写作 / 科研 / 复盘 Skill！</p>
    <div class="actions">
      <a class="btn btn--primary" href="https://solomd.app/zh/plugins/">打开官网插件与 Skill 市场 →</a>
      <a class="btn" href="https://github.com/zhitongblog/solomd-plugins/issues/new?template=submit-skill.yml" target="_blank" rel="noopener">✨ 提交 Agent Skill</a>
      <a class="btn" href="https://github.com/zhitongblog/solomd-plugins/issues/new?template=submit-plugin.yml" target="_blank" rel="noopener">🔌 提交插件</a>
      <a class="btn" href="./registry.json">registry.json</a>
      <a class="btn" href="./skills-registry.json">skills-registry.json</a>
      <a class="btn" href="./skills/solomd-skills-all.zip">⬇ 下载全部 Skills (.zip)</a>
    </div>

    <h2>🔌 Official Plugins (${entries.length})</h2>
    <div class="grid">${pluginCards}</div>

    <h2>✨ Agent Skills / Recipes (${skillEntries.length})</h2>
    <div class="grid">${skillCards}</div>
  </main>
</body>
</html>
`;
fs.writeFileSync(path.join(DIST_DIR, 'index.html'), indexHtml, 'utf8');

console.log(`\n✅ Built ${entries.length} plugin(s), ${skillEntries.length} skill(s), registry.json, skills-registry.json & index.html`);
