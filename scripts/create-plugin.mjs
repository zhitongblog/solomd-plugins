#!/usr/bin/env node
/**
 * SoloMD Plugin & Agent Skill Scaffolder
 *
 * Interactive mode:
 *   node scripts/create-plugin.mjs
 *
 * Non-interactive mode:
 *   node scripts/create-plugin.mjs --type openapi --slug yuque --name "语雀发布器 (Yuque)" \
 *     --author "@yourhandle" --homepage "https://github.com/yourhandle" --domain "www.yuque.com"
 *
 *   node scripts/create-plugin.mjs --type unzoo --slug jianshu --name "简书发布器 (Jianshu)" \
 *     --author "@yourhandle" --domain "www.jianshu.com" --publish-url "https://www.jianshu.com/writer"
 *
 *   node scripts/create-plugin.mjs --type skill --slug newsletter-digest --name "Newsletter Digest" \
 *     --author "@yourhandle" --category writing
 */

import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const PLUGINS_DIR = path.join(ROOT, 'plugins');
const SKILLS_DIR = path.join(ROOT, 'skills');

const FQDN_RE = /^(?:\*\.)?[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;
const IPV4_RE = /^\d{1,3}(?:\.\d{1,3}){3}$/;

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const key = a.slice(2);
    const next = argv[i + 1];
    if (!next || next.startsWith('--')) {
      args[key] = 'true';
    } else {
      args[key] = next;
      i += 1;
    }
  }
  return args;
}

function isForbiddenHost(rawHost) {
  const host = String(rawHost || '').trim().toLowerCase().replace(/\.+$/, '');
  if (!host || !host.includes('.')) return true;
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) {
    return true;
  }
  if (host.startsWith('[') || host.includes(':') || IPV4_RE.test(host)) return true;
  return false;
}

function hostMatchesDomainRule(host, rule) {
  const h = String(host || '').trim().toLowerCase().replace(/\.+$/, '');
  const r = String(rule || '').trim().toLowerCase().replace(/\.+$/, '');
  if (!h || !r) return false;
  if (r.startsWith('*.')) {
    const suffix = r.slice(2);
    return suffix.includes('.') && h.endsWith(`.${suffix}`) && h.length > suffix.length + 1;
  }
  return h === r;
}

function validateSlug(raw) {
  const slug = String(raw || '').trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]{1,40}$/.test(slug)) {
    throw new Error(`Invalid slug "${raw}". Use 2-41 lowercase letters, digits, or hyphens (e.g. yuque, notion-blog).`);
  }
  return slug;
}

function validateDomain(raw) {
  const d = String(raw || '').trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0].replace(/\.+$/, '');
  if (!FQDN_RE.test(d)) {
    throw new Error(`Invalid public domain "${raw}". Example: api.example.com`);
  }
  const bare = d.startsWith('*.') ? d.slice(2) : d;
  if (!bare.includes('.') || isForbiddenHost(bare)) {
    throw new Error(`Forbidden or private domain "${raw}". Use a public hostname (e.g. api.example.com).`);
  }
  return d;
}

function validatePublicHttpsUrl(raw, label) {
  if (!raw) return '';
  const trimmed = String(raw).trim();
  if (!trimmed) return '';
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`Invalid ${label} URL: "${raw}"`);
  }
  if (parsed.protocol !== 'https:') {
    throw new Error(`${label} must use https:// (got "${parsed.protocol}")`);
  }
  if (parsed.username || parsed.password) {
    throw new Error(`${label} must not embed credentials in the URL`);
  }
  if (isForbiddenHost(parsed.hostname)) {
    throw new Error(`${label} must point to a public domain (not localhost, local, or raw IP)`);
  }
  return parsed.toString();
}

function sanitizeComment(raw) {
  return String(raw || '').replace(/\*\//g, '* /').replace(/[\r\n]+/g, ' ').trim();
}

function yamlQuotedScalar(raw) {
  return JSON.stringify(String(raw || '').replace(/[\r\n]+/g, ' ').trim());
}

function nextSkillNumber() {
  if (!fs.existsSync(SKILLS_DIR)) return '01';
  const nums = fs
    .readdirSync(SKILLS_DIR)
    .map((f) => /^(\d+)-/.exec(f))
    .filter(Boolean)
    .map((m) => Number(m[1]));
  const max = nums.length ? Math.max(...nums) : 0;
  return String(max + 1).padStart(2, '0');
}

function writeOpenApiPlugin({ slug, name, author, homepage, domain, description }) {
  const dir = path.join(PLUGINS_DIR, `publisher-${slug}`);
  if (fs.existsSync(dir)) {
    throw new Error(`Target plugin directory already exists: ${dir}`);
  }
  fs.mkdirSync(dir, { recursive: true });

  const pluginId = `solomd.publisher.${slug}`;
  const cleanHost = domain.startsWith('*.') ? domain.slice(2) : domain;
  const manifest = {
    manifestVersion: 2,
    id: pluginId,
    name,
    version: '1.0.0',
    author,
    ...(homepage ? { homepage } : {}),
    description: description || `Publish Markdown notes to ${name} via official API.`,
    category: 'publisher',
    minAppVersion: '5.7.0',
    requiresUnzoo: false,
    capabilities: [
      'doc:read',
      'frontmatter:read',
      'assets:read',
      'http:request',
      'secrets:inject',
      'ui:progress',
      'ui:toast',
    ],
    permissions: {
      allowedDomains: [domain],
    },
    config: {
      fields: [
        {
          key: 'apiToken',
          label: 'API Token',
          type: 'secret',
          required: true,
          placeholder: 'Paste your platform API token (stored in OS Keychain)',
        },
      ],
    },
    publishers: [
      {
        id: slug,
        name,
        transport: 'openapi',
        entry: 'main.js',
        supportsDraft: true,
        supportsUpdate: false,
        supportsPlatformImageUpload: false,
        supportsConnectionTest: true,
        contentFormat: 'markdown',
      },
    ],
  };

  const nameLit = JSON.stringify(name);
  const baseUrlLit = JSON.stringify(`https://${cleanHost}`);
  const testUrlLit = JSON.stringify(`https://${cleanHost}/api/me`);
  const postUrlLit = JSON.stringify(`https://${cleanHost}/api/articles`);

  // SoloMD wraps main.js in `async function (solomd, ...) { <script> }` inside a
  // classic Web Worker (NO `export default` syntax — top-level `await` & `return`).
  const mainJs = `// ${sanitizeComment(name)} — SoloMD OpenAPI Publisher Plugin
//
// Security rules:
// - Always call solomd.http.request(...) (direct fetch/XHR is blocked in sandbox).
// - Reference secrets ONLY via \${secret.<key>} placeholders — Rust injects them
//   out-of-band after verifying permissions.allowedDomains.

const PLATFORM_NAME = ${nameLit};
const BASE_URL = ${baseUrlLit};
const payload = solomd.payload;

if (payload && payload.mode === 'test') {
  solomd.progress(30, 'Testing ' + PLATFORM_NAME + ' API token…');
  const testResp = await solomd.http.request({
    method: 'GET',
    url: ${testUrlLit},
    headers: {
      Authorization: 'Bearer \${secret.apiToken}',
      Accept: 'application/json',
    },
    timeoutMs: 12000,
  });
  if (!testResp.ok) {
    return {
      success: false,
      status: 'failed',
      message: PLATFORM_NAME + ' auth failed (HTTP ' + testResp.status + ')',
    };
  }
  return {
    success: true,
    status: 'ok',
    message: 'Connected to ' + PLATFORM_NAME,
  };
}

const isDraft = payload.publishMode !== 'publish';
solomd.progress(45, (isDraft ? 'Saving draft to ' : 'Publishing to ') + PLATFORM_NAME + '…');

const resp = await solomd.http.request({
  method: 'POST',
  url: ${postUrlLit},
  headers: {
    Authorization: 'Bearer \${secret.apiToken}',
    'Content-Type': 'application/json; charset=utf-8',
    Accept: 'application/json',
  },
  body: JSON.stringify({
    title: payload.title || 'Untitled',
    body: payload.markdown || '',
    tags: Array.isArray(payload.tags) ? payload.tags : [],
    published: !isDraft,
  }),
  timeoutMs: 30000,
});

if (!resp.ok) {
  return {
    success: false,
    status: 'failed',
    message: PLATFORM_NAME + ' publish failed (HTTP ' + resp.status + ')',
  };
}

let data = {};
try {
  data = JSON.parse(resp.body || '{}');
} catch {
  // Non-JSON response
}

return {
  success: true,
  status: isDraft ? 'draft_ready' : 'published',
  postId: data.id ? String(data.id) : undefined,
  url: data.url || BASE_URL,
  message: (isDraft ? 'Draft saved on ' : 'Published to ') + PLATFORM_NAME,
};
`;

  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  fs.writeFileSync(path.join(dir, 'main.js'), mainJs, 'utf8');
  return dir;
}

function writeUnzooPlugin({ slug, name, author, homepage, domain, publishUrl, description }) {
  const dir = path.join(PLUGINS_DIR, `publisher-${slug}`);
  if (fs.existsSync(dir)) {
    throw new Error(`Target plugin directory already exists: ${dir}`);
  }
  const cleanHost = domain.startsWith('*.') ? domain.slice(2) : domain;
  const safePublishUrl = publishUrl || `https://${cleanHost}/`;
  const parsedPublish = new URL(safePublishUrl);
  if (!hostMatchesDomainRule(parsedPublish.hostname, domain)) {
    throw new Error(`publishUrl host "${parsedPublish.hostname}" does not match allowed domain "${domain}"`);
  }

  const flowsDir = path.join(dir, 'flows');
  fs.mkdirSync(flowsDir, { recursive: true });

  const pluginId = `solomd.publisher.${slug}`;
  const manifest = {
    manifestVersion: 2,
    id: pluginId,
    name,
    version: '1.0.0',
    author,
    ...(homepage ? { homepage } : {}),
    description:
      description ||
      `Auto-fill ${name} draft via Unzoo Browser using your real logged-in session (draft-first, clipboard fallback when Unzoo is off).`,
    category: 'publisher',
    minAppVersion: '5.7.6',
    requiresUnzoo: true,
    capabilities: [
      'doc:read',
      'frontmatter:read',
      'assets:read',
      'unzoo:invoke',
      'ui:progress',
      'ui:toast',
    ],
    permissions: {
      allowedDomains: [domain],
    },
    config: {
      fields: [
        {
          key: 'profileName',
          label: 'Unzoo Profile (Optional)',
          type: 'string',
          required: false,
          placeholder: 'default',
        },
      ],
    },
    publishers: [
      {
        id: slug,
        name,
        transport: 'unzoo-flow',
        flowEntry: `flows/${slug}.flow.json`,
        publishUrl: safePublishUrl,
        supportsDraft: true,
        supportsUpdate: false,
        supportsPlatformImageUpload: false,
        contentFormat: 'html',
      },
    ],
  };

  // Matches Rust `UnzooFlowSpec` / `UnzooFlowStep` in app/src-tauri/src/unzoo_bridge.rs
  const flow = {
    name: slug,
    displayName: name,
    publishUrl: safePublishUrl,
    loginCheck: {
      method: 'url_contains',
      pattern: 'login',
      message: `SoloMD + Unzoo: 请先在当前窗口登录 ${name}，登录完成后将自动继续填充草稿…`,
      waitSeconds: 180,
    },
    imageRequired: false,
    steps: [
      {
        name: 'wait_editor',
        action: 'wait_for_selector',
        selector: "input[placeholder], textarea, [contenteditable='true']",
        timeoutMs: 15000,
      },
      {
        name: 'fill_title',
        action: 'set_input_value',
        selector: "input[placeholder*='标题'], input[placeholder*='Title']",
        field: 'title',
        optional: true,
        waitAfter: 500,
      },
      {
        name: 'fill_body',
        action: 'set_contenteditable',
        selector: "[contenteditable='true'], .ProseMirror",
        field: 'html',
        format: 'html',
        optional: false,
        waitAfter: 1200,
      },
      {
        name: 'save_draft',
        action: 'click_text',
        text: '保存草稿',
        fallbackTexts: ['Save draft', 'Save Draft'],
        optional: true,
        waitAfter: 1500,
      },
    ],
  };

  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  fs.writeFileSync(path.join(flowsDir, `${slug}.flow.json`), JSON.stringify(flow, null, 2) + '\n', 'utf8');
  return dir;
}

function writeSkill({ slug, name, author, category, description }) {
  fs.mkdirSync(SKILLS_DIR, { recursive: true });
  const prefix = nextSkillNumber();
  const filePath = path.join(SKILLS_DIR, `${prefix}-${slug}.yml`);
  if (fs.existsSync(filePath)) {
    throw new Error(`Target skill file already exists: ${filePath}`);
  }

  const yaml = `name: ${yamlQuotedScalar(name || slug)}
description: ${yamlQuotedScalar(description || `Reusable SoloMD Agent Skill: ${name || slug}`)}
author: ${yamlQuotedScalar(author || '@community')}
category: ${yamlQuotedScalar(category || 'writing')}
trigger: manual
match: "**/*.md"
allow-write: false
write-cap: 5
prompt: |
  Read the active Markdown note carefully and help the author:
  1. Summarize the core message in 2-3 sentences.
  2. Suggest 3 concrete clarity/structure improvements.
  3. Preserve all fenced code blocks, LaTeX math, and frontmatter intact.
`;
  fs.writeFileSync(filePath, yaml, 'utf8');
  return filePath;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const isInteractive = !args.type || !args.slug;

  let rl = null;
  const ask = async (q, fallback = '') => {
    if (!rl) rl = readline.createInterface({ input, output });
    const suffix = fallback ? ` [${fallback}]` : '';
    const ans = (await rl.question(`${q}${suffix}: `)).trim();
    return ans || fallback;
  };

  try {
    const type = (args.type || (await ask('Type (openapi / unzoo / skill)', 'unzoo'))).toLowerCase();
    if (!['openapi', 'unzoo', 'skill'].includes(type)) {
      throw new Error(`Unsupported --type "${type}". Expected openapi, unzoo, or skill.`);
    }

    const slug = validateSlug(args.slug || (await ask('Slug (lowercase, e.g. yuque, weekly-brief)')));
    const name = (args.name || (await ask('Display Name', slug))).trim();
    const author = (args.author || (await ask('Author (e.g. @your-github-handle)', '@community'))).trim();
    const description = (args.description || (isInteractive ? await ask('Short Description', '') : '')).trim();

    let createdPath;
    if (type === 'skill') {
      const category = (args.category || (isInteractive ? await ask('Category (writing / research / automation / coding)', 'writing') : 'writing')).trim();
      createdPath = writeSkill({ slug, name, author, category, description });
    } else {
      const homepage = validatePublicHttpsUrl(
        args.homepage ?? (isInteractive ? await ask('Author Homepage URL (optional, https://...)', '') : ''),
        'homepage',
      );
      const domain = validateDomain(args.domain || (await ask('Allowed Domain (e.g. www.yuque.com)')));
      if (type === 'openapi') {
        createdPath = writeOpenApiPlugin({ slug, name, author, homepage, domain, description });
      } else {
        const defaultUrl = `https://${domain.startsWith('*.') ? domain.slice(2) : domain}/`;
        const publishUrl = validatePublicHttpsUrl(
          args['publish-url'] || (isInteractive ? await ask('Editor Publish URL', defaultUrl) : defaultUrl),
          'publish-url',
        );
        createdPath = writeUnzooPlugin({ slug, name, author, homepage, domain, publishUrl, description });
      }
    }

    console.log(`\n✅ Created: ${path.relative(ROOT, createdPath)}`);
    console.log('\nNext steps:');
    if (type !== 'skill') {
      console.log('  1. Open SoloMD → Settings → Plugins & Publish → "Link Local Dev Folder…" to hot-test.');
    } else {
      console.log('  1. Copy the YAML into <workspace>/.solomd/agents/ to test in SoloMD Agent / Recipes.');
    }
    console.log('  2. Validate:  node sdk/validate.mjs');
    console.log('  3. Build:     node scripts/build-registry.mjs');
    console.log('  4. Open a PR to https://github.com/zhitongblog/solomd-plugins !\n');
  } finally {
    rl?.close();
  }
}

main().catch((err) => {
  console.error(`\n✗ ${err.message}`);
  process.exit(1);
});
