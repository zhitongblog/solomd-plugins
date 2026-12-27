#!/usr/bin/env node
/**
 * Validates every plugin directory under `plugins/` against the SoloMD Plugin v2 schema
 * and security invariants (valid IDs, no wildcard TLD domains, existing entry/flow files,
 * valid JSON flows, draft-safety).
 */

import fs from 'node:fs';
import path from 'node:path';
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
      const entryFile = path.join(dirPath, pub.entry || 'main.js');
      if (!fs.existsSync(entryFile)) fail(dirName, `missing openapi entry file: ${pub.entry || 'main.js'}`);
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
      const flowFile = path.join(dirPath, pub.flowEntry);
      if (!fs.existsSync(flowFile)) {
        fail(dirName, `missing flowEntry file: ${pub.flowEntry}`);
      } else {
        try {
          const flow = JSON.parse(fs.readFileSync(flowFile, 'utf8'));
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

if (errors > 0) {
  console.error(`\nValidation failed with ${errors} error(s).`);
  process.exit(1);
}
console.log(`\n✅ All ${dirs.length} plugin(s) validated cleanly.`);
