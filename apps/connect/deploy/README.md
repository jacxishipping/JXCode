# Wren Connect on your Hostinger KVM (next to osian.tech)

Wren Connect is the one small server Wren needs. It does three jobs:

- **Agents (MCP).** Claude, Cursor, VS Code and other AI agents reach a project that's open in Wren.
- **One-click sign-in.** It holds Wren's OAuth app secrets, so integrations connect with one click. Secrets never leave the server.
- **The web studio.** It serves Wren itself at its address.

It's one Node file with no dependencies and uses about 50 MB of RAM. It runs on its own subdomain, so **osian.tech keeps running exactly as it is**. The installer never edits your other sites.

## 1. Add the subdomain (DNS)

Where osian.tech's DNS lives (hPanel → Domains → osian.tech → DNS / Nameservers, or Cloudflare), add one record:

| Type | Name | Points to |
|------|------|-----------|
| A | `wren` | the same IP osian.tech uses (your KVM's IP) |

On Cloudflare, set the record to **DNS only** (grey cloud) for the first install.

## 2. Look before you leap

Open the KVM's terminal (hPanel → VPS → **Browser terminal**, or `ssh root@YOUR_IP`), upload `wren-connect-kvm.zip`, then run:

```bash
apt-get install -y unzip && unzip -o wren-connect-kvm.zip -d wren-connect-kvm && cd wren-connect-kvm
sudo bash install.sh wren.osian.tech --check
```

`--check` changes nothing. It shows:

- what already serves osian.tech (nginx, Apache, Caddy, or a panel like CloudPanel / CyberPanel);
- exactly what the installer would add;
- whether DNS is ready.

## 3. Install

```bash
sudo bash install.sh wren.osian.tech --email=you@osian.tech
```

What happens depends on what already serves osian.tech:

| Already on the server | What the installer does |
|---|---|
| **nginx** | Adds its own file, `wren-connect-wren.osian.tech.conf`. It runs `nginx -t` first, then a reload (never a restart), then gets a certificate with certbot for the new name only. If the test fails, it takes the file back out. |
| **Apache** | Adds its own site, runs `apachectl configtest`, reloads, then gets a certificate with certbot. If the test fails, the site comes back out. |
| **Caddy** | Backs up the Caddyfile, then appends one marked block. If Caddy rejects it, the backup goes back. Caddy issues the certificate itself. |
| **A panel** (CloudPanel, CyberPanel, Plesk…) | Leaves the panel alone and prints the exact reverse-proxy steps for it. On CloudPanel: Sites → Add Site → Create a Reverse Proxy → `wren.osian.tech` → `http://127.0.0.1:8787`, then add a Let's Encrypt certificate. |
| **Nothing yet** | Installs Caddy. |

Wren Connect itself listens only on `127.0.0.1` (port 8787, or the next free one). It runs as a locked-down `wren-connect` service, and the installer prints your **relay key**.

Check it by opening `https://wren.osian.tech/health`.

## 4. Point Wren at it

In Wren, open **Agents → Connect server**. Paste `https://wren.osian.tech` and the relay key, then turn on **Share with agents**. Each agent gets a ready-made config. The web studio is at `https://wren.osian.tech/`.

## 5. One-click sign-in apps (when you're ready)

For each service (Google, GitHub, Notion…):

1. Create an OAuth app.
2. Set its redirect URL to `https://wren.osian.tech/oauth/callback`.
3. Add the app's id and secret to `/opt/wren-connect/.env`, then run `sudo systemctl restart wren-connect`.

About 40 providers are preset (see `.env.example`).

## Everyday

```bash
sudo systemctl status wren-connect          # running?
sudo journalctl -u wren-connect -n 100      # logs (LOG=1 in .env for request logs)
sudo bash install.sh wren.osian.tech        # update: re-run with a new kit (keeps your .env)
sudo bash install.sh wren.osian.tech --uninstall   # remove it; osian.tech stays as it is
```

## Updates install themselves

Every 15 minutes Wren Connect checks the public update feed (`jinnysudo/wren-updates`). When a newer build is there, it:

1. downloads it and checks its SHA-256;
2. boots it on a spare local port and waits for a healthy `/health`;
3. only then swaps it in and restarts.

The installer, nginx and your `.env` are never touched by an update. The previous version stays next to the new one as `*.prev`. Set `AUTO_UPDATE=0` in `.env` to switch auto-updates off.

## Security

- Secrets live only in `/opt/wren-connect/.env` (mode 600, readable by the service user only).
- Sign-ins use PKCE, checked by Connect itself. Each sign-in state works once and expires after 10 minutes.
- Codes are only swapped for tokens from trusted studio addresses.
- Every shared project has its own tab token and agent token.
- Stopping sharing turns the agent address off immediately.
- With `RELAY_KEY` set, only you can share projects through the server.
- Request logs are off by default.

## Stock photos

The studio searches free photos through this server. Openverse works out of the box. Set `WREN_UNSPLASH_KEY` and `WREN_PEXELS_KEY` in `.env` to add Unsplash and Pexels (the keys never leave the server). `/health` lists which sources are on.


## Wren Hosting (v1.1a)

Studios publish sites to this server with one click (Publish, next to Export). Each site gets
`https://<address>.<WREN_SITES_DOMAIN>`, previews get `https://<address>--<id>.<WREN_SITES_DOMAIN>`.

1. DNS: add an `A` record for `*.<your sites domain>` pointing at this server (for example `*.wren.osian.tech`).
2. In `.env`: `WREN_SITES_DOMAIN=wren.osian.tech` (or another domain you own), then restart Wren Connect.
3. Caddy: add the lines from `Caddyfile.sites` (certificates are issued per site, on first visit, only for real sites).

Builds run on this server with esbuild (installed once into `DATA_DIR/hosting/toolchain`); project code is
bundled, never run. Every publish is kept (newest 20 per site), any of them can go live again, and sites can have a
password.

**Server functions (v1.1b).** The export's `api/*` functions (form emails, checkout + payment webhooks, the app's MCP
server, saved API requests) run here too, each deploy in its own Node process under Node's permission model: it can
read only its own bundle (not Wren Connect's files), can't start other programs, and only sees that site's
environment variables (the secrets from the studio's connections, sealed at rest, plus anything set in Publish →
Server functions). Idle functions stop after 5 minutes.

**Custom domains (v1.1b).** In Publish → Your domain, add `www.example.com` (CNAME to the site's address) or
`example.com` (A record to this server), or just the TXT record to prove it's yours. Wren checks the DNS, Caddy issues
the certificate on the first visit (the `https://` block in `Caddyfile.sites`), and the Wren address forwards to it.

**Speed + CDN (v2.5b).** Every publish gets brotli and gzip copies of its text files, served by what each browser
accepts; files also answer byte ranges (video seeking) and `If-None-Match`, and hot files stay in memory. Content-hashed
`/assets/` are cached for a year, pages are `max-age=0` for browsers but edge-cacheable for 10 minutes
(`CDN-Cache-Control`), password sites and previews are never cached. To put Cloudflare in front:

1. Move the sites domain's DNS to Cloudflare and turn the proxy (orange cloud) on for `*.<sites domain>`.
   Note: Cloudflare's free certificate covers `*.osian.tech` but not `*.wren.osian.tech` (two levels deep): that needs
   Advanced Certificate Manager, or use a sites domain one level deep (for example `*.wrensites.com`).
2. SSL/TLS mode **Full (strict)** (Caddy still has real certificates). Optional: a Cache Rule "Eligible for cache"
   for the sites hostnames so pages are cached too (assets are cached either way).
3. In `.env`: `WREN_CDN=cloudflare`, `CLOUDFLARE_API_TOKEN` (Zone → Cache Purge), `CLOUDFLARE_ZONE_ID`,
   `WREN_TRUST_CDN=cloudflare`, then restart. Custom domains stay direct unless they're on Cloudflare too.

Other CDNs (Bunny, Fastly, CloudFront through a small function): set `WREN_CDN_PURGE_URL` and Wren POSTs
`{ hosts, paths }` there on every change.
