# JXCode

JXCode is a visual website and app builder based on Wren by Osian Enterprise.
This edition was modified on 2026-12-04 with its own branding and a quieter
workspace: solid panels, consistent controls, and real project previews.

Deployed instance: [Open JXCode](http://ec2-3-144-186-230.us-east-2.compute.amazonaws.com).
See [the JXCode edition notes](docs/JXCODE.md) for compatibility and deployment details.

The original project information and attribution follow.

本项目积极参与并认可 [LINUX DO](https://linux.do) 社区。 · Proudly part of the [LINUX DO](https://linux.do) community.

**Wren by Osian Enterprise.** Fully open source under [AGPL-3.0 with attribution terms](NOTICE): use it, study it, change it, host it, but the credit stays with Osian Enterprise and changed versions must say so. What you build with Wren is 100% yours.

Try it: [wren.osian.tech](https://wren.osian.tech) (invite-only early access · 邀请制内测).

<img src="assets/brand/png/icon-256.png" width="96" alt="Wren icon" />

Build anything. Ship everywhere.

Build websites and apps without code. React by default, any language later, real native mobile via React Native, export real code anytime.

## What's here

- `packages/core` Project Tree schema, design tokens, 16-language table + mobile lock + conversion, Block Registry (27 types), validator, immutable ops + undo/redo.
- `packages/compiler-react` Project Tree -> standalone React + TypeScript + Vite app.
- `apps/studio` the visual builder (React). Builds into one self-contained `dist/index.html`.
- `desktop` Electron shell -> Windows portable `.exe` + installer.
- `mobile` Capacitor shell -> Android `.apk`.
- `.github/workflows/build-apps.yml` builds everything in the cloud and publishes downloads to Releases.

## Download · 下载

| Platform | Get it |
| --- | --- |
| 🌐 Web | [wren.osian.tech](https://wren.osian.tech) (invite-only early access · 邀请制内测) |
| 🪟 Windows | `.exe` (portable or installer) from [Releases](https://github.com/dhyanamgit/wren/releases/latest) |
| 🤖 Android | `.apk` from [Releases](https://github.com/dhyanamgit/wren/releases/latest) |
| 🧠 Wren AI model | [Hugging Face](https://huggingface.co/dhyanam/wren-coder-7b-w4a16), see [docs/WREN-AI.md](docs/WREN-AI.md) |

## Build from source

Node.js 22.18+:

```bash
npm install
npm run build   # MCP server + studio (apps/studio/dist/index.html) + Wren Connect (apps/connect/dist/wren-connect.mjs)
npm test
npm start       # run your own Wren server (reads .env)
```

## Studio features

Templates (Blank + Meridian Studio, a 4-page matte studio site with full motion), live canvas in desktop/tablet/phone frames, tap-to-add or drag-and-drop blocks, layers with drag reordering, auto-generated inspector (text, lists, images, actions, data bindings, layout + style tokens), theme presets + color/type/shape editor, pages, interactive preview (cart, links, forms work), undo/redo + shortcuts, validation issues, language switcher with mobile lock + Convert to React Native, one-click React code export (.zip), light/dark mode, autosave.


## Self-hosting · 自建

- **Your own Wren server** (accounts, invites, cloud saves, publishing): [docs/SELF-HOSTING.md](docs/SELF-HOSTING.md)
- **Wren AI on your laptop** (Ollama, LM Studio, llama.cpp) or **on a GPU server** (vLLM, Vast.ai Serverless): [docs/WREN-AI.md](docs/WREN-AI.md)

## License

AGPL-3.0-only with additional terms under section 7 (attribution, no misrepresentation, no trademark rights). See
[LICENSE](LICENSE) and [NOTICE](NOTICE). Copyright © 2026 Osian Enterprise.

## 友情链接

[LINUX DO](https://linux.do)
