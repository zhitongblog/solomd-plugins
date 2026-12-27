# SoloMD 插件与 Skill 生态招募宣发草稿（可直接发布）

> 按不同社区语境准备的 3 套真实、克制、工程向招募文案，避免硬广感。

---

## 1. 中文技术社区版（V2EX / 掘金 / 少数派 / 开源中国）

**标题候选**：
- 《我们把 28 个平台的 Markdown 一键发布器开源成了独立插件市场，诚邀共创更多平台插件与单文件 Agent Skill》
- 《给开源 Markdown 编辑器做了一套独立插件生态：3 分钟用 AI 写一个发布插件或 10 行 YAML Skill》

**正文**：

大家好，之前一直在做本地优先的开源 Markdown 编辑器 **SoloMD**（MIT 协议，~8MB，支持 macOS / Windows / Linux / iOS / Android）。

最近很多写作者反馈“写完文章还要一个个平台复制排版、传图太折腾了”，但我们又不想把各种平台适配逻辑硬塞进主程序导致体积膨胀和发版缓慢。所以我们把插件生态彻底拆到了独立仓 **`zhitongblog/solomd-plugins`**，目前已内置 **28 个官方发布插件**（覆盖公众号 OpenAPI/免白名单/小绿书、小红书、知乎、掘金、CSDN、腾讯云、博客园、微博、头条、番茄，以及 X/X Articles、Instagram、Threads、LinkedIn、Reddit、HN、Substack、Medium、Ghost、Dev.to、Hashnode、Bluesky、Mastodon、WordPress）和 **11 个单文件 Agent Skill**。

现在想邀请社区里的开发者和写作者一起共建这个插件市场：

1. **开发门槛压到极低**：
   - 仓库自带一键脚手架 `npm run create` 和 **AI 写作提示词包**（`AI_PLUGIN_PROMPT.md`），把目标平台 API 文档或页面 DOM 贴给 Cursor / Claude Code，3 分钟就能生成合规插件；
   - 客户端内置 **「挂载本地开发目录」** 实时热调试，完全不用编译 Rust；
   - 不写代码也能参与：写一个 **10 行 `.yml` 文件** 就能贡献 Agent Skill（比如公众号标题润色、长文转小红书文案、周报汇总、读书笔记卡片化）。
2. **安全机制透明**：
   - 沙箱隔离执行、最小 `allowedDomains` 白名单、密钥只存操作系统钥匙串并通过 `${secret.*}` 由 Rust 层注入、发布默认草稿箱优先。
3. **创作者权益**：
   - 所有收录插件与 Skill 在 **SoloMD 客户端内插件卡片 + 官网市场** 永久展示作者署名与主页回链；
   - 列入官网鸣谢墙与版本 Release Notes 致谢；
   - PR 合并后自动通过 CI 校验、SHA-256 签名并推送至 `plugins.solomd.app`，全端用户一键安装更新。

目前急缺认领的平台包括：**语雀、飞书文档、Notion、B 站专栏、简书、思否、开源中国、少数派、Telegraph、Confluence** 等，欢迎围观认领或提想法！

- 插件市场与悬赏榜：https://solomd.app/zh/plugins/
- 独立插件仓库：https://github.com/zhitongblog/solomd-plugins
- AI 3 分钟开发指南：https://github.com/zhitongblog/solomd-plugins/blob/main/AI_PLUGIN_PROMPT.md

---

## 2. 即刻 / 微信群 / 朋友圈短帖版

做 SoloMD 的时候把插件市场彻底独立出来了（`zhitongblog/solomd-plugins`），目前已经上架 28 个国内外发布插件 + 11 个 Agent Skill。

现在开放社区共创，把门槛尽量压到了最低：
- 会写代码：`npm run create` + AI 提示词包，3 分钟就能写出语雀 / Notion / 飞书 / B 站专栏发布插件，客户端支持本地目录热加载调试；
- 不写代码：10 行 YAML 就能投稿一个好用的写作/复盘 Agent Skill；
- 合并即享客户端插件卡片 + 官网永久署名回链，全端用户一键热更新。

悬赏认领榜在这里 👉 https://solomd.app/zh/plugins/#wanted

---

## 3. English / X (`#buildinpublic`) / Hacker News / Dev.to Version

**Short X Thread**:

> 1/ We open-sourced SoloMD's standalone plugin & Agent Skill marketplace (`zhitongblog/solomd-plugins`) — shipping with 28 publishers (X, X Articles, Instagram, Threads, LinkedIn, Substack, Medium, Ghost, Dev.to, Hashnode, Bluesky, Mastodon, Reddit, HN, WordPress, WeChat, Xiaohongshu, etc.) + 11 single-YAML Agent Skills.
>
> 2/ We're calling for community co-creators! Build a plugin or 10-line YAML Skill in ~3 minutes:
> - `npm run create` scaffolds a passing plugin or skill in 30s
> - `AI_PLUGIN_PROMPT.md` lets Cursor / Claude Code generate spec-compliant plugins
> - Hot-reload straight from disk inside SoloMD (zero Rust rebuild)
>
> 3/ Merged plugins & skills get permanent creator attribution + clickable homepage link right inside the SoloMD app marketplace, automated SHA-256 packaging on `plugins.solomd.app`, and Release Notes credit.
>
> Wanted list (Notion, Confluence, Telegraph, Micro.blog, Tumblr & writing skills):
> https://solomd.app/plugins/#wanted
> Repo: https://github.com/zhitongblog/solomd-plugins
