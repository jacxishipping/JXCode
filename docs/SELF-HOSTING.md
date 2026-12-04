# Run Wren yourself · 自建部署

Wren is two parts:

- **The studio**: the visual builder. One self-contained file, `apps/studio/dist/index.html`.
- **Wren Connect**: a small Node server that serves the studio and adds accounts, cloud saves, sharing, one-click sign-ins (Google, LINUX DO, Supabase, Stripe...), Wren AI and publishing. One file, `apps/connect/dist/wren-connect.mjs`, with its data in SQLite.

You can run only the studio (everything stays on your device), or both.

## 1. Build from source

You need **Node.js 22.18 or newer** and git.

```bash
git clone https://github.com/dhyanamgit/wren
cd wren
npm install
npm run build        # MCP server + studio + Wren Connect
npm test             # optional: the unit tests
```

## 2a. Studio only (no server)

Open `apps/studio/dist/index.html` in a browser. Projects save in that browser, and export to code works fully. Accounts, cloud sync, sharing, publishing and Wren AI need a server.

The Windows (.exe) and Android (.apk) apps from **Releases** are the same studio in an app shell.

## 2b. Your own server (Linux, 1 GB RAM is enough)

```bash
cp apps/connect/deploy/.env.example .env     # then edit it (below)
npm start                                    # serves the studio + API on PORT (default 8787)
```

The smallest `.env` that works:

```ini
PUBLIC_URL=https://wren.example.com
PORT=8787
AUTO_UPDATE=0                       # self-hosted: you update by pulling + rebuilding
WREN_ADMIN_EMAILS=you@gmail.com     # who can open /admin
# Email codes for email + password sign-up (any SMTP server; Gmail needs an app password)
WREN_SMTP_HOST=smtp.gmail.com
WREN_SMTP_PORT=465
WREN_SMTP_USER=you@gmail.com
WREN_SMTP_PASS=your-app-password
WREN_MAIL_FROM=Wren <you@gmail.com>
```

Optional:

| Feature | Settings |
| --- | --- |
| Sign in with Google | `WREN_OAUTH_GOOGLE_CLIENT_ID`, `WREN_OAUTH_GOOGLE_CLIENT_SECRET` (redirect URI `PUBLIC_URL/oauth/callback`) |
| Sign in with LINUX DO | `WREN_OAUTH_LINUXDO_CLIENT_ID`, `WREN_OAUTH_LINUXDO_CLIENT_SECRET` (from connect.linux.do, same redirect URI) |
| Wren AI | `WREN_AI_URL`, `WREN_AI_KEY`, `WREN_AI_MODEL`, see [WREN-AI.md](WREN-AI.md) |
| Other one-click sign-ins | paste client IDs on `/admin/apps`, or `WREN_OAUTH_<NAME>_CLIENT_ID` / `_CLIENT_SECRET` |

Put it behind HTTPS. `apps/connect/deploy/Caddyfile` does that with automatic certificates, and `wren-connect.service` runs it with systemd. Docker users can use `apps/connect/deploy/docker-compose.yml`. Publishing sites (Wren Hosting) is covered in `apps/connect/deploy/GUIDE.md`.

## 3. Invites and the account limit

Open `https://your-server/admin` signed in with an email from `WREN_ADMIN_EMAILS`:

- invite-only on/off, the account limit, invites per person
- allowed email domains for sign-up (default `qq.com`, `gmail.com`)
- Google: admins only or everyone; LINUX DO: on/off, lowest trust level, skip invites
- make invite links in bulk, see who joined and who invited them

## 4. Point the studio or apps at your server

In the studio or the apps: open **Agents → Connect server** and enter your `PUBLIC_URL`. The studio served by your own server already uses it.

## 5. Updating

```bash
git pull && npm install && npm run build && sudo systemctl restart wren-connect
```

## Credit

Wren is AGPL-3.0 with attribution terms ([NOTICE](../NOTICE)). If you run a changed copy for other people, publish your changes and keep the visible "Based on Wren by Osian Enterprise" credit.
