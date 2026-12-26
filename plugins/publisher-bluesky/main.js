// SoloMD Official Bluesky (AT Protocol) Auto-Thread & Image Publisher Plugin

function splitIntoThread(title, bodyText, maxChars, maxPosts) {
  const combined = [title, bodyText].filter((s) => s && s.trim()).join('\n\n').trim();
  if (!combined) return [];
  const budget = Math.max(100, maxChars - 10); // reserve room for " (1/N)"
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

const handle = String(solomd.config.handle || '').trim().replace(/^@/, '');
if (!handle) {
  return { success: false, status: 'failed', message: 'Please configure your Bluesky handle first.' };
}

const maxPosts = Math.min(15, Math.max(1, parseInt(String(solomd.config.maxThreadPosts || '8'), 10) || 8));
const payload = solomd.payload;

// Read-only connection & credential test (no post created)
if (payload && payload.mode === 'test') {
  solomd.progress(30, 'Testing Bluesky credentials…');
  const testResp = await solomd.http.request({
    url: 'https://bsky.social/xrpc/com.atproto.server.createSession',
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify({
      identifier: handle,
      password: '${secret.appPassword}',
    }),
    timeoutMs: 12000,
  });
  if (!testResp.ok) {
    return {
      success: false,
      status: 'failed',
      message: `Bluesky auth failed (HTTP ${testResp.status}): ${String(testResp.body || '').slice(0, 200)}`,
    };
  }
  let sess = {};
  try { sess = JSON.parse(testResp.body || '{}'); } catch {}
  if (!sess.accessJwt || !sess.did) {
    return { success: false, status: 'failed', message: 'Bluesky createSession did not return accessJwt / did.' };
  }
  return {
    success: true,
    status: 'ok',
    message: `Connected as @${sess.handle || handle} (${sess.did})`,
  };
}

const posts = splitIntoThread(payload.title || '', payload.plainText || payload.markdown || '', 295, maxPosts);
if (posts.length === 0) {
  return { success: false, status: 'failed', message: 'Note content is empty.' };
}
const assets = (Array.isArray(payload.assets) ? payload.assets : []).slice(0, 4);

// Bluesky has no server-side draft API — keep Draft mode 100% safe as a dry-run preview!
if (payload.publishMode !== 'publish') {
  return {
    success: true,
    status: 'draft_ready',
    url: `https://bsky.app/profile/${encodeURIComponent(handle)}`,
    message: `Draft preview ready: ${posts.length} Bluesky post(s) & ${assets.length} image(s). Switch to "Publish Immediately" to post live.`,
  };
}

// 1. Authenticate via createSession (host injects ${secret.appPassword} safely)
solomd.progress(15, 'Signing in to Bluesky AT Protocol…');
const sessResp = await solomd.http.request({
  url: 'https://bsky.social/xrpc/com.atproto.server.createSession',
  method: 'POST',
  headers: { 'Content-Type': 'application/json; charset=utf-8' },
  body: JSON.stringify({
    identifier: handle,
    password: '${secret.appPassword}',
  }),
  timeoutMs: 20000,
});
if (!sessResp.ok) {
  throw new Error(`Bluesky authentication failed (HTTP ${sessResp.status}): ${sessResp.body}`);
}
const session = JSON.parse(sessResp.body || '{}');
const accessJwt = session.accessJwt;
const did = session.did;
if (!accessJwt || !did) {
  throw new Error('Bluesky createSession did not return accessJwt / did.');
}

// 2. Upload up to 4 local images to attach to the root post
const uploadedImages = [];
for (let i = 0; i < assets.length; i++) {
  const asset = assets[i];
  solomd.progress(25 + Math.round(((i + 1) / Math.max(1, assets.length)) * 30), `Uploading Bluesky image (${i + 1}/${assets.length})…`);
  const blobResp = await solomd.http.request({
    url: 'https://bsky.social/xrpc/com.atproto.repo.uploadBlob',
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessJwt}`,
      'Content-Type': asset.mimeType || 'image/png',
    },
    bodyFilePath: asset.localPath,
    timeoutMs: 45000,
  });
  if (!blobResp.ok) {
    throw new Error(`Bluesky uploadBlob failed (HTTP ${blobResp.status}): ${blobResp.body}`);
  }
  const blobJson = JSON.parse(blobResp.body || '{}');
  if (blobJson.blob) {
    uploadedImages.push({
      alt: String(asset.alt || asset.fileName || '').slice(0, 500),
      image: blobJson.blob,
    });
  }
}

// 3. Publish root post & chained reply posts
let rootRef = null;
let parentRef = null;
let rootRkey = '';

for (let i = 0; i < posts.length; i++) {
  solomd.progress(60 + Math.round(((i + 1) / posts.length) * 35), `Posting Bluesky thread (${i + 1}/${posts.length})…`);
  const record = {
    $type: 'app.bsky.feed.post',
    text: posts[i],
    createdAt: new Date().toISOString(),
    ...(i === 0 && uploadedImages.length > 0
      ? { embed: { $type: 'app.bsky.embed.images', images: uploadedImages } }
      : {}),
    ...(rootRef && parentRef ? { reply: { root: rootRef, parent: parentRef } } : {}),
  };

  const postResp = await solomd.http.request({
    url: 'https://bsky.social/xrpc/com.atproto.repo.createRecord',
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessJwt}`,
      'Content-Type': 'application/json; charset=utf-8',
    },
    body: JSON.stringify({
      repo: did,
      collection: 'app.bsky.feed.post',
      record,
    }),
    timeoutMs: 25000,
  });
  if (!postResp.ok) {
    throw new Error(`Bluesky createRecord failed on post ${i + 1} (HTTP ${postResp.status}): ${postResp.body}`);
  }
  const created = JSON.parse(postResp.body || '{}');
  const ref = { uri: created.uri, cid: created.cid };
  if (i === 0) {
    rootRef = ref;
    rootRkey = String(created.uri || '').split('/').pop() || '';
  }
  parentRef = ref;
}

const liveUrl = rootRkey
  ? `https://bsky.app/profile/${encodeURIComponent(handle)}/post/${encodeURIComponent(rootRkey)}`
  : `https://bsky.app/profile/${encodeURIComponent(handle)}`;

return {
  success: true,
  status: 'published',
  postId: rootRef?.uri,
  url: liveUrl,
  message: `Published ${posts.length}-post thread to Bluesky (@${handle})`,
};
