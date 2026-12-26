// SoloMD Official CNBlogs (博客园) MetaWeblog Publisher Plugin v1.0.3
// Executes inside SoloMD's isolated Worker sandbox.
// Plaintext `${secret.accessToken}` is injected exclusively on the Rust host side.

function escapeXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function safeFromCodePoint(cp, fallback) {
  return Number.isInteger(cp) && cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : fallback;
}

function unescapeXml(str) {
  return String(str ?? '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (m, n) => safeFromCodePoint(Number(n), m))
    .replace(/&#x([0-9a-fA-F]+);/g, (m, h) => safeFromCodePoint(parseInt(h, 16), m))
    .replace(/&amp;/g, '&');
}

function normalizeBlogApp(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  const m =
    /^(?:https?:\/\/)?(?:www\.|rpc\.)?cnblogs\.com\/(?:metaweblog\/)?([A-Za-z0-9][A-Za-z0-9_.-]*)(?:[/?#].*)?$/i.exec(
      trimmed,
    );
  return m && m[1] ? m[1].replace(/\.+$/, '') : trimmed;
}

function isValidBlogApp(slug) {
  if (!slug || slug.length > 64 || slug.includes('..')) return false;
  const lower = slug.toLowerCase();
  if (lower === 'cnblogs.com' || lower === 'www.cnblogs.com' || lower === 'rpc.cnblogs.com') {
    return false;
  }
  return /^[A-Za-z0-9](?:[A-Za-z0-9_.-]{0,62}[A-Za-z0-9_-])?$/.test(slug);
}

function replaceImageRefsInSegment(segment, replacements) {
  let out = segment;
  for (const [origRef, remoteUrl] of Object.entries(replacements)) {
    if (!origRef || !remoteUrl) continue;
    const escaped = origRef.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(
      new RegExp(`(!\\[[^\\]]*\\]\\(\\s*)<?${escaped}>?(\\s*(?:["'][^"']*["'])?\\s*\\))`, 'g'),
      (_m, pre, post) => `${pre}${remoteUrl}${post}`,
    );
    out = out.replace(
      new RegExp(`!\\[\\[${escaped}(?:\\|([^\\]]*))?\\]\\]`, 'g'),
      (_m, alt) => `![${(alt || '').trim()}](${remoteUrl})`,
    );
    out = out.replace(
      new RegExp(`(<img\\b[^>]*\\bsrc\\s*=\\s*["'])${escaped}(["'])`, 'gi'),
      (_m, pre, post) => `${pre}${remoteUrl}${post}`,
    );
  }
  return out;
}

function replaceImageRefs(markdown, replacements) {
  const lines = String(markdown || '').split('\n');
  const out = [];
  let activeFence = null;
  for (const line of lines) {
    const trimmed = line.trimStart();
    if (!activeFence) {
      const m = /^(`{3,}|~{3,})/.exec(trimmed);
      if (m) {
        activeFence = { ch: m[1][0], len: m[1].length };
        out.push(line);
        continue;
      }
      out.push(replaceImageRefsInSegment(line, replacements));
    } else {
      const closeRe = new RegExp(`^${activeFence.ch}{${activeFence.len},}\\s*$`);
      if (closeRe.test(trimmed)) activeFence = null;
      out.push(line);
    }
  }
  return out.join('\n');
}

function parseXmlFault(xml) {
  const fault =
    /<name>faultString<\/name>\s*<value>\s*(?:<string>)?([\s\S]*?)(?:<\/string>)?\s*<\/value>/i.exec(
      xml,
    );
  return fault ? unescapeXml(fault[1].trim()) : null;
}

function extractBodySnippet(body) {
  const raw = String(body || '').trim().slice(0, 65536);
  if (!raw) return '';
  const fault = parseXmlFault(raw);
  if (fault) return fault.slice(0, 220);
  const plain = raw
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return plain.slice(0, 220);
}

function formatHttpError(action, status, body, blogApp) {
  const snippet = extractBodySnippet(body);
  let hint = '';
  if (status === 401 || status === 403) {
    hint = '请检查 MetaWeblog 登录用户名与 Access Tokens 是否正确、未过期，并在博客园后台 → 设置 → 底部开启「允许 MetaWeblog 博客客户端访问」。';
  } else if (status === 404) {
    hint = `未找到 BlogApp「${blogApp}」对应的 MetaWeblog 接口，请确认 BlogApp 仅填 https://www.cnblogs.com/xxx 中的 xxx。`;
  } else if (status === 413) {
    hint = '单次提交的图文体积过大，请压缩图片后重试。';
  } else if (status === 429) {
    hint = '触发博客园频率限制，请稍等片刻再试。';
  } else if (status >= 500) {
    hint = '博客园服务端返回异常（常见原因：默认分类不存在、Access Token 权限不足、图片过大或待更新的旧文章已被删除）。';
  }
  const parts = [`${action} (HTTP ${status})`];
  if (snippet) parts.push(`服务端返回：${snippet}`);
  if (hint) parts.push(hint);
  return parts.join(' — ');
}

function extractXmlMember(xml, name) {
  const re = new RegExp(
    `<name>${name}<\\/name>\\s*<value>\\s*(?:<string>)?([\\s\\S]*?)(?:<\\/string>)?\\s*<\\/value>`,
    'i',
  );
  const m = re.exec(xml);
  return m ? unescapeXml(m[1].trim()) : null;
}

function extractXmlFirstString(xml) {
  const m =
    /<param>\s*<value>\s*(?:<string>|<int>|<i4>|<boolean>)?([\s\S]*?)(?:<\/string>|<\/int>|<\/i4>|<\/boolean>)?\s*<\/value>\s*<\/param>/i.exec(
      xml,
    );
  return m ? unescapeXml(m[1].trim()) : null;
}

function ensureXmlRpcResponse(body, action) {
  if (!/<methodResponse\b/i.test(String(body || ''))) {
    const snippet = extractBodySnippet(body);
    throw new Error(
      `${action}：博客园返回了非 XML-RPC 响应（可能遇到登录拦截或风控页面）${snippet ? ` — ${snippet}` : ''}`,
    );
  }
}

const rawBlogApp = String(solomd.config.blogApp || '').trim();
const blogApp = normalizeBlogApp(rawBlogApp);
const username = String(solomd.config.username || '').trim();
const extraCategory = String(solomd.config.category || '').trim();

if (!blogApp || !username) {
  return {
    success: false,
    status: 'failed',
    message: '请先在「设置 → 插件与发布」中配置博客园 BlogApp 与 MetaWeblog 登录用户名。',
  };
}
if (!isValidBlogApp(blogApp)) {
  // Never echo rawBlogApp verbatim in case a user accidentally pasted an Access Token here.
  return {
    success: false,
    status: 'failed',
    message:
      'BlogApp 格式无效：只需填写 https://www.cnblogs.com/xxx 中的 xxx（不能含斜杠、空格或邮箱）。',
  };
}
if (/^https?:\/\//i.test(username) || username.includes('/')) {
  return {
    success: false,
    status: 'failed',
    message: 'MetaWeblog 登录用户名格式无效：不能填写网址，请核对博客园后台「设置」中的 MetaWeblog 登录名。',
  };
}

const rpcUrl = `https://rpc.cnblogs.com/metaweblog/${encodeURIComponent(blogApp)}`;
const payload = solomd.payload;

// Read-only connection & credential test via blogger.getUsersBlogs (no post created)
if (payload && payload.mode === 'test') {
  solomd.progress(30, '正在测试博客园 MetaWeblog 连接与鉴权…');
  const testXml = `<?xml version="1.0" encoding="utf-8"?>
<methodCall>
  <methodName>blogger.getUsersBlogs</methodName>
  <params>
    <param><value><string>${escapeXml(blogApp)}</string></value></param>
    <param><value><string>${escapeXml(username)}</string></value></param>
    <param><value><string>\${secret.accessToken:xml}</string></value></param>
  </params>
</methodCall>`;
  const testResp = await solomd.http.request({
    url: rpcUrl,
    method: 'POST',
    headers: { 'Content-Type': 'text/xml; charset=utf-8' },
    body: testXml,
    timeoutMs: 12000,
  });
  if (!testResp.ok) {
    return {
      success: false,
      status: 'failed',
      message: formatHttpError('连接博客园失败', testResp.status, testResp.body, blogApp),
    };
  }
  const testFault = parseXmlFault(testResp.body);
  if (testFault) {
    return {
      success: false,
      status: 'failed',
      message: `博客园鉴权失败：${testFault}（请检查 MetaWeblog 登录用户名与 Access Tokens 是否匹配）`,
    };
  }
  ensureXmlRpcResponse(testResp.body, '连接博客园失败');
  const blogId = extractXmlMember(testResp.body, 'blogid');
  const blogName = extractXmlMember(testResp.body, 'blogName');
  const blogUrl = extractXmlMember(testResp.body, 'url') || '';
  if (!blogId && !blogName && !blogUrl) {
    return {
      success: false,
      status: 'failed',
      message: '博客园返回了空的博客列表，请确认 BlogApp 与账号归属一致并已开通博客。',
    };
  }
  return {
    success: true,
    status: 'ok',
    url: blogUrl || undefined,
    message: `连接成功：${blogName || blogApp}${blogUrl ? ` (${blogUrl})` : ''}`,
  };
}

const assets = Array.isArray(payload.assets) ? payload.assets : [];

// 1. Upload local images to CNBlogs official image host via metaWeblog.newMediaObject
const replacements = {};
for (let i = 0; i < assets.length; i++) {
  const asset = assets[i];
  const pct = 15 + Math.round(((i + 1) / Math.max(1, assets.length)) * 55);
  solomd.progress(pct, `正在上传图片 (${i + 1}/${assets.length})：${asset.fileName}`);
  const b64 = await solomd.assets.readBase64(asset.localPath);
  const mediaXml = `<?xml version="1.0" encoding="utf-8"?>
<methodCall>
  <methodName>metaWeblog.newMediaObject</methodName>
  <params>
    <param><value><string>${escapeXml(blogApp)}</string></value></param>
    <param><value><string>${escapeXml(username)}</string></value></param>
    <param><value><string>\${secret.accessToken:xml}</string></value></param>
    <param><value><struct>
      <member><name>name</name><value><string>${escapeXml(asset.fileName)}</string></value></member>
      <member><name>type</name><value><string>${escapeXml(asset.mimeType || 'image/png')}</string></value></member>
      <member><name>bits</name><value><base64>${b64}</base64></value></member>
    </struct></value></param>
  </params>
</methodCall>`;

  const resp = await solomd.http.request({
    url: rpcUrl,
    method: 'POST',
    headers: { 'Content-Type': 'text/xml; charset=utf-8' },
    body: mediaXml,
    timeoutMs: 45000,
  });
  if (!resp.ok) {
    throw new Error(
      formatHttpError(`博客园图片「${asset.fileName}」上传失败`, resp.status, resp.body, blogApp),
    );
  }
  const fault = parseXmlFault(resp.body);
  if (fault) throw new Error(`博客园图片「${asset.fileName}」上传报错：${fault}`);
  ensureXmlRpcResponse(resp.body, `博客园图片「${asset.fileName}」上传失败`);
  const uploadedUrl = extractXmlMember(resp.body, 'url');
  if (!uploadedUrl) {
    throw new Error(`博客园图片「${asset.fileName}」上传成功但未返回 URL`);
  }
  replacements[asset.originalRef] = uploadedUrl;
  if (asset.encodedOriginalRef) {
    replacements[asset.encodedOriginalRef] = uploadedUrl;
  }
}

// 2. Build publish copy with replaced image URLs (original local file untouched)
const finalMarkdown = replaceImageRefs(payload.markdown, replacements);
const categories = ['[Markdown]'];
if (extraCategory) categories.push(extraCategory);
const categoriesXml = categories
  .map((c) => `<value><string>${escapeXml(c)}</string></value>`)
  .join('');
const keywords = Array.isArray(payload.tags) ? payload.tags.join(',') : '';
const publishFlag = payload.publishMode === 'publish' ? '1' : '0';
const isUpdate = Boolean(payload.existingPostId);

solomd.progress(
  82,
  isUpdate
    ? `正在更新博客园文章 #${payload.existingPostId}…`
    : publishFlag === '1'
      ? '正在发布到博客园…'
      : '正在推送至博客园草稿箱…',
);

const postStruct = `<struct>
  <member><name>title</name><value><string>${escapeXml(payload.title)}</string></value></member>
  <member><name>description</name><value><string>${escapeXml(finalMarkdown)}</string></value></member>
  <member><name>mt_excerpt</name><value><string>${escapeXml(payload.summary || '')}</string></value></member>
  <member><name>mt_keywords</name><value><string>${escapeXml(keywords)}</string></value></member>
  <member><name>categories</name><value><array><data>${categoriesXml}</data></array></value></member>
</struct>`;

const methodName = isUpdate ? 'metaWeblog.editPost' : 'metaWeblog.newPost';
const firstParam = isUpdate ? String(payload.existingPostId) : blogApp;

const postXml = `<?xml version="1.0" encoding="utf-8"?>
<methodCall>
  <methodName>${methodName}</methodName>
  <params>
    <param><value><string>${escapeXml(firstParam)}</string></value></param>
    <param><value><string>${escapeXml(username)}</string></value></param>
    <param><value><string>\${secret.accessToken:xml}</string></value></param>
    <param><value>${postStruct}</value></param>
    <param><value><boolean>${publishFlag}</boolean></value></param>
  </params>
</methodCall>`;

const postResp = await solomd.http.request({
  url: rpcUrl,
  method: 'POST',
  headers: { 'Content-Type': 'text/xml; charset=utf-8' },
  body: postXml,
  timeoutMs: 45000,
});

if (!postResp.ok) {
  throw new Error(
    formatHttpError(
      isUpdate ? `博客园更新文章 #${payload.existingPostId} 失败` : '博客园发布失败',
      postResp.status,
      postResp.body,
      blogApp,
    ),
  );
}
const postFault = parseXmlFault(postResp.body);
if (postFault) {
  throw new Error(`博客园返回错误 (${methodName})：${postFault}`);
}
ensureXmlRpcResponse(
  postResp.body,
  isUpdate ? `博客园更新文章 #${payload.existingPostId} 失败` : '博客园发布失败',
);

const returnedId = isUpdate
  ? String(payload.existingPostId)
  : extractXmlFirstString(postResp.body) || undefined;
if (!isUpdate && !returnedId) {
  throw new Error('博客园未返回文章 ID，请前往博客园后台确认是否已成功写入。');
}
const postUrl =
  returnedId && publishFlag === '1'
    ? `https://www.cnblogs.com/${encodeURIComponent(blogApp)}/p/${encodeURIComponent(returnedId)}.html`
    : 'https://i.cnblogs.com/posts';

return {
  success: true,
  status: publishFlag === '1' ? 'published' : 'draft_ready',
  postId: returnedId,
  url: postUrl,
  message:
    publishFlag === '1'
      ? `已发布到博客园（上传了 ${assets.length} 张图片）`
      : `已保存至博客园草稿箱（上传了 ${assets.length} 张图片）`,
};
