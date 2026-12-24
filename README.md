# SoloMD Plugins (`zhitongblog/solomd-plugins`)

Official & community plugin repository for **SoloMD** (Plugin System v2) — decoupled from the main SoloMD desktop app so social media / blog publishers can update independently within minutes whenever a platform changes its API or page DOM.

## Included Official Publishers

| Plugin ID | Platform | Channel | Highlights |
|---|---|---|---|
| `solomd.publisher.cnblogs` | 博客园 (CNBlogs) | OpenAPI (MetaWeblog XML-RPC) | Auto-uploads local images to CNBlogs media library, supports Draft / Publish & updating existing posts |
| `solomd.publisher.wechat-mp` | 微信公众号草稿箱 | OpenAPI (Official WeChat MP) | Auto-uploads cover + inline images via `media/uploadimg` & pushes to official Draft Box (`draft/add`) |
| `solomd.publisher.wordpress` | WordPress | OpenAPI (WP REST v2) | Application Password auth, uploads local media to `/wp-json/wp/v2/media`, Draft / Publish & update |
| `solomd.publisher.xiaohongshu` | 小红书 (Xiaohongshu) | Unzoo (`xiaohongshu-publisher` + Flow) | Reuses Unzoo Browser's native `xiaohongshu-publisher` plugin or built-in declarative flow with local image upload & draft stop |
| `solomd.publisher.toutiao` | 今日头条 (Toutiao) | Unzoo Declarative Flow | Auto login banner wait, title/HTML fill, local image upload, draft-first safety |
| `solomd.publisher.fanqie` | 番茄小说 (Fanqie Novel) | Unzoo Declarative Flow | Ported from Unzoo `fanqie_auto_publisher.py` for chapter draft filling |
| `solomd.publisher.zhihu` | 知乎专栏 (Zhihu) | Unzoo Declarative Flow | Auto-fills Zhihu Zhuanlan draft with login check & Human Mode |
| `solomd.publisher.juejin` | 稀土掘金 (Juejin) | Unzoo Declarative Flow | Auto-fills Juejin Markdown editor draft |

## Local Development & Hot Reload

1. Open SoloMD → **Settings → Integrations → Plugin Ecosystem v2**.
2. Click **Link Local Dev Folder…** and select any directory under `plugins/` (e.g. `plugins/publisher-cnblogs`).
3. Edit `manifest.json`, `main.js`, or `flows/*.flow.json` and run **Publish to Social / Blog…** immediately — no SoloMD rebuild required!

## Validate & Build Registry

```bash
node sdk/validate.mjs
node scripts/build-registry.mjs
```

Outputs `.solomd-plugin` archives + SHA-256 checksums + `registry.json` under `dist/`.
