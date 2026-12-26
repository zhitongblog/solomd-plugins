// SoloMD Official Dev.to (Forem API v1) Publisher Plugin

function sanitizeDevtoTags(tags) {
  const out = [];
  const seen = new Set();
  for (const raw of Array.isArray(tags) ? tags : []) {
    // Dev.to requires lowercase alphanumeric tags only (max 4, max 30 chars each)
    const clean = String(raw || '')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '')
      .slice(0, 30);
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= 4) break;
  }
  return out;
}

const payload = solomd.payload;

// Read-only connection & credential test via GET /api/users/me (no post created)
if (payload && payload.mode === 'test') {
  solomd.progress(30, 'Testing Dev.to API key…');
  const testResp = await solomd.http.request({
    url: 'https://dev.to/api/users/me',
    method: 'GET',
    headers: {
      'api-key': '${secret.apiKey}',
      Accept: 'application/vnd.forem.api-v1+json',
    },
    timeoutMs: 12000,
  });
  if (!testResp.ok) {
    return {
      success: false,
      status: 'failed',
      message: `Dev.to auth failed (HTTP ${testResp.status}): ${String(testResp.body || '').slice(0, 200)}`,
    };
  }
  let me = {};
  try { me = JSON.parse(testResp.body || '{}'); } catch {}
  if (!me.username && !me.id) {
    return { success: false, status: 'failed', message: 'Dev.to returned an unexpected response.' };
  }
  return {
    success: true,
    status: 'ok',
    message: `Connected to Dev.to as @${me.username || me.name || me.id}`,
  };
}

const isUpdate = Boolean(payload.existingPostId);
const published = payload.publishMode === 'publish';
const canonicalUrl = String(solomd.config.canonicalUrl || '').trim();
const series = String(solomd.config.series || '').trim();
const tags = sanitizeDevtoTags(payload.tags);

const article = {
  title: payload.title || 'Untitled',
  body_markdown: payload.markdown || '',
  published,
  ...(payload.summary ? { description: String(payload.summary).slice(0, 250) } : {}),
  ...(tags.length > 0 ? { tags } : {}),
  ...(canonicalUrl ? { canonical_url: canonicalUrl } : {}),
  ...(series ? { series } : {}),
};

const endpoint = isUpdate
  ? `https://dev.to/api/articles/${encodeURIComponent(payload.existingPostId)}`
  : 'https://dev.to/api/articles';

solomd.progress(45, isUpdate ? 'Updating Dev.to article…' : published ? 'Publishing to Dev.to…' : 'Saving Dev.to draft…');

const resp = await solomd.http.request({
  url: endpoint,
  method: isUpdate ? 'PUT' : 'POST',
  headers: {
    'api-key': '${secret.apiKey}',
    Accept: 'application/vnd.forem.api-v1+json',
    'Content-Type': 'application/json; charset=utf-8',
  },
  body: JSON.stringify({ article }),
  timeoutMs: 30000,
});

if (!resp.ok) {
  throw new Error(`Dev.to API failed (HTTP ${resp.status}): ${resp.body}`);
}

const data = JSON.parse(resp.body || '{}');
const postId = data.id ? String(data.id) : payload.existingPostId;
const url = data.url || 'https://dev.to/dashboard';

return {
  success: true,
  status: published ? 'published' : 'draft_ready',
  postId,
  url,
  message: published
    ? `Published to Dev.to (#${postId || 'ok'})`
    : `Saved draft to Dev.to (#${postId || 'ok'})`,
};
