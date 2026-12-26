// SoloMD Official WeChat Official Account (微信公众号草稿箱) Publisher Plugin
// Uses official api.weixin.qq.com APIs with host-side `${secret.appSecret}` injection.

function parseJsonOrThrow(resp, label) {
  if (!resp.ok) {
    throw new Error(`${label}失败 (HTTP ${resp.status}): ${resp.body || ''}`);
  }
  try {
    return JSON.parse(resp.body || '{}');
  } catch {
    throw new Error(`${label}返回了非 JSON 响应：${String(resp.body || '').slice(0, 200)}`);
  }
}

function guessMimeFromPath(filePath) {
  const ext = String(filePath || '').split('.').pop().toLowerCase();
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  if (ext === 'gif') return 'image/gif';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'bmp') return 'image/bmp';
  return 'image/png';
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

const appId = String(solomd.config.appId || '').trim();
const author = String(solomd.config.author || '').trim();
if (!appId) {
  return { success: false, status: 'failed', message: '请先配置微信公众号 AppID。' };
}

const payload = solomd.payload;

// Read-only connection & credential test via cgi-bin/token (no media or draft created)
if (payload && payload.mode === 'test') {
  solomd.progress(30, '正在测试微信公众号 AppID/AppSecret 与 IP 白名单…');
  const testResp = await solomd.http.request({
    url: `https://api.weixin.qq.com/cgi-bin/token?grant_type=client_credential&appid=${encodeURIComponent(appId)}&secret=\${secret.appSecret}`,
    method: 'GET',
    timeoutMs: 12000,
  });
  let testData = {};
  try { testData = parseJsonOrThrow(testResp, '获取微信 Token'); } catch (err) {
    return { success: false, status: 'failed', message: err instanceof Error ? err.message : String(err) };
  }
  if (!testData.access_token) {
    return {
      success: false,
      status: 'failed',
      message: `微信鉴权失败：${testData.errcode ? `[${testData.errcode}] ` : ''}${testData.errmsg || testResp.body}（请检查 AppID/AppSecret 与 IP 白名单）`,
    };
  }
  return {
    success: true,
    status: 'ok',
    message: `连接成功：已获取微信 Access Token（有效期 ${testData.expires_in || 7200}s）`,
  };
}

const assets = Array.isArray(payload.assets) ? payload.assets : [];
const coverPath = payload.coverImagePath || (assets[0] ? assets[0].localPath : '');
if (!coverPath) {
  return {
    success: false,
    status: 'failed',
    message: '微信公众号草稿箱要求至少包含一张封面图（在文章内插入本地图片或在 Frontmatter 指定 cover）。',
  };
}
const matchedCover = assets.find((a) => a.localPath === coverPath);
const coverFileName = matchedCover?.fileName || coverPath.split(/[\\/]/).pop() || 'cover.png';
const coverMimeType = matchedCover?.mimeType || guessMimeFromPath(coverPath);

// 1. Obtain access_token (host injects `${secret.appSecret}`)
solomd.progress(15, '正在获取微信公众平台 Access Token…');
const tokenResp = await solomd.http.request({
  url: `https://api.weixin.qq.com/cgi-bin/token?grant_type=client_credential&appid=${encodeURIComponent(appId)}&secret=\${secret.appSecret}`,
  method: 'GET',
  timeoutMs: 20000,
});
const tokenData = parseJsonOrThrow(tokenResp, '获取微信 Token');
if (!tokenData.access_token) {
  throw new Error(`获取微信 Token 失败：${tokenData.errmsg || tokenResp.body}（请检查 AppID/AppSecret 与 IP 白名单）`);
}
const accessToken = tokenData.access_token;

// 2. Upload permanent cover image to get thumb_media_id
solomd.progress(30, '正在上传公众号封面图…');
const coverResp = await solomd.http.request({
  url: `https://api.weixin.qq.com/cgi-bin/material/add_material?access_token=${encodeURIComponent(accessToken)}&type=image`,
  method: 'POST',
  multipartFiles: [
    {
      field: 'media',
      localPath: coverPath,
      fileName: coverFileName,
      mimeType: coverMimeType,
    },
  ],
  timeoutMs: 45000,
});
const coverData = parseJsonOrThrow(coverResp, '上传公众号封面图');
if (!coverData.media_id) {
  throw new Error(`上传封面图失败：${coverData.errmsg || coverResp.body}`);
}

// 3. Upload inline images via media/uploadimg and replace HTML src in publish copy
let finalHtml = payload.html || '';
let uploadedCount = 0;
for (let i = 0; i < assets.length; i++) {
  const asset = assets[i];
  const pct = 35 + Math.round(((i + 1) / Math.max(1, assets.length)) * 45);
  solomd.progress(pct, `正在上传正文图片 (${i + 1}/${assets.length})：${asset.fileName}`);
  const imgResp = await solomd.http.request({
    url: `https://api.weixin.qq.com/cgi-bin/media/uploadimg?access_token=${encodeURIComponent(accessToken)}`,
    method: 'POST',
    multipartFiles: [
      {
        field: 'media',
        localPath: asset.localPath,
        fileName: asset.fileName,
        mimeType: asset.mimeType || guessMimeFromPath(asset.localPath),
      },
    ],
    timeoutMs: 45000,
  });
  const imgData = parseJsonOrThrow(imgResp, `上传正文图片 ${asset.fileName}`);
  if (!imgData.url) {
    throw new Error(`上传正文图片 ${asset.fileName} 失败：${imgData.errmsg || imgResp.body}`);
  }
  uploadedCount += 1;
  finalHtml = replaceHtmlImgSrc(finalHtml, asset, imgData.url);
}

// 4. Push article to official Draft Box (`cgi-bin/draft/add`)
solomd.progress(88, '正在写入微信公众号草稿箱…');
const draftResp = await solomd.http.request({
  url: `https://api.weixin.qq.com/cgi-bin/draft/add?access_token=${encodeURIComponent(accessToken)}`,
  method: 'POST',
  headers: { 'Content-Type': 'application/json; charset=utf-8' },
  body: JSON.stringify({
    articles: [
      {
        title: String(payload.title || '未命名文章').slice(0, 64),
        author: author.slice(0, 16),
        digest: String(payload.summary || '').slice(0, 120),
        content: finalHtml,
        thumb_media_id: coverData.media_id,
        need_open_comment: 1,
        only_fans_can_comment: 0,
      },
    ],
  }),
  timeoutMs: 30000,
});
const draftData = parseJsonOrThrow(draftResp, '写入微信草稿箱');
if (!draftData.media_id) {
  throw new Error(`写入微信草稿箱失败：${draftData.errmsg || draftResp.body}`);
}

const publishNote =
  payload.publishMode === 'publish'
    ? '（微信官方 API 仅推送至草稿箱，请在公众号后台核对后群发）'
    : '';

return {
  success: true,
  status: 'draft_ready',
  postId: String(draftData.media_id),
  url: 'https://mp.weixin.qq.com/',
  message: `已推送至微信公众号草稿箱（media_id=${draftData.media_id}，同步了 ${uploadedCount} 张正文图片）${publishNote}`,
};
