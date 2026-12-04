#!/usr/bin/env bash
# Wren Connect on your server, next to the sites it already hosts (like osian.tech).
# It adds ONE subdomain and never edits your other sites.
#   sudo bash install.sh wren.osian.tech              install or update
#   sudo bash install.sh wren.osian.tech --check      show what it would do, change nothing
#   sudo bash install.sh wren.osian.tech --uninstall  remove it again (other sites stay exactly as they are)
#   sudo bash install.sh wren.osian.tech --github     sign this server in to GitHub again (auto-updates from your private repo)
# Options: --email=you@example.com (certificate expiry mails)  --port=8787 (first install only)
set -euo pipefail

R="${WREN_ROOT:-}"   # tests install into a scratch root
APP="$R/opt/wren-connect"
UNIT="$R/etc/systemd/system/wren-connect.service"
HERE="$(cd "$(dirname "$0")" && pwd)"
DOMAIN="" CHECK=0 UNINSTALL=0 EMAIL="" WANT_PORT="" GITHUB=0
UPDATE_REPO="${WREN_UPDATE_REPO:-jinnysudo/nocode-studio}"
FEED_URL="https://api.github.com/repos/$UPDATE_REPO/contents/connect/latest.json?ref=main"
for a in "$@"; do
  case "$a" in
    --check|--dry-run) CHECK=1 ;;
    --uninstall) UNINSTALL=1 ;;
    --github) GITHUB=1 ;;
    --email=*) EMAIL="${a#--email=}" ;;
    --port=*) WANT_PORT="${a#--port=}" ;;
    -h|--help) sed -n '2,9p' "$0"; exit 0 ;;
    -*) echo "Unknown option: $a"; exit 1 ;;
    *) DOMAIN="$(printf '%s' "$a" | tr 'A-Z' 'a-z')" ;;
  esac
done
if ! printf '%s' "$DOMAIN" | grep -Eq '^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$'; then
  echo "Usage: sudo bash install.sh wren.yourdomain.com [--check | --uninstall]"; exit 1
fi
if [ -z "$R" ] && [ "$(id -u)" -ne 0 ]; then echo "Run it with sudo."; exit 1; fi
export DEBIAN_FRONTEND=noninteractive

say() { printf '%s\n' "$*"; }
step() { printf '\n==> %s\n' "$*"; }
warn() { printf '  ! %s\n' "$*"; }
run() { if [ "$CHECK" = 1 ]; then printf '  would run: %s\n' "$*"; else "$@"; fi; }
put() { # put <file>   (content on stdin)
  if [ "$CHECK" = 1 ]; then printf '  would write: %s\n' "$1"; cat >/dev/null; else mkdir -p "$(dirname "$1")"; cat > "$1"; fi
}
has() { command -v "$1" >/dev/null 2>&1; }
DOMAIN_RE="$(printf '%s' "$DOMAIN" | sed 's/[.]/\\./g')"
MARK="wren-connect $DOMAIN"

# ---------------------------------------------------------------- what's on this server?
listeners() { ss -ltnpH 2>/dev/null | awk '{print $4, $NF}' | grep -E ':(80|443) ' | grep -oE '\("[^"]+"' | tr -d '("' | sort -u | tr '\n' ' ' || true; }
web_busy() { ss -ltnH 2>/dev/null | awk '{print $4}' | grep -Eq ':(80|443)$'; }
port_busy() { ss -ltnH 2>/dev/null | awk '{print $4}' | grep -Eq "[:.]$1\$"; }

PANEL=""
if has clpctl || [ -d "$R/home/clp" ]; then PANEL="CloudPanel"
elif [ -d "$R/usr/local/CyberCP" ]; then PANEL="CyberPanel"
elif [ -d "$R/usr/local/hestia" ]; then PANEL="HestiaCP"
elif [ -d "$R/usr/local/psa" ]; then PANEL="Plesk"
elif [ -d "$R/usr/local/cpanel" ]; then PANEL="cPanel"
elif [ -d "$R/www/server/panel" ]; then PANEL="aaPanel"
elif [ -d "$R/data/coolify" ]; then PANEL="Coolify"
elif [ -d "$R/etc/dokploy" ]; then PANEL="Dokploy"
fi
L="$(listeners)"
if [ -n "$PANEL" ]; then MODE=panel
elif printf '%s' "$L" | grep -qw nginx && { [ -d "$R/etc/nginx/sites-enabled" ] || [ -d "$R/etc/nginx/conf.d" ]; }; then MODE=nginx
elif printf '%s' "$L" | grep -qw apache2 && has a2ensite; then MODE=apache
elif printf '%s' "$L" | grep -qw caddy && [ -f "$R/etc/caddy/Caddyfile" ]; then MODE=caddy
elif web_busy; then MODE=other
else MODE=fresh; fi

# nginx: our own file, and never a domain another site already serves
NGX="$R/etc/nginx"
if [ -d "$NGX/sites-enabled" ]; then NCONF="$NGX/sites-available/wren-connect-$DOMAIN.conf"; NLINK="$NGX/sites-enabled/wren-connect-$DOMAIN.conf"
else NCONF="$NGX/conf.d/wren-connect-$DOMAIN.conf"; NLINK=""; fi
ACONF="$R/etc/apache2/sites-available/wren-connect-$DOMAIN.conf"
CADDYFILE="$R/etc/caddy/Caddyfile"

# ---------------------------------------------------------------- uninstall
if [ "$UNINSTALL" = 1 ]; then
  step "Removing Wren Connect ($DOMAIN)"
  if [ -f "$UNIT" ]; then run systemctl disable --now wren-connect || true; run rm -f "$UNIT"; run systemctl daemon-reload; fi
  changed=0
  for f in "$NGX/sites-enabled/wren-connect-$DOMAIN.conf" "$NGX/sites-available/wren-connect-$DOMAIN.conf" "$NGX/conf.d/wren-connect-$DOMAIN.conf"; do
    if [ -e "$f" ] || [ -L "$f" ]; then run rm -f "$f"; changed=1; fi
  done
  if [ "$changed" = 1 ] && has nginx; then if [ "$CHECK" = 1 ] || nginx -t >/dev/null 2>&1; then run systemctl reload nginx; else warn "nginx's config test failed after removing the Wren site; nothing reloaded."; fi; fi
  if [ -f "$ACONF" ]; then run a2dissite "wren-connect-$DOMAIN.conf" >/dev/null || true; run rm -f "$ACONF"; if [ "$CHECK" = 1 ] || apachectl configtest >/dev/null 2>&1; then run systemctl reload apache2; fi; fi
  if [ -f "$CADDYFILE" ] && grep -q "^# $MARK\$" "$CADDYFILE"; then
    run cp "$CADDYFILE" "$CADDYFILE.bak-wren-$(date +%s)"
    run sed -i "/^# wren-connect $DOMAIN_RE\$/,/^# \/wren-connect $DOMAIN_RE\$/d" "$CADDYFILE"
    if has caddy; then run caddy validate --config "$CADDYFILE" --adapter caddyfile >/dev/null && run systemctl reload caddy; fi
  fi
  say ""
  say "Wren Connect is off and $DOMAIN is no longer served. Your other sites weren't touched."
  say "Kept $APP (your .env + keys). Delete it with: sudo rm -rf /opt/wren-connect"
  exit 0
fi

# ---------------------------------------------------------------- the plan
PORT=""
if [ -f "$APP/.env" ]; then PORT="$(grep -E '^PORT=' "$APP/.env" | tail -1 | cut -d= -f2 | tr -d '"'"'"' ' || true)"; fi
if [ -z "$PORT" ]; then
  PORT="${WANT_PORT:-8787}"
  while port_busy "$PORT"; do PORT=$((PORT + 1)); if [ "$PORT" -gt 8899 ]; then echo "No free port between 8787 and 8899."; exit 1; fi; done
fi
SERVER_IP="$(curl -fsS --max-time 5 https://api.ipify.org 2>/dev/null || true)"
DNS_IP="$(getent ahostsv4 "$DOMAIN" 2>/dev/null | awk 'NR==1{print $1}' || true)"

say "Wren Connect for $DOMAIN"
case "$MODE" in
  nginx) say "  Web server: nginx. Your sites on it stay as they are; Wren gets its own file for $DOMAIN." ;;
  apache) say "  Web server: Apache. Your sites on it stay as they are; Wren gets its own site for $DOMAIN." ;;
  caddy) say "  Web server: Caddy. Wren's block for $DOMAIN is added at the end of your Caddyfile (backed up first)." ;;
  panel) say "  Web server: managed by $PANEL. I won't edit it: you'll add one reverse-proxy site there (steps at the end)." ;;
  other) say "  Something else answers on ports 80/443 (${L:-unknown}). I won't touch it: you'll add one reverse proxy (steps at the end)." ;;
  fresh) say "  No web server yet: I'll install Caddy for automatic HTTPS." ;;
esac
say "  Wren Connect listens on 127.0.0.1:$PORT (only the web server talks to it)."
if [ -z "$DNS_IP" ]; then warn "$DOMAIN doesn't resolve yet. Add an A record: ${DOMAIN%%.*} -> ${SERVER_IP:-your server IP}. HTTPS waits until it does."
elif [ -n "$SERVER_IP" ] && [ "$DNS_IP" != "$SERVER_IP" ]; then warn "$DOMAIN points to $DNS_IP, but this server is $SERVER_IP (fine if it's behind Cloudflare's proxy)."
else say "  DNS: $DOMAIN -> $DNS_IP (this server)."; fi

if [ "$MODE" = nginx ] && grep -rlsE "server_name[^;]*[[:space:]]$DOMAIN_RE[[:space:];]" "$NGX" 2>/dev/null | grep -v "wren-connect-$DOMAIN.conf" | grep -q .; then
  warn "nginx already has another site for $DOMAIN, so I won't add one. Pick another subdomain, or point that site at 127.0.0.1:$PORT."
  MODE=other
fi

# ---------------------------------------------------------------- Node.js
# Wren needs Node 20+. If the system's Node is older, Wren gets its own private copy in /opt/wren-connect/runtime,
# so the Node your other sites and scripts use is never upgraded or replaced.
step "Node.js"
NODE_BIN="" SYS=""
for c in "${WREN_NODE:-}" "$APP/runtime/bin/node" ${WREN_NODE_PATHS:-/usr/bin/node /usr/local/bin/node}; do
  [ -n "$c" ] && [ -x "$c" ] || continue
  if [ "$("$c" -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)" -ge 20 ]; then NODE_BIN="$c"; break; fi
  [ -z "$SYS" ] && SYS="$c"
done
if [ -z "$NODE_BIN" ]; then
  [ -n "$SYS" ] && say "  System Node is $("$SYS" -v 2>/dev/null || echo old). It stays exactly as it is."
  case "$(uname -m)" in x86_64|amd64) NARCH=x64 ;; aarch64|arm64) NARCH=arm64 ;; *) echo "Unsupported CPU: $(uname -m)"; exit 1 ;; esac
  DIST="${WREN_NODE_DIST:-https://nodejs.org/dist/latest-v22.x}"
  if [ "$CHECK" = 1 ]; then
    say "  would download a private Node.js 22 for Wren into $APP/runtime"
  else
    LINE="$(curl -fsSL "$DIST/SHASUMS256.txt" | grep -E " node-v22\.[0-9.]+-linux-$NARCH\.tar\.xz\$" | head -1)"
    [ -n "$LINE" ] || { echo "Couldn't find Node.js 22 for linux-$NARCH at $DIST"; exit 1; }
    SUM="${LINE%% *}"; FILE="${LINE##* }"
    TMP="$(mktemp -d)"
    curl -fsSL "$DIST/$FILE" -o "$TMP/$FILE"
    if [ "$(sha256sum "$TMP/$FILE" | cut -d' ' -f1)" != "$SUM" ]; then rm -rf "$TMP"; echo "Node.js download didn't match its checksum; stopped."; exit 1; fi
    rm -rf "$APP/runtime"; mkdir -p "$APP/runtime"
    tar -xJf "$TMP/$FILE" -C "$APP/runtime" --strip-components=1
    rm -rf "$TMP"
  fi
  NODE_BIN="/opt/wren-connect/runtime/bin/node"
fi
NODE_REAL="$NODE_BIN"; case "$NODE_BIN" in /opt/wren-connect/*) NODE_REAL="$R$NODE_BIN" ;; esac
say "  Wren uses $NODE_BIN $([ -x "$NODE_REAL" ] && "$NODE_REAL" -v || true)"
# The service file must name the real path on this machine (without the test root)
case "$NODE_BIN" in "$R"/opt/wren-connect/*) [ -n "$R" ] && NODE_BIN="${NODE_BIN#"$R"}" ;; esac

# ---------------------------------------------------------------- the app
step "Wren Connect"
id wren >/dev/null 2>&1 || run useradd --system --home /opt/wren-connect --shell /usr/sbin/nologin wren
run mkdir -p "$APP"
run cp "$HERE/wren-connect.mjs" "$APP/wren-connect.mjs"
if [ -d "$HERE/studio" ]; then run rm -rf "$APP/studio"; run cp -r "$HERE/studio" "$APP/studio"; fi
KEY=""
if [ ! -f "$APP/.env" ]; then
  KEY="$(head -c 24 /dev/urandom | base64 | tr '+/' '-_' | tr -d '=\n')"
  sed -e "s#connect.example.com#$DOMAIN#g" -e "s#^RELAY_KEY=.*#RELAY_KEY=$KEY#" -e "s#^PORT=.*#PORT=$PORT#" "$HERE/.env.example" | put "$APP/.env"
fi
# Auto-update (keeps an existing .env as it is, only adds what's missing)
set_env() { if grep -q "^$1=" "$APP/.env"; then sed -i "s#^$1=.*#$1=$2#" "$APP/.env"; else printf '%s=%s\n' "$1" "$2" >> "$APP/.env"; fi; }
if [ "$CHECK" != 1 ]; then
  grep -q '^UPDATE_URL=https://raw.githubusercontent.com/jinnysudo/wren-updates/' "$APP/.env" && set_env UPDATE_URL "$FEED_URL"
  for kv in "AUTO_UPDATE=1" "UPDATE_URL=$FEED_URL" "UPDATE_EVERY_MIN=15"; do
    grep -q "^${kv%%=*}=" "$APP/.env" || printf '%s\n' "$kv" >> "$APP/.env"
  done
else
  say "  would turn on auto-update (checks your repo for a new Wren every 15 minutes)"
fi

# ---------------------------------------------------------------- GitHub sign-in (updates from the private repo)
step "GitHub sign-in (for updates from $UPDATE_REPO)"
gh_can_read() { [ -n "$1" ] && curl -fsS -o /dev/null -H "Authorization: Bearer $1" -H "User-Agent: wren-connect" "https://api.github.com/repos/$UPDATE_REPO"; }
CUR_TOKEN="$(grep -E '^GITHUB_TOKEN=' "$APP/.env" 2>/dev/null | tail -1 | cut -d= -f2- || true)"
if [ "$CHECK" = 1 ]; then
  if [ -n "$CUR_TOKEN" ] && [ "$GITHUB" != 1 ]; then say "  already signed in"; else say "  would sign this server in to GitHub (you type a short code at github.com/login/device)"; fi
elif [ -n "$CUR_TOKEN" ] && [ "$GITHUB" != 1 ] && gh_can_read "$CUR_TOKEN"; then
  say "  Signed in. Updates come from $UPDATE_REPO."
elif [ ! -t 0 ] && [ -z "${WREN_FORCE_TTY:-}" ]; then
  warn "Not signed in to GitHub, so no auto-updates yet. In a terminal run: bash install.sh $DOMAIN --github"
else
  if ! has gh; then
    say "  Installing the GitHub CLI (only used for this sign-in)"
    mkdir -p -m 755 /etc/apt/keyrings
    curl -fsSL https://cli.github.com/packages/githubcli-archive-keyring.gpg -o /etc/apt/keyrings/githubcli-archive-keyring.gpg
    chmod go+r /etc/apt/keyrings/githubcli-archive-keyring.gpg
    echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/githubcli-archive-keyring.gpg] https://cli.github.com/packages stable main" > /etc/apt/sources.list.d/github-cli.list
    apt-get update -y && apt-get install -y gh
  fi
  say ""
  say "  GitHub shows a one-time code (like ABCD-1234) below. On your phone or laptop:"
  say "    1. open https://github.com/login/device   2. type the code   3. approve"
  say "  If it asks anything else, press Enter. If it offers to open a browser here, that's fine to skip."
  say ""
  GHD="$(mktemp -d)"
  if GH_BROWSER=echo BROWSER=echo GH_PROMPT_DISABLED= GH_CONFIG_DIR="$GHD" gh auth login --hostname github.com --git-protocol https --web --scopes repo --insecure-storage && TOKEN="$(GH_CONFIG_DIR="$GHD" gh auth token)" && gh_can_read "$TOKEN"; then
    set_env GITHUB_TOKEN "$TOKEN"
    say "  Signed in. Updates come from $UPDATE_REPO (the token is kept only in $APP/.env, readable by Wren alone)."
  else
    warn "GitHub sign-in didn't finish, or that account can't read $UPDATE_REPO. Try again: bash install.sh $DOMAIN --github"
  fi
  rm -rf "$GHD"
fi
run chown -R wren:wren "$APP"
[ "$CHECK" = 1 ] || chmod 600 "$APP/.env"
sed "s#/usr/bin/node#$NODE_BIN#" "$HERE/wren-connect.service" | put "$UNIT"
run systemctl daemon-reload
run systemctl enable wren-connect
run systemctl restart wren-connect

# ---------------------------------------------------------------- HTTPS for the subdomain
step "HTTPS for $DOMAIN"
if [ -n "$EMAIL" ]; then CB_MAIL=(--email "$EMAIL"); else CB_MAIL=(--register-unsafely-without-email); fi
certify() { # certify nginx|apache
  if [ -z "$DNS_IP" ]; then warn "Skipping the certificate until $DOMAIN resolves. Re-run this installer then."; return 0; fi
  if ! has certbot; then run apt-get install -y certbot "python3-certbot-$1"; fi
  if ! run certbot "--$1" -d "$DOMAIN" --non-interactive --agree-tos --redirect --keep-until-expiring "${CB_MAIL[@]}"; then
    warn "Couldn't get a certificate yet (DNS still spreading?). $DOMAIN works over http meanwhile; re-run this installer later."
  fi
}

case "$MODE" in
  nginx)
    created=0
    if [ ! -f "$NCONF" ]; then
      created=1
      sed -e "s#__DOMAIN__#$DOMAIN#g" -e "s#__PORT__#$PORT#g" <<'NGINX' | put "$NCONF"
# wren-connect: added by Wren's install.sh. Serves only __DOMAIN__; remove with: install.sh __DOMAIN__ --uninstall
server {
    listen 80;
    listen [::]:80;
    server_name __DOMAIN__;
    client_max_body_size 8m;
    location / {
        proxy_pass http://127.0.0.1:__PORT__;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header Connection "";
        # MCP + the studio relay are streams: pass every event straight through
        proxy_buffering off;
        proxy_cache off;
        proxy_read_timeout 1h;
        proxy_send_timeout 1h;
    }
}
NGINX
      if [ -n "$NLINK" ]; then run ln -sf "$NCONF" "$NLINK"; fi
    else
      run sed -i "s#proxy_pass http://127.0.0.1:[0-9]*;#proxy_pass http://127.0.0.1:$PORT;#" "$NCONF"
    fi
    if [ "$CHECK" != 1 ] && ! nginx -t 2>/tmp/wren-nginx-test.log; then
      cat /tmp/wren-nginx-test.log >&2
      if [ "$created" = 1 ]; then rm -f "$NCONF"; [ -n "$NLINK" ] && rm -f "$NLINK"; fi
      warn "nginx didn't accept the new site, so I took it back out. Nothing was reloaded: your sites are untouched."
      exit 1
    fi
    run systemctl reload nginx
    certify nginx
    ;;
  apache)
    created=0
    run a2enmod proxy proxy_http headers
    if [ ! -f "$ACONF" ]; then
      created=1
      sed -e "s#__DOMAIN__#$DOMAIN#g" -e "s#__PORT__#$PORT#g" <<'APACHE' | put "$ACONF"
# wren-connect: added by Wren's install.sh. Serves only __DOMAIN__; remove with: install.sh __DOMAIN__ --uninstall
<VirtualHost *:80>
    ServerName __DOMAIN__
    ProxyPreserveHost On
    ProxyRequests Off
    ProxyPass / http://127.0.0.1:__PORT__/ flushpackets=on timeout=3600
    ProxyPassReverse / http://127.0.0.1:__PORT__/
    SetEnvIf Request_URI "^/(mcp|relay)" no-gzip=1
</VirtualHost>
APACHE
      run a2ensite "wren-connect-$DOMAIN.conf"
    else
      run sed -i "s#http://127.0.0.1:[0-9]*/#http://127.0.0.1:$PORT/#g" "$ACONF"
    fi
    if [ "$CHECK" != 1 ] && ! apachectl configtest 2>/tmp/wren-apache-test.log; then
      cat /tmp/wren-apache-test.log >&2
      if [ "$created" = 1 ]; then a2dissite "wren-connect-$DOMAIN.conf" >/dev/null 2>&1 || true; rm -f "$ACONF"; fi
      warn "Apache didn't accept the new site, so I took it back out. Nothing was reloaded: your sites are untouched."
      exit 1
    fi
    run systemctl reload apache2
    certify apache
    ;;
  caddy|fresh)
    if [ "$MODE" = fresh ] && ! has caddy; then
      run apt-get install -y debian-keyring debian-archive-keyring apt-transport-https curl gnupg
      if [ "$CHECK" = 1 ]; then say "  would add Caddy's apt repository and install caddy"; else
        curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
        curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' > /etc/apt/sources.list.d/caddy-stable.list
        apt-get update -y && apt-get install -y caddy
      fi
    fi
    if [ "$MODE" = fresh ] && [ -f "$CADDYFILE" ] && grep -q '^:80' "$CADDYFILE" && [ "$(grep -cvE '^[[:space:]]*(#|$)' "$CADDYFILE")" -lt 6 ]; then
      run cp "$CADDYFILE" "$CADDYFILE.bak-wren-$(date +%s)"
      if [ "$CHECK" != 1 ]; then : > "$CADDYFILE"; fi   # only Caddy's own welcome page was there
    fi
    if [ -f "$CADDYFILE" ] && grep -q "^# $MARK\$" "$CADDYFILE"; then
      run sed -i "/^# wren-connect $DOMAIN_RE\$/,/^# \/wren-connect $DOMAIN_RE\$/ s#reverse_proxy 127.0.0.1:[0-9]*#reverse_proxy 127.0.0.1:$PORT#" "$CADDYFILE"
    else
      [ -f "$CADDYFILE" ] && run cp "$CADDYFILE" "$CADDYFILE.bak-wren-$(date +%s)"
      if [ "$CHECK" = 1 ]; then say "  would add a $DOMAIN block to $CADDYFILE"; else
        mkdir -p "$(dirname "$CADDYFILE")"
        printf '\n# %s\n%s {\n\tencode gzip\n\treverse_proxy 127.0.0.1:%s {\n\t\tflush_interval -1\n\t}\n}\n# /%s\n' "$MARK" "$DOMAIN" "$PORT" "$MARK" >> "$CADDYFILE"
      fi
    fi
    if [ "$CHECK" != 1 ] && has caddy && ! caddy validate --config "$CADDYFILE" --adapter caddyfile >/tmp/wren-caddy-test.log 2>&1; then
      cat /tmp/wren-caddy-test.log >&2
      last="$(ls -t "$CADDYFILE".bak-wren-* 2>/dev/null | head -1 || true)"
      if [ -n "$last" ]; then cp "$last" "$CADDYFILE"; fi
      warn "Caddy didn't accept the change, so I put your Caddyfile back. Nothing was reloaded."
      exit 1
    fi
    run systemctl reload caddy
    ;;
esac

if [ -z "$R" ] && has ufw && ufw status 2>/dev/null | grep -q "Status: active"; then run ufw allow 80/tcp >/dev/null; run ufw allow 443/tcp >/dev/null; fi

# ---------------------------------------------------------------- done
if [ "$CHECK" = 1 ]; then say ""; say "That's the plan. Nothing was changed. Run it again without --check to install."; exit 0; fi
sleep "${WREN_SLEEP:-2}"
say ""
if curl -fsS "http://127.0.0.1:$PORT/health" >/dev/null 2>&1; then say "Wren Connect is running."; else warn "Wren Connect didn't answer yet: sudo journalctl -u wren-connect -n 50"; fi
if [ "$MODE" = panel ] || [ "$MODE" = other ]; then
  say ""
  say "One step left: add a reverse-proxy site in ${PANEL:-your web server}:"
  say "  Domain:   $DOMAIN"
  say "  Proxy to: http://127.0.0.1:$PORT"
  say "  HTTPS:    turn on a Let's Encrypt certificate for it"
  case "$PANEL" in
    CloudPanel) say "  CloudPanel: Sites -> Add Site -> Create a Reverse Proxy -> Domain Name $DOMAIN, Reverse Proxy Url http://127.0.0.1:$PORT."
                say "              Then open the site -> SSL/TLS -> Actions -> New Let's Encrypt Certificate." ;;
    CyberPanel) say "  CyberPanel: Websites -> Create Website ($DOMAIN) -> Issue SSL. Then Websites -> List -> Manage -> vHost Conf, add:"
                printf '    extprocessor wrenconnect {\n      type                    proxy\n      address                 127.0.0.1:%s\n      maxConns                100\n      initTimeout             60\n      retryTimeout            0\n      respBuffer              0\n    }\n    context / {\n      type                    proxy\n      handler                 wrenconnect\n      addDefaultCharset       off\n    }\n' "$PORT" ;;
    "") say "  Streaming must pass straight through (Wren sends X-Accel-Buffering: no, which nginx-based setups honor)." ;;
    *) say "  In $PANEL, look for \"reverse proxy\" (or \"proxy pass\") when adding the domain." ;;
  esac
fi
say ""
say "Address: https://$DOMAIN   (check https://$DOMAIN/health)"
if grep -q '^GITHUB_TOKEN=' "$APP/.env" 2>/dev/null; then say "Auto-update: on. New Wren builds from $UPDATE_REPO install themselves within ~15 minutes."
else say "Auto-update: waiting for GitHub sign-in (bash install.sh $DOMAIN --github)."; fi
if [ -n "$KEY" ]; then say "Relay key (Wren -> Agents -> Connect server): $KEY"; else say "Kept your existing $APP/.env (relay key + sign-in apps)."; fi
