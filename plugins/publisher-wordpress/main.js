// SoloMD Official WordPress REST API v2 Publisher Plugin

function buildContentDisposition(fileName) {
  const raw = String(fileName || 'image.png').replace(/[\r\n"]/g, '');
  const asciiFallback = raw.replace(/[^\x20-\x7e]/g, '_').replace(/^_+$/, '') || 'image.png';
  const encoded = encodeURIComponent(raw).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());
  return `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encoded}`;
}

function replaceHtmlImgSrc(html, asset, remoteUrl) {
  const refs = new Set([asset.originalRef, asset.encodedOriginalRef].filter(Boolean));
  let out = html;
  for (const ref of refs) {
    const escaped = String(ref).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(
      new RegExp(`(<img\\b[^>]*\\bsrc\\s*=\\s*["'])${escaped}(["'])`, 'gi'),
      (_m, pre, post) => `${pre}${remoteUrl}${post}`,
    );
  }
  return out;
}

const siteUrl = String(solomd.config.siteUrl || '').trim().replace(/\/+$/, '');
if (!siteUrl) {
  return { success: false, status: 'failed', message: '请先配置 WordPress 站点地址。' };
}

const payload = solomd.payload;

// Read-only connection & credential test via /wp-json/wp/v2/users/me (no post created)
if (payload && payload.mode === 'test') {
  solomd.progress(30, 'Testing WordPress REST API credentials…');
  const testResp = await solomd.http.request({
    url: `${siteUrl}/wp-json/wp/v2/users/me`,
    method: 'GET',
    headers: {
      Authorization: 'Basic ${secret.basicAuthB64}',
    },
    timeoutMs: 12000,
  });
  if (!testResp.ok) {
    return {
      success: false,
      status: 'failed',
      message: `WordPress auth failed (HTTP ${testResp.status}): ${String(testResp.body || '').slice(0, 200)}`,
    };
  }
  let user = {};
  try { user = JSON.parse(testResp.body || '{}'); } catch {}
  if (!user.id && !user.name && !user.slug) {
    return { success: false, status: 'failed', message: 'WordPress returned an unexpected response.' };
  }
  return {
    success: true,
    status: 'ok',
    url: user.link || undefined,
    message: `Connected to ${siteUrl} as ${user.name || user.slug || `#${user.id}`}`,
  };
}

const assets = Array.isArray(payload.assets) ? payload.assets : [];
let finalHtml = payload.html || '';
let featuredMediaId;

// 1. Upload local images to /wp-json/wp/v2/media
for (let i = 0; i < assets.length; i++) {
  const asset = assets[i];
  const pct = 15 + Math.round(((i + 1) / Math.max(1, assets.length)) * 55);
  solomd.progress(pct, `Uploading media (${i + 1}/${assets.length}): ${asset.fileName}`);
  const mediaResp = await solomd.http.request({
    url: `${siteUrl}/wp-json/wp/v2/media`,
    method: 'POST',
    headers: {
      Authorization: 'Basic ${secret.basicAuthB64}',
      'Content-Type': asset.mimeType || 'image/png',
      'Content-Disposition': buildContentDisposition(asset.fileName),
    },
    bodyFilePath: asset.localPath,
    timeoutMs: 45000,
  });
  if (!mediaResp.ok) {
    throw new Error(`WordPress media upload failed (HTTP ${mediaResp.status}): ${mediaResp.body}`);
  }
  const media = JSON.parse(mediaResp.body || '{}');
  if (i === 0 && media.id) featuredMediaId = media.id;
  if (media.source_url) {
    finalHtml = replaceHtmlImgSrc(finalHtml, asset, media.source_url);
  }
}

// 2. Create or update WordPress post
const isUpdate = Boolean(payload.existingPostId);
const endpoint = isUpdate
  ? `${siteUrl}/wp-json/wp/v2/posts/${encodeURIComponent(payload.existingPostId)}`
  : `${siteUrl}/wp-json/wp/v2/posts`;
const status = payload.publishMode === 'publish' ? 'publish' : 'draft';
solomd.progress(85, isUpdate ? 'Updating WordPress post…' : `Saving WordPress ${status}…`);

const postResp = await solomd.http.request({
  url: endpoint,
  method: 'POST',
  headers: {
    Authorization: 'Basic ${secret.basicAuthB64}',
    'Content-Type': 'application/json; charset=utf-8',
  },
  body: JSON.stringify({
    title: payload.title,
    content: finalHtml,
    excerpt: payload.summary || '',
    status,
    ...(featuredMediaId ? { featured_media: featuredMediaId } : {}),
  }),
  timeoutMs: 30000,
});
if (!postResp.ok) {
  throw new Error(`WordPress post failed (HTTP ${postResp.status}): ${postResp.body}`);
}
const post = JSON.parse(postResp.body || '{}');

return {
  success: true,
  status: status === 'publish' ? 'published' : 'draft_ready',
  postId: post.id ? String(post.id) : undefined,
  url: post.link || `${siteUrl}/wp-admin/edit.php`,
  message:
    status === 'publish'
      ? `Published to WordPress (#${post.id})`
      : `Saved draft to WordPress (#${post.id})`,
};
