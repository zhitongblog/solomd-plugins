# SoloMD Plugins & Skills (`zhitongblog/solomd-plugins`)

Official & community **Plugins + Agent Skills** repository for **SoloMD** (v5.7+) — decoupled from the main SoloMD desktop app so global & Chinese social/blog publishers and AI Agent Skills update independently within minutes.

- **Web Marketplace & Creator Recruitment:** https://solomd.app/plugins/ (中文: https://solomd.app/zh/plugins/)
- **Live Registry Index:** https://plugins.solomd.app/
- **Plugins JSON:** `https://plugins.solomd.app/registry.json`
- **Skills JSON:** `https://plugins.solomd.app/skills-registry.json`

## Call for Plugin & Skill Creators / 招募插件与 Skill 创作者

- **30-Second Scaffolder:** run `npm run create` to generate a plugin or single-YAML Agent Skill skeleton
- **3-Minute AI Creation Guide:** copy-paste prompts for Cursor / Claude Code / Antigravity in [AI_PLUGIN_PROMPT.md](./AI_PLUGIN_PROMPT.md)
- **Wanted Bounty List (认领悬赏榜):** browse high-demand missing platforms & skills in [WANTED.md](./WANTED.md)
- **Submit an Agent Skill (single `.yml` file!):** [Open Skill Submission Form](https://github.com/zhitongblog/solomd-plugins/issues/new?template=submit-skill.yml) or PR into `skills/`
- **Submit a Plugin (publisher / workflow / tool):** [Open Plugin Submission Form](https://github.com/zhitongblog/solomd-plugins/issues/new?template=submit-plugin.yml) or PR into `plugins/`
- Read [CONTRIBUTING.md](./CONTRIBUTING.md) for templates, security rules, and permanent in-app + web creator credits.

## Included Official Publishers (28 Total)

### Global / Overseas Platforms (14)

| Plugin ID | Platform | Channel | Highlights |
|---|---|---|---|
| `solomd.publisher.devto` | Dev.to | OpenAPI (Forem REST v1) | Native Markdown, 4 sanitized tags, canonical URL, series, Draft / Publish & update |
| `solomd.publisher.hashnode` | Hashnode | OpenAPI (GraphQL) | Native Markdown, `createDraft` / `updateDraft` / `publishPost` / `updatePost` |
| `solomd.publisher.bluesky` | Bluesky | OpenAPI (AT Protocol) | App Password in OS Keychain, auto numbered thread split + up to 4 local image uploads, safe Draft preview |
| `solomd.publisher.mastodon` | Mastodon | OpenAPI (REST API) | Multi-instance allowlist, auto numbered thread split + local media uploads, private direct Draft mode |
| `solomd.publisher.x` | X (Twitter) | Unzoo Flow (+ Fallback) | Pre-fills post + uploads local images using real X session; Draft mode stops before posting |
| `solomd.publisher.x-article` | X Articles (长文) | Unzoo Flow (+ Fallback) | Inspired by `baoyu-skills`: pre-fills X Premium long-form rich HTML articles into DraftEditor draft |
| `solomd.publisher.instagram` | Instagram (INS) | Unzoo Flow (+ Fallback) | Uploads local images + pre-fills caption (2,200-char cap) using real IG session; stops on final preview for manual Share |
| `solomd.publisher.threads` | Threads | Unzoo Flow (+ Fallback) | Pre-fills 500-char post + local images using real Threads session; stops in composer for manual Post |
| `solomd.publisher.linkedin` | LinkedIn | Unzoo Flow (+ Fallback) | Pre-fills Feed Post (3,000-char cap) in Share dialog; Draft mode stops before posting |
| `solomd.publisher.substack` | Substack | Unzoo Flow (+ Fallback) | Auto-fills Title, Subtitle & rich HTML body into Substack Draft (never auto-publishes) |
| `solomd.publisher.medium` | Medium | Unzoo Flow (+ Fallback) | Auto-fills Title & rich HTML body into Medium story draft (no legacy API token needed) |
| `solomd.publisher.ghost` | Ghost | Unzoo Flow (+ Fallback) | Auto-fills Title & HTML into Ghost(Pro) Koenig/Lexical draft (`*.ghost.io`) |
| `solomd.publisher.reddit` | Reddit | Unzoo Flow (+ Fallback) | Pre-fills Title & Markdown into target subreddit; **strictly manual-submit only** |
| `solomd.publisher.hackernews` | Hacker News | Unzoo Flow (+ Fallback) | Pre-fills Show HN / Ask HN with HN's strict **80-char title cap** + plain text; **strictly manual-submit only** |

### Chinese & Cross-Region Platforms (14)

| Plugin ID | Platform | Channel | Highlights |
|---|---|---|---|
| `solomd.publisher.wechat-mp` | 微信公众号草稿箱 | OpenAPI (Official WeChat MP) | Uploads cover + inline images via `media/uploadimg` & pushes to official Draft Box |
| `solomd.publisher.wechat-mp-browser` | 微信公众号长文 (免白名单版) | Unzoo Flow (+ Fallback) | Inspired by `baoyu-skills`: QR login once in Unzoo, fills Title/Author/Summary/HTML & saves Draft with zero IP whitelist |
| `solomd.publisher.wechat-mp-image-text` | 微信公众号小绿书 / 贴图 | Unzoo Flow (+ Fallback) | Inspired by `baoyu-skills`: uploads local images + fills short title/caption & saves Draft |
| `solomd.publisher.weibo` | 微博动态 (Weibo) | Unzoo Flow (+ Fallback) | Inspired by `baoyu-skills`: fills up to 2,000-char post + uploads up to 18 local images (manual confirm) |
| `solomd.publisher.weibo-article` | 微博头条文章 (Weibo Article) | Unzoo Flow (+ Fallback) | Inspired by `baoyu-skills`: fills Title, lead summary & rich HTML into Weibo Article ProseMirror draft |
| `solomd.publisher.csdn` | CSDN 博客 | Unzoo Flow (+ Fallback) | Inspired by `amlei-csdn-post`: fills native Markdown into `editor.csdn.net/md/` & saves Draft |
| `solomd.publisher.tencent-cloud` | 腾讯云开发者社区 | Unzoo Flow (+ Fallback) | Inspired by `md2wechat-skill`: fills Title & rich HTML into `#cdc-rich-editor` & saves Draft |
| `solomd.publisher.cnblogs` | 博客园 (CNBlogs) | OpenAPI (MetaWeblog XML-RPC) | Uploads local images, supports Draft / Publish & updating existing posts |
| `solomd.publisher.wordpress` | WordPress | OpenAPI (WP REST v2) | Application Password auth, uploads local media, Draft / Publish & update |
| `solomd.publisher.xiaohongshu` | 小红书 (Xiaohongshu) | Unzoo (`xiaohongshu-publisher` + Flow) | Native Unzoo plugin / declarative flow with local image upload & draft stop |
| `solomd.publisher.zhihu` | 知乎专栏 (Zhihu) | Unzoo Flow (+ Fallback) | Auto-fills Zhihu Zhuanlan draft with login check |
| `solomd.publisher.juejin` | 稀土掘金 (Juejin) | Unzoo Flow (+ Fallback) | Auto-fills Juejin Markdown editor draft |
| `solomd.publisher.toutiao` | 今日头条 (Toutiao) | Unzoo Flow (+ Fallback) | Auto login wait, title/HTML fill, local image upload, draft-first safety |
| `solomd.publisher.fanqie` | 番茄小说 (Fanqie Novel) | Unzoo Flow (+ Fallback) | Chapter draft filling with Human Mode |

## Included Official Agent Skills (`skills/`)

11 single-file YAML Agent Skills (`01-weekly-review.yml` … `11-tag-classifier.yml`) ready to drop into `<workspace>/.solomd/agents/`.

## Validate & Build Registry

```bash
node sdk/validate.mjs
node scripts/build-registry.mjs
```
