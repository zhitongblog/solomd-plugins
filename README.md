# SoloMD Plugins & Skills (`zhitongblog/solomd-plugins`)

Official & community **Plugins + Agent Skills** repository for **SoloMD** (v5.7+) — decoupled from the main SoloMD desktop app so social/blog publishers and AI Agent Skills can update independently within minutes.

- **Web Marketplace & Creator Recruitment:** https://solomd.app/zh/plugins/ (EN: https://solomd.app/plugins/)
- **Live Registry Index:** https://solomd-plugins.pages.dev/
- **Plugins JSON:** `https://solomd-plugins.pages.dev/registry.json`
- **Skills JSON:** `https://solomd-plugins.pages.dev/skills-registry.json`

## Call for Plugin & Skill Creators / 招募插件与 Skill 创作者

- **Submit an Agent Skill (single `.yml` file!):** [Open Skill Submission Form](https://github.com/zhitongblog/solomd-plugins/issues/new?template=submit-skill.yml) or PR into `skills/`
- **Submit a Plugin (publisher / workflow / tool):** [Open Plugin Submission Form](https://github.com/zhitongblog/solomd-plugins/issues/new?template=submit-plugin.yml) or PR into `plugins/`
- Read [CONTRIBUTING.md](./CONTRIBUTING.md) for templates, security rules, and creator credits (permanent name + backlink on `solomd.app/zh/plugins/` and `solomd.app/thanks`).

## Included Official Publishers (`plugins/`)

| Plugin ID | Platform | Channel | Highlights |
|---|---|---|---|
| `solomd.publisher.cnblogs` | 博客园 (CNBlogs) | OpenAPI (MetaWeblog XML-RPC) | Auto-uploads local images, supports Draft / Publish & updating existing posts |
| `solomd.publisher.wechat-mp` | 微信公众号草稿箱 | OpenAPI (Official WeChat MP) | Auto-uploads cover + inline images via `media/uploadimg` & pushes to official Draft Box |
| `solomd.publisher.wordpress` | WordPress | OpenAPI (WP REST v2) | Application Password auth, uploads local media, Draft / Publish & update |
| `solomd.publisher.xiaohongshu` | 小红书 (Xiaohongshu) | Unzoo (`xiaohongshu-publisher` + Flow) | Native Unzoo plugin / declarative flow with local image upload & draft stop |
| `solomd.publisher.toutiao` | 今日头条 (Toutiao) | Unzoo Declarative Flow | Auto login wait, title/HTML fill, local image upload, draft-first safety |
| `solomd.publisher.fanqie` | 番茄小说 (Fanqie Novel) | Unzoo Declarative Flow | Chapter draft filling with Human Mode |
| `solomd.publisher.zhihu` | 知乎专栏 (Zhihu) | Unzoo Declarative Flow | Auto-fills Zhihu Zhuanlan draft with login check |
| `solomd.publisher.juejin` | 稀土掘金 (Juejin) | Unzoo Declarative Flow | Auto-fills Juejin Markdown editor draft |

## Included Official Agent Skills (`skills/`)

11 single-file YAML Agent Skills (`01-weekly-review.yml` … `11-tag-classifier.yml`) ready to drop into `<workspace>/.solomd/agents/` — covering weekly reviews, TODO extraction, zh→en translation, CJK proofreading, citation cleanup, meeting summaries, semantic wikilink suggestions, daily logs, orphan note discovery, commit changelogs, and tag classification.

## Validate & Build Registry

```bash
node sdk/validate.mjs
node scripts/build-registry.mjs
```

Outputs `.solomd-plugin` archives, `registry.json`, `skills-registry.json`, `solomd-skills-all.zip`, and `dist/index.html`.
