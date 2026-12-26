// SoloMD Official Mastodon REST API Auto-Thread & Media Publisher Plugin

function splitIntoToots(title, bodyText, maxChars, maxPosts) {
  const combined = [title, bodyText].filter((s) => s && s.trim()).join('\n\n').trim();
  if (!combined) return [];
  const budget = Math.max(120, maxChars - 10);
  const paras = combined.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  const chunks = [];
  let cur = '';

  const pushChunk = (text) => {
    const clean = text.trim();
    if (!clean) return;
    if (clean.length <= budget) {
      chunks.push(clean);
      return;
    }
    let rem = clean;
    while (rem.length > budget) {
      let cut = rem.lastIndexOf(' ', budget);
      if (cut < Math.floor(budget * 0.5)) cut = budget;
      chunks.push(rem.slice(0, cut).trim());
      rem = rem.slice(cut).trim();
    }
    if (rem) chunks.push(rem);
  };

  for (const p of paras) {
    if (!cur) {
      if (p.length <= budget) cur = p;
      else pushChunk(p);
    } else if (cur.length + 2 + p.length <= budget) {
      cur = `${cur}\n\n${p}`;
    } else {
      pushChunk(cur);
      cur = p.length <= budget ? p : '';
      if (!cur) pushChunk(p);
    }
  }
  if (cur) pushChunk(cur);

  const limited = chunks.slice(0, maxPosts);
  if (limited.length <= 1) return limited;
  return limited.map((c, idx) => `${c}\n(${idx + 1}/${limited.length})`);
}

const instanceUrl = String(solomd.config.instanceUrl || 'https://mastodon.social').trim().replace(/\/+$/, '');
if (!/^https:\/\/[a-z0-9.-]+$/i.test(instanceUrl)) {
  return { success: false, status: 'failed', message: 'Invalid Mastodon instance URL. Use https://mastodon.social etc.' };
}

const maxChars = Math.min(5000, Math.max(200, parseInt(String(solomd.config.maxCharLimit || '480'), 10) || 480));
const payload = solomd.payload;

// Read-only connection & credential test via verify_credentials (no toot posted)
if (payload && payload.mode === 'test') {
  solomd.progress(30, 'Testing Mastodon token…');
  const testResp = await solomd.http.request({
    url: `${instanceUrl}/api/v1/accounts/verify_credentials`,
    method: 'GET',
    headers: {
      Authorization: 'Bearer ${secret.accessToken}',
    },
    timeoutMs: 12000,
  });
  if (!testResp.ok) {
    return {
      success: false,
      status: 'failed',
      message: `Mastodon auth failed (HTTP ${testResp.status}): ${String(testResp.body || '').slice(0, 200)}`,
    };
  }
  let acct = {};
  try { acct = JSON.parse(testResp.body || '{}'); } catch {}
  if (!acct.id && !acct.acct) {
    return { success: false, status: 'failed', message: 'Mastodon returned an unexpected response.' };
  }
  return {
    success: true,
    status: 'ok',
    url: acct.url || undefined,
    message: `Connected to ${instanceUrl} as @${acct.acct || acct.username || acct.id}`,
  };
}

const toots = splitIntoToots(payload.title || '', payload.plainText || payload.markdown || '', maxChars, 10);
if (toots.length === 0) {
  return { success: false, status: 'failed', message: 'Note content is empty.' };
}

const isDraft = payload.publishMode !== 'publish';
const visibility = isDraft ? 'direct' : String(solomd.config.visibility || 'public');
const assets = (Array.isArray(payload.assets) ? payload.assets : []).slice(0, 4);

// 1. Upload up to 4 local images via /api/v2/media
const mediaIds = [];
for (let i = 0; i < assets.length; i++) {
  const asset = assets[i];
  solomd.progress(15 + Math.round(((i + 1) / Math.max(1, assets.length)) * 35), `Uploading Mastodon media (${i + 1}/${assets.length})…`);
  const mediaResp = await solomd.http.request({
    url: `${instanceUrl}/api/v2/media`,
    method: 'POST',
    headers: {
      Authorization: 'Bearer ${secret.accessToken}',
    },
    multipartFields: asset.alt ? { description: String(asset.alt).slice(0, 1000) } : {},
    multipartFiles: [
      {
        field: 'file',
        localPath: asset.localPath,
        fileName: asset.fileName,
        mimeType: asset.mimeType || 'image/png',
      },
    ],
    timeoutMs: 45000,
  });
  if (!mediaResp.ok) {
    throw new Error(`Mastodon media upload failed (HTTP ${mediaResp.status}): ${mediaResp.body}`);
  }
  const mediaJson = JSON.parse(mediaResp.body || '{}');
  if (mediaJson.id) mediaIds.push(String(mediaJson.id));
}

// 2. Post statuses sequentially as a thread
let rootId = '';
let rootUrl = '';
let prevId = '';

for (let i = 0; i < toots.length; i++) {
  solomd.progress(55 + Math.round(((i + 1) / toots.length) * 40), `Posting to Mastodon (${i + 1}/${toots.length})…`);
  const statusResp = await solomd.http.request({
    url: `${instanceUrl}/api/v1/statuses`,
    method: 'POST',
    headers: {
      Authorization: 'Bearer ${secret.accessToken}',
      'Content-Type': 'application/json; charset=utf-8',
    },
    body: JSON.stringify({
      status: toots[i],
      visibility,
      ...(i === 0 && mediaIds.length > 0 ? { media_ids: mediaIds } : {}),
      ...(prevId ? { in_reply_to_id: prevId } : {}),
    }),
    timeoutMs: 25000,
  });
  if (!statusResp.ok) {
    throw new Error(`Mastodon status failed on post ${i + 1} (HTTP ${statusResp.status}): ${statusResp.body}`);
  }
  const st = JSON.parse(statusResp.body || '{}');
  if (i === 0) {
    rootId = st.id ? String(st.id) : '';
    rootUrl = st.url || `${instanceUrl}/`;
  }
  prevId = st.id ? String(st.id) : prevId;
}

return {
  success: true,
  status: isDraft ? 'draft_ready' : 'published',
  postId: rootId || undefined,
  url: rootUrl || `${instanceUrl}/`,
  message: isDraft
    ? `Saved ${toots.length}-post private direct draft on Mastodon`
    : `Published ${toots.length}-post thread to Mastodon`,
};
