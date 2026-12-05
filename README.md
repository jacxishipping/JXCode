# JXCode

> **Build visually. Export real code.**  
> JXCode edition, modified 2026-12-04  
> Based on [Wren by Osian Enterprise](https://github.com/dhyanamgit/wren)

A visual website and app builder that generates real, production-ready code.
Drag, style, and connect — then export to React, Vue, Svelte, or native mobile.
No lock-in. Real code, yours to keep.

---

[Open JXCode](http://ec2-3-144-186-230.us-east-2.compute.amazonaws.com)

## Features

- **Visual canvas** — drag-and-drop blocks, live preview in desktop/tablet/phone frames
- **Export real code** — React + TypeScript + Vite, ready to ship
- **Native mobile** — React Native, SwiftUI, Kotlin Compose exports
- **AI Agent** — built-in agent with any model (OpenRouter, local, or custom)
- **One-click integrations** — Google, Stripe, Supabase, Notion, 40+ providers
- **Cloud sync** — projects follow you across devices
- **Recovery and backups** — visible save failures, local recovery copies, and portable project backups
- **Safer GitHub publishing** — review remote overwrite risks; auto-push pauses instead of replacing remote edits
- **Publishing** — one-click deploy with hosting, custom domains, CDN
- **Built-in database** — collections, formulas, workflows, APIs
- **Analytics** — page views, events, A/B testing
- **Import React** — paste React code and edit it visually
- **Self-contained studio** — single HTML file, works offline

See [Project safety](docs/PROJECT-SAFETY.md) for recovery, backup restoration, and Git conflict handling.

## Quick start

```bash
git clone https://github.com/jacxishipping/JXCode.git
cd JXCode
npm ci
npm run build
npm start
```

Or open `apps/studio/dist/index.html` directly — no server needed for local use.

## What is inside

| Package | What it does |
|---|---|
| `packages/core` | Project schema, design tokens, block registry, validator, undo/redo |
| `packages/compiler-react` | Project → React + TypeScript + Vite app |
| `packages/compiler-rn` | Project → React Native app |
| `packages/compiler-swiftui` | Project → SwiftUI app |
| `packages/compiler-compose` | Project → Kotlin Compose app |
| `packages/mcp` | MCP server for AI agents |
| `packages/ai` | WrenML format, model training pipeline, scoring |
| `apps/studio` | The visual builder — builds to a single HTML file |
| `apps/connect` | Server: accounts, cloud sync, hosting, AI, integrations |

## Self-host

One Linux server, 1 GB RAM:

```bash
cp apps/connect/deploy/.env.example .env
npm start
```

Full guide: [SELF-HOSTING.md](docs/SELF-HOSTING.md)

## Download

| Platform | Link |
|---|---|
| **Web** | [ec2-3-144-186-230.us-east-2.compute.amazonaws.com](http://ec2-3-144-186-230.us-east-2.compute.amazonaws.com) |
| **Windows** | `.exe` from [Releases](https://github.com/jacxishipping/JXCode/releases/latest) |
| **Android** | `.apk` from [Releases](https://github.com/jacxishipping/JXCode/releases/latest) |

## Edition notes

See [JXCODE.md](docs/JXCODE.md) for branding, compatibility, and deployment details.

## License

AGPL-3.0-only with additional terms (attribution, no misrepresentation).
See [LICENSE](LICENSE) and [NOTICE](NOTICE).

Built on [Wren by Osian Enterprise](https://github.com/dhyanamgit/wren).
Copyright (c) 2026 Osian Enterprise.
