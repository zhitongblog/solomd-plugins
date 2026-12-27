# Contributing Plugins & Agent Skills to SoloMD

欢迎一起共建 **SoloMD 插件与 Skill 生态**！无论你想贡献一个新的社交/博客发布插件，还是分享一个好用的 AI Agent Skill（单个 YAML 文件即可），都可以通过 PR 或 Issue 提交。

---

## 0. 最快上手方式：脚手架 + AI 3 分钟生成

1. 运行交互式脚手架 30 秒生成目录骨架：
   ```bash
   npm run create
   ```
2. 直接把 [AI_PLUGIN_PROMPT.md](./AI_PLUGIN_PROMPT.md) 里的提示词模板粘贴给 Cursor / Claude Code / Antigravity，附上平台 API 文档或编辑器 DOM，3 分钟即可生成合规插件或 Skill。
3. 不知道做什么？去 [WANTED.md](./WANTED.md) 挑一个高票缺口平台（语雀 / 飞书 / Notion / B 站 / 简书 / Telegraph 等）直接认领！

---

## 1. 提交 Agent Skill（门槛最低：1 个 YAML 文件）

1. 在 `skills/` 目录下新建 `<your-skill-slug>.yml`（例如 `skills/12-wechat-polish.yml`）。
2. 参考最小模板：
   ```yaml
   name: 公众号排版与摘要润色
   description: 为当前笔记生成 3 个备选标题、120 字导语摘要并优化段落节奏
   author: "@your-github-handle"
   category: writing
   trigger: manual
   match: "**/*.md"
   allow-write: false
   write-cap: 5
   prompt: |
     阅读当前 Markdown 笔记，输出：
     1. 3 个克制、有信息量的备选标题；
     2. 120 字以内导语摘要；
     3. 段落精简与小标题优化建议（不改变原意与代码块/公式）。
   ```
3. 运行 `node scripts/build-registry.mjs` 验证并生成 `skills-registry.json`。
4. 提交 PR（或直接填写 [Submit an Agent Skill Issue](https://github.com/zhitongblog/solomd-plugins/issues/new?template=submit-skill.yml)）。

### 安全红线（Skills）
- 默认建议 `allow-write: false`，需要写入笔记时请设置合理的 `write-cap`（推荐 `<= 10`）。
- 禁止在 Prompt 中诱导读取工作区外敏感文件或外泄用户私钥。

---

## 2. 提交 SoloMD 插件（Plugin System v2）

1. 在 `plugins/` 下创建目录（如 `plugins/publisher-csdn/`），包含：
   - `manifest.json`（声明 `id`, `name`, `version`, `author`, `description`, `capabilities`, `permissions.allowedDomains`, `publishers` / `config`）
   - `main.js`（OpenAPI 通道）和/或 `flows/*.flow.json`（Unzoo Browser 声明式流程）
2. 本地热加载调试：
   - 打开 SoloMD → **设置 → 插件与发布 → 挂载本地开发目录…**，选择你的插件目录即可实时生效。
3. 运行校验与构建：
   ```bash
   node sdk/validate.mjs
   node scripts/build-registry.mjs
   ```
4. 提交 PR（或填写 [Submit a Plugin Issue](https://github.com/zhitongblog/solomd-plugins/issues/new?template=submit-plugin.yml)）。

### 安全红线（Plugins）
- **最小域名白名单**：`permissions.allowedDomains` 仅填写实际请求的目标平台域名。
- **零明文密钥**：所有 Token/Cookie/AppSecret 必须使用 `type: "secret"` 交由操作系统钥匙串保管。
- **草稿优先**：发布类插件必须默认支持草稿箱模式，且不得篡改用户本地原稿图片路径。

---

## 3. 创作者权益

所有被收录的插件与 Skill 创作者将获得：
- 官网插件与 Skill 市场（[solomd.app/zh/plugins/](https://solomd.app/zh/plugins/)）永久展示作者署名与主页回链；
- 登上 [solomd.app/thanks](https://solomd.app/thanks) 社区鸣谢墙与主仓库 README All Contributors 榜单；
- 在 SoloMD 下一个版本的 Release Notes 中点名致谢；
- 享受 `solomd-plugins` 独立仓自动打包与全端用户一键热更新分发。
