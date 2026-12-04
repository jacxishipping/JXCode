# Wren server guide: update + Wren Hosting

Everything happens in your server's terminal (hPanel → VPS → Browser terminal, or `ssh root@YOUR_IP`).
Your `.env`, your other sites (osian.tech) and your data are never touched by these steps.

---

## Part 1 · Put the fixes on your server

This kit has the new Wren Connect **and** the new web studio inside it (photos, Meridian sections, export preview).

1. **Upload** `wren-connect-kvm.zip` to the server (hPanel file manager, or from your PC:
   `scp wren-connect-kvm.zip root@YOUR_IP:/root/`).
2. **Unzip and install** (re-running the installer is the update; it keeps your `.env`):

   ```bash
   cd /root
   apt-get install -y unzip
   rm -rf wren-connect-kvm && unzip -o wren-connect-kvm.zip -d . && cd wren-connect-kvm
   sudo bash install.sh wren.osian.tech
   ```

3. **Check it's the new build:**

   ```bash
   curl -s https://wren.osian.tech/health
   ```

   `"build"` should be **202611141122** or newer.

4. **Check the photos** open in your browser (you should see a plane wing):
   `https://wren.osian.tech/starter/wing.webp`

5. **Open the studio** at `https://wren.osian.tech/` and press **Ctrl + Shift + R** once (skips the old cached copy).
   Make a new Meridian project: every photo loads, and **Add → Sections** are all in the Meridian look.

> The desktop app (.exe) and the phone app (.apk) get these fixes with the next app release.
> The studio at wren.osian.tech has them right away.

---

## Part 2 · Turn on publishing (Wren Hosting)

> **nginx servers (yours):** skip the steps below and run, from this folder:
> `sudo bash enable-hosting.sh wren.osian.tech you@example.com`
> It does DNS, the wildcard certificate (renews itself through Hostinger's DNS API), nginx, `.env`, memory, and
> custom domains (a timer gives every verified domain its own certificate). Re-running it is safe.
> The steps below are for Caddy servers.

Each published site lives at `https://<name>.wren.osian.tech`.

### Step 1 · DNS (one new record)

Where osian.tech's DNS lives (hPanel → Domains → osian.tech → DNS, or Cloudflare):

| Type | Name     | Points to                                   |
|------|----------|---------------------------------------------|
| A    | `*.wren` | the same IP as the `wren` record (your VPS) |

On Cloudflare: **DNS only** (grey cloud). Check it after a few minutes:

```bash
dig +short test.wren.osian.tech      # should print your server's IP
```

### Step 2 · Turn hosting on in `.env`

```bash
sudo nano /opt/wren-connect/.env
```

Set these two lines (add them if missing), then save (Ctrl + O, Enter, Ctrl + X):

```
WREN_SITES_DOMAIN=wren.osian.tech
WREN_ADMIN_EMAILS=you@example.com
```

### Step 3 · Give Wren enough memory for builds

```bash
systemctl show wren-connect -p MemoryMax
```

If it doesn't say `MemoryMax=805306368` (768 MB):

```bash
sudo systemctl edit wren-connect
```

Type these two lines into the empty space, save and close:

```
[Service]
MemoryMax=768M
```

Then restart:

```bash
sudo systemctl restart wren-connect
```

### Step 4 · Certificates for every site

Find out what serves your sites:

```bash
sudo bash install.sh wren.osian.tech --check
```

**If it says Caddy:**

1. Open the Caddyfile: `sudo nano /etc/caddy/Caddyfile`
2. At the **very top**, add this global block. If the file already starts with a `{ … }` block, put just the
   three `on_demand_tls` lines inside it instead:

   ```
   {
   	on_demand_tls {
   		ask http://127.0.0.1:8787/host/ask
   	}
   }
   ```

3. At the **bottom**, add the two site blocks:

   ```
   *.wren.osian.tech {
   	tls {
   		on_demand
   	}
   	encode gzip zstd
   	reverse_proxy 127.0.0.1:8787 {
   		flush_interval -1
   	}
   }

   https:// {
   	tls {
   		on_demand
   	}
   	encode gzip zstd
   	reverse_proxy 127.0.0.1:8787 {
   		flush_interval -1
   	}
   }
   ```

   (If Wren Connect runs on another port, use that instead of 8787. The installer printed it, and
   `grep PORT /opt/wren-connect/.env` shows it.)

4. Check and reload (reload never drops your other sites):

   ```bash
   sudo caddy validate --config /etc/caddy/Caddyfile && sudo systemctl reload caddy
   ```

**If it says nginx or Apache:** stop here and tell Brain. Those can't make a certificate per site on their own,
so Wren will give you a one-command setup for them instead.

### Step 5 · Publish

In the studio: **Publish** (next to Export) → pick an address → **Publish**. The first visit takes a few seconds
while the certificate is made; after that it's instant. Custom domains: Publish → **Your domain**.

---

## If something's off

```bash
sudo systemctl status wren-connect          # running?
sudo journalctl -u wren-connect -n 100      # recent logs
curl -s https://wren.osian.tech/health      # build + what's on
```

Undo the update: unzip the previous kit and run `sudo bash install.sh wren.osian.tech` from it (your `.env` stays).
