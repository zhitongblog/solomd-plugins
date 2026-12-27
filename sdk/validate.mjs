#!/usr/bin/env node
/**
 * Validates every plugin directory under `plugins/` against the SoloMD Plugin v2 schema
 * and security invariants (valid IDs, no wildcard TLD domains, existing entry/flow files,
 * valid JSON flows, draft-safety).
 */

import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const PLUGINS_DIR = path.join(ROOT, 'plugins');

const ALLOWED_CAPS = new Set([
  'doc:read',
  'doc:write',
  'frontmatter:read',
  'frontmatter:write',
  'assets:read',
  'http:request',
  'secrets:inject',
  'unzoo:invoke',
  'ui:progress',
  'ui:toast',
]);

const ALLOWED_FLOW_ACTIONS = new Set([
  'navigate',
  'wait_for_selector',
  'click_text',
  'click_selector',
  'upload_file',
  'set_input_value',
  'set_contenteditable',
  'set_codemirror_value',
]);

function isForbiddenDomainRule(rule) {
  const d = String(rule || '').trim().toLowerCase();
  if (!d || d.includes('/') || d.includes(':') || /\s/.test(d)) return true;
  if (d === 'localhost' || d.endsWith('.localhost') || d.endsWith('.local')) return true;
  if (/^(0\.|127\.|10\.|169\.254\.|192\.168\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|172\.(1[6-9]|2\d|3[01])\.)/.test(d)) {
    return true;
  }
  if (d.startsWith('[') || d.includes('::')) return true;
  return false;
}

function hostMatchesRule(host, rule) {
  const h = String(host || '').trim().toLowerCase();
  const r = String(rule || '').trim().toLowerCase();
  if (!h || !r) return false;
  if (r.startsWith('*.')) {
    const suffix = r.slice(2);
    if (!suffix.includes('.')) return false;
    return h.endsWith(`.${suffix}`) && h.length > suffix.length + 1;
  }
  return h === r;
}

function urlMatchesAllowedDomains(rawUrl, domains) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
  return domains.some((rule) => hostMatchesRule(parsed.hostname, rule));
}

const IPV4_RE = /^\d{1,3}(?:\.\d{1,3}){3}$/;

function isValidHomepageUrl(raw) {
  if (raw === undefined || raw === null || raw === '') return true;
  if (typeof raw !== 'string') return false;
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== 'https:') return false;
    if (u.username || u.password) return false;
    const host = u.hostname.toLowerCase().replace(/\.+$/, '');
    if (!host || !host.includes('.')) return false;
    if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) {
      return false;
    }
    if (host.startsWith('[') || host.includes(':') || IPV4_RE.test(host)) return false;
    return true;
  } catch {
    return false;
  }
}

function resolveContainedFile(dirPath, relFile) {
  const resolved = path.resolve(dirPath, relFile);
  const rel = path.relative(dirPath, resolved);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
    return null;
  }
  return resolved;
}

function stripJsComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:\\])\/\/[^\n]*/g, '$1');
}

function scanOpenApiScriptSecurity(pluginName, relFile, src) {
  // Parse-only check matching plugin-sandbox.js classic worker wrapper
  try {
    new vm.Script(`(async function(solomd) {\n${src}\n});`, { filename: `${pluginName}/${relFile}` });
  } catch (err) {
    fail(pluginName, `${relFile}: syntax error inside SoloMD sandbox wrapper (note: do not use export/import): ${err.message}`);
  }

  const code = stripJsComments(src);
  if (/(?<![.\w$])eval\s*(?:\?\.)?\(/.test(code) || /(?<![.\w$])(?:new\s+)?Function\s*(?:\?\.)?\(/.test(code)) {
    fail(pluginName, `${relFile}: dynamic code execution (eval / Function) is forbidden`);
  }
  if (
    /(?<![.\w$])fetch\s*(?:\?\.)?\(/.test(code) ||
    /\b(?:XMLHttpRequest|WebSocket|EventSource)\b/.test(code)
  ) {
    fail(pluginName, `${relFile}: direct network APIs are forbidden — use solomd.http.request()`);
  }
  // Reject hardcoded secret tokens (allows `${secret.foo}` placeholders)
  if (/(?:sk-[A-Za-z0-9_-]{20,}|gh[ops]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|xox[baprs]-[A-Za-z0-9-]{10,}|AKIA[0-9A-Z]{16})/.test(code)) {
    fail(pluginName, `${relFile}: appears to contain a hardcoded API secret — use \${secret.<key>} instead`);
  }
}

let errors = 0;
const seenIds = new Set();

function fail(pluginName, msg) {
  console.error(`  ✗ [${pluginName}] ${msg}`);
  errors += 1;
}

const dirs = fs
  .readdirSync(PLUGINS_DIR, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name)
  .sort();

if (dirs.length === 0) {
  console.error('No plugins found under plugins/');
  process.exit(1);
}

for (const dirName of dirs) {
  const dirPath = path.join(PLUGINS_DIR, dirName);
  const manifestPath = path.join(dirPath, 'manifest.json');
  if (!fs.existsSync(manifestPath)) {
    fail(dirName, 'missing manifest.json');
    continue;
  }
  let m;
  try {
    m = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  } catch (err) {
    fail(dirName, `invalid JSON in manifest.json: ${err.message}`);
    continue;
  }

  if (m.manifestVersion !== 2) fail(dirName, 'manifestVersion must be 2');
  if (!m.id || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,94}[a-zA-Z0-9]$/.test(m.id) || m.id.includes('..')) {
    fail(dirName, `invalid plugin id: ${m.id}`);
  } else if (seenIds.has(m.id)) {
    fail(dirName, `duplicate plugin id: ${m.id}`);
  } else {
    seenIds.add(m.id);
  }
  if (!m.name || typeof m.name !== 'string') fail(dirName, 'missing name');
  if (!m.version || !/^\d+\.\d+\.\d+/.test(m.version)) fail(dirName, `invalid semver version: ${m.version}`);
  if (!isValidHomepageUrl(m.homepage)) {
    fail(dirName, `invalid homepage URL (must be public https://): ${m.homepage}`);
  }

  for (const cap of m.capabilities ?? []) {
    if (!ALLOWED_CAPS.has(cap)) fail(dirName, `unknown capability: ${cap}`);
  }

  const caps = new Set(m.capabilities ?? []);
  const domains = m.permissions?.allowedDomains ?? [];
  const allowedUnzooPlugins = new Set(m.permissions?.allowedUnzooPlugins ?? []);
  for (const d of domains) {
    if (d.startsWith('*.') && !d.slice(2).includes('.')) {
      fail(dirName, `bare TLD wildcard forbidden in allowedDomains: ${d}`);
    }
    if (isForbiddenDomainRule(d)) {
      fail(dirName, `private/loopback/invalid domain forbidden in allowedDomains: ${d}`);
    }
  }

  // Validate config.fields uniqueness & secret capability consistency
  const fieldKeys = new Set();
  for (const f of m.config?.fields ?? []) {
    if (!f.key || !/^[a-zA-Z0-9_.-]+$/.test(f.key)) {
      fail(dirName, `invalid config field key: ${f.key}`);
    } else if (fieldKeys.has(f.key)) {
      fail(dirName, `duplicate config field key: ${f.key}`);
    } else {
      fieldKeys.add(f.key);
    }
    if (f.type === 'secret' && !caps.has('secrets:inject')) {
      fail(dirName, `secret config field "${f.key}" requires secrets:inject capability`);
    }
  }

  for (const pub of m.publishers ?? []) {
    if (!pub.id || !pub.name) fail(dirName, 'publisher entry missing id or name');
    if (pub.transport === 'openapi') {
      const entryRel = pub.entry || 'main.js';
      const entryFile = resolveContainedFile(dirPath, entryRel);
      if (!entryFile) {
        fail(dirName, `openapi entry path escapes plugin directory: ${entryRel}`);
      } else if (!fs.existsSync(entryFile)) {
        fail(dirName, `missing openapi entry file: ${entryRel}`);
      } else {
        const src = fs.readFileSync(entryFile, 'utf8');
        scanOpenApiScriptSecurity(dirName, entryRel, src);
      }
      if (!caps.has('http:request')) {
        fail(dirName, 'openapi publisher must declare http:request capability');
      }
      if (domains.length === 0) {
        fail(dirName, 'openapi publisher must declare at least one allowedDomains rule');
      }
    }
    if (pub.transport === 'unzoo-plugin' || pub.transport === 'unzoo-flow') {
      if (!caps.has('unzoo:invoke')) {
        fail(dirName, `${pub.transport} publisher must declare unzoo:invoke capability`);
      }
    }
    if (pub.transport === 'unzoo-plugin') {
      if (!pub.unzooPluginId) {
        fail(dirName, 'unzoo-plugin publisher missing unzooPluginId');
      } else if (!allowedUnzooPlugins.has(pub.unzooPluginId)) {
        fail(dirName, `unzooPluginId "${pub.unzooPluginId}" must be listed in permissions.allowedUnzooPlugins`);
      }
    }
    if (pub.flowEntry) {
      const flowFile = resolveContainedFile(dirPath, pub.flowEntry);
      if (!flowFile) {
        fail(dirName, `flowEntry path escapes plugin directory: ${pub.flowEntry}`);
      } else if (!fs.existsSync(flowFile)) {
        fail(dirName, `missing flowEntry file: ${pub.flowEntry}`);
      } else {
        try {
          const flow = JSON.parse(fs.readFileSync(flowFile, 'utf8'));
          if (!flow.name || typeof flow.name !== 'string' || !flow.name.trim()) {
            fail(dirName, `${pub.flowEntry}: missing required string "name" field (required by Rust UnzooFlowSpec)`);
          }
          if (!flow.publishUrl) {
            fail(dirName, `${pub.flowEntry}: missing publishUrl`);
          } else if (!urlMatchesAllowedDomains(flow.publishUrl, domains)) {
            fail(dirName, `${pub.flowEntry}: publishUrl "${flow.publishUrl}" does not match permissions.allowedDomains`);
          }
          if (flow.publishUrlConfigKey && !fieldKeys.has(flow.publishUrlConfigKey)) {
            fail(dirName, `${pub.flowEntry}: publishUrlConfigKey "${flow.publishUrlConfigKey}" not declared in config.fields`);
          }
          if (!Array.isArray(flow.steps) || flow.steps.length === 0) {
            fail(dirName, `${pub.flowEntry}: steps must be a non-empty array`);
          }
          let prevSwitchedTab = false;
          for (const st of flow.steps ?? []) {
            if (!ALLOWED_FLOW_ACTIONS.has(st.action)) {
              fail(dirName, `${pub.flowEntry}: unsupported action "${st.action}" in step "${st.name}"`);
            }
            if (st.value !== undefined) {
              fail(dirName, `${pub.flowEntry}: step "${st.name}" uses unsupported "value" key — use "field" (title|summary|html|markdown|content|tags) instead`);
            }
            if (st.action === 'navigate') {
              if (!st.url) {
                fail(dirName, `${pub.flowEntry}: navigate step "${st.name}" missing url`);
              } else if (!urlMatchesAllowedDomains(st.url, domains)) {
                fail(dirName, `${pub.flowEntry}: navigate step "${st.name}" url "${st.url}" does not match permissions.allowedDomains`);
              }
            }
            if (st.switchToNewTab) {
              if (prevSwitchedTab) {
                fail(dirName, `${pub.flowEntry}: consecutive switchToNewTab steps ("${st.name}") can clobber newly opened tab — use fallbackTexts in one step instead`);
              }
              const ver = String(m.minAppVersion || '0.0.0').split('.').map(Number);
              const isAtLeast576 = ver[0] > 5 || (ver[0] === 5 && (ver[1] > 7 || (ver[1] === 7 && (ver[2] || 0) >= 6)));
              if (!isAtLeast576) {
                fail(dirName, `${pub.flowEntry}: step "${st.name}" uses switchToNewTab and requires minAppVersion >= "5.7.6"`);
              }
            }
            prevSwitchedTab = Boolean(st.switchToNewTab);
          }
        } catch (err) {
          fail(dirName, `invalid JSON in ${pub.flowEntry}: ${err.message}`);
        }
      }
    }
  }

  console.log(`  ✓ ${m.id}@${m.version} (${m.name})`);
}

// Validate single-YAML Agent Skills under skills/
const SKILLS_DIR = path.join(ROOT, 'skills');
const ALLOWED_SKILL_TRIGGERS = new Set(['manual', 'on-save', 'on-tag-add', 'on-commit', 'schedule']);
const seenSkillIds = new Set();
let skillCount = 0;
if (fs.existsSync(SKILLS_DIR)) {
  const skillFiles = fs
    .readdirSync(SKILLS_DIR)
    .filter((f) => /\.ya?ml$/i.test(f))
    .sort();
  for (const file of skillFiles) {
    skillCount += 1;
    const slug = file.replace(/\.ya?ml$/i, '').replace(/^\d+-/, '');
    const skillId = `solomd.skill.${slug}`;
    if (seenSkillIds.has(skillId)) {
      fail(`skills/${file}`, `duplicate skill id derived from filename: ${skillId}`);
    } else {
      seenSkillIds.add(skillId);
    }
    const raw = fs.readFileSync(path.join(SKILLS_DIR, file), 'utf8');
    const getScalar = (key) => {
      const m = new RegExp(`^${key}:\\s*(.+)$`, 'm').exec(raw);
      if (!m) return '';
      let v = m[1].trim();
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
        return v.slice(1, -1).trim();
      }
      return v.replace(/\s+#.*$/, '').trim();
    };
    const name = getScalar('name');
    const trigger = getScalar('trigger') || 'manual';
    const writeCapStr = getScalar('write-cap');
    if (!name) fail(`skills/${file}`, 'missing required "name:" field');
    if (!ALLOWED_SKILL_TRIGGERS.has(trigger)) {
      fail(`skills/${file}`, `unsupported trigger "${trigger}"`);
    }
    const promptMatch = /^prompt:\s*(.*)$/m.exec(raw);
    if (!promptMatch) {
      fail(`skills/${file}`, 'missing required "prompt:" section');
    } else {
      const rest = raw.slice(promptMatch.index + promptMatch[0].length);
      const inlinePrompt = promptMatch[1].replace(/^[|>][-+]?\s*/, '').trim();
      const indentedLines = rest
        .split(/\r?\n/)
        .filter((l) => /^\s+\S/.test(l));
      if (!inlinePrompt && indentedLines.length === 0) {
        fail(`skills/${file}`, 'prompt section must not be empty');
      }
    }
    if (writeCapStr) {
      const n = Number(writeCapStr);
      if (!Number.isInteger(n) || n < 0 || n > 25) {
        fail(`skills/${file}`, `write-cap (${writeCapStr}) must be an integer between 0 and 25`);
      }
    }
  }
}

if (errors > 0) {
  console.error(`\nValidation failed with ${errors} error(s).`);
  process.exit(1);
}
console.log(`\n✅ All ${dirs.length} plugin(s) and ${skillCount} skill(s) validated cleanly.`);
