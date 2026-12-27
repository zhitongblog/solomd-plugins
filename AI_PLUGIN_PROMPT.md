# 用 AI 3 分钟写一个 SoloMD 插件或 Agent Skill / Build a SoloMD Plugin in 3 Minutes with AI

不需要通读冗长文档——直接把下面的提示词模板复制到 **Cursor / Claude Code / Antigravity / ChatGPT**，再贴上目标平台的 API 文档或编辑器页面 DOM，即可生成符合 SoloMD Plugin System v2 安全规范的插件或单文件 Skill！

---

## 快速脚手架（30 秒生成骨架）

```bash
git clone https://github.com/zhitongblog/solomd-plugins.git
cd solomd-plugins
npm run create
```

生成后可在 SoloMD 客户端直接热调试：**设置 → 插件与发布 → 挂载本地开发目录…**，修改代码无需重启或重编 SoloMD。

---

## 模板 A：生成 OpenAPI 发布插件（适合有官方 API 的平台）

> 复制以下内容发给你的 AI 编程助手，并将 `<平台名>`、`<API 文档>` 替换为目标平台：

```text
请帮我为 SoloMD Plugin System v2 编写一个 OpenAPI 发布插件，放在 `plugins/publisher-<slug>/` 目录（包含 `manifest.json` 和 `main.js`）。

必须严格遵守以下 SoloMD 运行时与安全规范：
1. `manifest.json` 必须包含：
   - `"manifestVersion": 2`
   - `"id": "solomd.publisher.<slug>"`
   - `"author": "@你的GitHubID"`、可选 `"homepage": "https://github.com/你的GitHubID"`（公开 https://）
   - `"requiresUnzoo": false`
   - `"capabilities"`: 仅申请最小权限（通常为 `["doc:read","frontmatter:read","assets:read","http:request","secrets:inject","ui:progress","ui:toast"]`）
   - `"permissions.allowedDomains"`: 仅填写实际调用的公开域名（禁止 `localhost`、内网 IP 或 `*.com` 通配）
   - `"config.fields"`: 所有 Token / AppSecret / Password 必须声明 `"type": "secret"`，由操作系统钥匙串保管
   - `"publishers"`: 声明 `"transport": "openapi"`, `"entry": "main.js"`, `"supportsDraft": true`, `"supportsConnectionTest": true`, `"contentFormat": "markdown" | "html"`

2. `main.js` 运行在 SoloMD 沙箱 Web Worker 的 `async function (solomd) { <main.js> }` 函数体内（不是 ES module）：
   - **严禁写 `export default` 或 `import`**，直接在顶层使用 `const payload = solomd.payload;`、`solomd.config`、`await solomd.http.request(...)`、`solomd.progress(percentNumber, messageString)` 并直接 `return { ... }`
   - 严禁调用 `fetch` / `XMLHttpRequest` / `WebSocket` / `eval` / `new Function`
   - 引用密钥必须使用 `${secret.<fieldKey>}` 占位符（由 Rust 主进程在域白名单校验后注入，前端绝不接触明文）
   - 必须支持 `payload.mode === 'test'`（只读连接测试，返回 `{ success: boolean, status: 'ok' | 'failed', message: string }`）
   - 正常发布读取 `payload`（`title`, `markdown`, `html`, `plainText`, `summary`, `tags`, `assets`, `existingPostId`, `publishMode: 'draft' | 'publish'`），默认尊重 `draft` 草稿模式
   - 返回对象字段严格遵循 `{ success: true, status: 'draft_ready' | 'published', postId, url, message }`

目标平台：<平台名>
参考 API 文档：
<在此粘贴平台 API 文档或 curl 示例>
```

---

## 模板 B：生成 Unzoo Browser 声明式流程插件（适合无公开 API 的自媒体/博客平台）

> 适用于需要复用浏览器真实登录态的平台（无需写 JS，只需 `manifest.json` + `flows/<slug>.flow.json`）：

```text
请帮我为 SoloMD Plugin System v2 编写一个 Unzoo Browser 声明式发布插件，放在 `plugins/publisher-<slug>/` 目录（包含 `manifest.json` 和 `flows/<slug>.flow.json`）。

严格遵守以下 Rust `UnzooFlowSpec` 协议规范：
1. `manifest.json`:
   - `"manifestVersion": 2`, `"id": "solomd.publisher.<slug>"`, `"minAppVersion": "5.7.6"`, `"requiresUnzoo": true`
   - `"capabilities"`: `["doc:read","frontmatter:read","assets:read","unzoo:invoke","ui:progress","ui:toast"]`
   - `"permissions.allowedDomains"`: 仅填目标编辑器域名（所有 `publishUrl` 与 `navigate.url` 必须匹配白名单）
   - `"publishers"`: `"transport": "unzoo-flow"`, `"flowEntry": "flows/<slug>.flow.json"`, `"publishUrl": "<编辑器网址>"`, `"supportsDraft": true`, `"contentFormat": "html" | "markdown" | "plainText"`

2. `flows/<slug>.flow.json` 顶层字段必须包含：
   - `"name": "<slug>"`（必填字符串）
   - `"displayName": "<平台显示名>"`
   - `"publishUrl": "<编辑器网址>"`
   - `"loginCheck": { "method": "url_contains", "pattern": "login", "message": "请先在 Unzoo 登录…", "waitSeconds": 180 }`
   - `"imageRequired": false`
   - `"steps": [...]`

3. `steps` 仅可使用这 8 种标准 action，内容来源通过 `"field"` 指定（**不是 `"value"`**，合法值：`title` / `summary` / `html` / `markdown` / `content` / `tags`）：
   - `navigate` (`url`)
   - `wait_for_selector` (`selector`, `fallbackSelectors`, `timeoutMs`)
   - `click_text` (`text`, `fallbackTexts`, `selector` 可选作用域, `switchToNewTab` 可选, `optional`, `waitAfter`)
   - `click_selector` (`selector`, `fallbackSelectors`, `switchToNewTab` 可选, `optional`, `waitAfter`)
   - `upload_file` (`selector`, `fallbackSelectors`, `optional`, `waitAfter`)
   - `set_input_value` (`selector`, `fallbackSelectors`, `field`: `"title"` | `"summary"`, `maxLength`, `optional`, `waitAfter`)
   - `set_contenteditable` (`selector`, `fallbackSelectors`, `field`: `"html"` | `"markdown"` | `"content"`, `format`: `"html"` | `"text"`, `optional`, `waitAfter`)
   - `set_codemirror_value` (`selector`, `fallbackSelectors`, `field`: `"markdown"`, `format`: `"text"`, `optional`, `waitAfter`)

4. 草稿安全原则：
   - 默认仅点击「保存草稿」或停留在发布确认框让用户人工点击发布，严禁静默强发。
   - 不要连续两步使用 `switchToNewTab: true`，改用单步 `fallbackTexts`。

目标平台：<平台名>
编辑器网址：<https://...>
编辑器标题/正文/存草稿按钮的 DOM 片段：
<粘贴 F12 复制的 HTML 片段>
```

---

## 模板 C：生成单文件 Agent Skill（零代码 · 10 行 YAML）

```text
请帮我写一个 SoloMD Agent Skill（单个 `.yml` 文件，放在 `skills/` 目录）。
字段要求：`name`, `description`, `author`（@你的GitHubID）, `category`（writing/research/automation/coding）, `trigger`（manual/on-save/on-tag-add/schedule）, `match`, `allow-write: false`, `write-cap: 5`（0~25 整数）, `prompt`。
不要在 prompt 中引导访问工作区外的文件或密钥。

我想要这个 Skill 实现的功能：<描述你的写作或知识管理自动化场景>
```

---

## 提交前 2 行校验（与 PR CI 完全一致）

```bash
node sdk/validate.mjs
node scripts/build-registry.mjs
```

校验通过后提交 PR，合并即自动打包签名并推送至 `https://plugins.solomd.app/` 全端分发！
