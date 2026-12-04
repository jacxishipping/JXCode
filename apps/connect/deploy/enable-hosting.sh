#!/usr/bin/env bash
# Wren Hosting on nginx + Hostinger DNS, in one go:
#   sudo bash enable-hosting.sh wren.osian.tech you@email
# Sites live at https://<name>.wren.osian.tech. One wildcard certificate covers all of them; it is proved through
# Hostinger's DNS API and renews by itself (certbot's timer). Your other nginx sites (osian.tech) are not touched.
set -euo pipefail
SITES="${1:-wren.osian.tech}"
ADMIN="${2:-}"
ZONE="${ZONE:-$(printf '%s' "$SITES" | awk -F. '{print $(NF-1)"."$NF}')}"
SUB="${SITES%.$ZONE}"
APP=/opt/wren-connect
ENVF="$APP/.env"
API="https://developers.hostinger.com/api/dns/v1/zones/$ZONE"
TOKF=/etc/wren/hostinger.token
say() { printf '\n==> %s\n' "$*"; }
die() { printf '\n!! %s\n' "$*" >&2; exit 1; }
[ "$(id -u)" = 0 ] || die "Run it with sudo."
[ -f "$ENVF" ] || die "Wren Connect isn't installed here yet (no $ENVF). Run install.sh first."
command -v nginx >/dev/null || die "nginx isn't on this server."
command -v curl >/dev/null || apt-get install -y curl
command -v certbot >/dev/null || apt-get install -y certbot python3-certbot-nginx
PORT="$(grep -E '^PORT=' "$ENVF" | tail -1 | cut -d= -f2 || true)"; PORT="${PORT:-8787}"

say "Hostinger API token"
mkdir -p /etc/wren && chmod 700 /etc/wren
if [ ! -s "$TOKF" ]; then
  echo "Make a token in hPanel -> API -> Generate token."
  echo "Set its expiry to 'Never' (or the longest it offers): the certificate renews itself with it every ~60 days,"
  echo "and an expired token means published sites lose HTTPS. If it must expire, re-run this script with a new token before then."
  read -rsp "Paste the token (it won't show): " T; echo
  printf '%s' "$T" > "$TOKF"; chmod 600 "$TOKF"
fi
TOKEN="$(cat "$TOKF")"
code="$(curl -s -o /tmp/wren-zone.json -w '%{http_code}' -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' -H 'Accept: application/json' "$API")"
case "$code" in
  200) ;;
  401) rm -f "$TOKF"; die "Hostinger says the token isn't valid (or expired). Make a new one in hPanel -> API and run this again." ;;
  403|404|422) die "The token works but can't see the DNS for $ZONE (HTTP $code). Make the token from the Hostinger account that owns $ZONE." ;;
  429) die "Hostinger's rate limit (90 requests/min) was hit. Wait a minute and run this again." ;;
  *) die "Hostinger's API answered HTTP $code: $(head -c 300 /tmp/wren-zone.json)" ;;
esac
echo "Token works for $ZONE."

say "DNS: *.$SITES -> this server"
IP="$(getent ahostsv4 "$SITES" | awk 'NR==1{print $1}')"
[ -n "$IP" ] || die "$SITES doesn't resolve yet."
if grep -q "\"name\":\"\*\.$SUB\"" /tmp/wren-zone.json 2>/dev/null || getent ahostsv4 "wren-check-$RANDOM.$SITES" >/dev/null; then
  echo "Already there."
else
  curl -sf -X PUT "$API" -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' -H 'Accept: application/json' \
    -d "{\"overwrite\":false,\"zone\":[{\"name\":\"*.$SUB\",\"type\":\"A\",\"ttl\":300,\"records\":[{\"content\":\"$IP\"}]}]}" >/dev/null \
    || die "Couldn't add the *.$SUB record. Add it in hPanel (A, *.$SUB, $IP) and run this again."
  echo "Added A *.$SUB -> $IP."
fi

say "Certificate hooks (prove the domain through Hostinger DNS)"
cat > /etc/wren/acme-auth.sh <<HOOK
#!/usr/bin/env bash
set -eu
NAME="_acme-challenge.\${CERTBOT_DOMAIN%.$ZONE}"
code=\$(curl -s -o /tmp/wren-acme.out -w '%{http_code}' -X PUT "$API" -H "Authorization: Bearer \$(cat $TOKF)" -H 'Content-Type: application/json' -H 'Accept: application/json' \\
  -d "{\"overwrite\":false,\"zone\":[{\"name\":\"\$NAME\",\"type\":\"TXT\",\"ttl\":60,\"records\":[{\"content\":\"\$CERTBOT_VALIDATION\"}]}]}")
if [ "\$code" != 200 ]; then
  echo "\$(date -Is) Hostinger DNS update failed (HTTP \$code): \$(head -c 300 /tmp/wren-acme.out). If 401, the token expired: re-run enable-hosting.sh with a new one." | tee -a /var/log/wren-acme.log >&2
  exit 1
fi
# wait until public DNS sees it (up to 6 minutes)
for i in \$(seq 1 36); do
  if curl -s "https://dns.google/resolve?name=\$NAME.$ZONE&type=TXT" | grep -q "\$CERTBOT_VALIDATION"; then sleep 15; exit 0; fi
  sleep 10
done
exit 0
HOOK
cat > /etc/wren/acme-cleanup.sh <<HOOK
#!/usr/bin/env bash
NAME="_acme-challenge.\${CERTBOT_DOMAIN%.$ZONE}"
curl -s -X DELETE "$API" -H "Authorization: Bearer \$(cat $TOKF)" -H 'Content-Type: application/json' -H 'Accept: application/json' \\
  -d "{\"filters\":[{\"name\":\"\$NAME\",\"type\":\"TXT\"}]}" >/dev/null || true
HOOK
chmod 700 /etc/wren/acme-auth.sh /etc/wren/acme-cleanup.sh

say "Wildcard certificate for *.$SITES (takes 1-6 minutes)"
certbot certonly --manual --preferred-challenges dns \
  --manual-auth-hook /etc/wren/acme-auth.sh --manual-cleanup-hook /etc/wren/acme-cleanup.sh \
  -d "*.$SITES" --cert-name wren-sites --non-interactive --agree-tos --register-unsafely-without-email \
  --keep-until-expiring --deploy-hook "systemctl reload nginx"
LIVE=/etc/letsencrypt/live/wren-sites
[ -f "$LIVE/fullchain.pem" ] || die "No certificate came back. Send Brain the lines above."

say "nginx: serve *.$SITES through Wren Connect"
if [ -d /etc/nginx/sites-enabled ]; then CONF=/etc/nginx/sites-available/wren-sites.conf; LINK=/etc/nginx/sites-enabled/wren-sites.conf; else CONF=/etc/nginx/conf.d/wren-sites.conf; LINK=""; fi
cat > "$CONF" <<NGINX
# wren-sites: added by Wren's enable-hosting.sh. Every published site at <name>.$SITES.
server {
    listen 80;
    listen [::]:80;
    server_name *.$SITES;
    return 301 https://\$host\$request_uri;
}
server {
    listen 443 ssl;
    listen [::]:443 ssl;
    http2 on;
    server_name *.$SITES;
    ssl_certificate $LIVE/fullchain.pem;
    ssl_certificate_key $LIVE/privkey.pem;
    client_max_body_size 32m;
    location / {
        proxy_pass http://127.0.0.1:$PORT;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_set_header Connection "";
        proxy_buffering off;
        proxy_cache off;
        proxy_read_timeout 1h;
        proxy_send_timeout 1h;
    }
}
NGINX
[ -n "$LINK" ] && ln -sf "$CONF" "$LINK"
# Publishing uploads whole sites through wren.$ZONE: room for up to 32 MB.
for f in /etc/nginx/sites-available/wren-connect-$SITES.conf /etc/nginx/conf.d/wren-connect-$SITES.conf; do [ -f "$f" ] && sed -i 's/client_max_body_size [0-9]*m;/client_max_body_size 32m;/' "$f"; done
if ! nginx -t 2>/tmp/wren-nginx.log; then
  # older nginx: no "http2 on;"
  sed -i -e 's/^    http2 on;$//' -e 's/listen 443 ssl;/listen 443 ssl http2;/' -e 's/listen \[::\]:443 ssl;/listen [::]:443 ssl http2;/' "$CONF"
  nginx -t 2>/tmp/wren-nginx.log || { cat /tmp/wren-nginx.log; rm -f "$CONF" ${LINK:+"$LINK"}; die "nginx didn't accept it, so I took it back out. Nothing was reloaded."; }
fi
systemctl reload nginx

say "Custom domains: a timer that gets each verified domain its certificate + nginx block"
mkdir -p /var/www/wren-acme
DATA="$(grep -E '^DATA_DIR=' "$ENVF" | tail -1 | cut -d= -f2 || true)"; DATA="${DATA:-$APP/data}"; case "$DATA" in /*) ;; *) DATA="$APP/$DATA" ;; esac
cat > /etc/wren/domains-sync.sh <<SYNC
#!/usr/bin/env bash
# Wren custom domains on nginx: Wren Connect lists verified domains in tls-domains.txt; this (as root) gets each one a
# certificate and an nginx block, and takes them away again when the domain is removed. Runs every minute (wren-domains.timer).
set -u
exec 9>/run/wren-domains.lock; flock -n 9 || exit 0
LIST="$DATA/hosting/tls-domains.txt"
PORT=$PORT
if [ -d /etc/nginx/sites-enabled ]; then AV=/etc/nginx/sites-available; EN=/etc/nginx/sites-enabled; else AV=/etc/nginx/conf.d; EN=""; fi
LOG=/var/log/wren-domains.log
log() { echo "\$(date -Is) \$*" >> "\$LOG"; }
proxy() { cat <<P
    location /.well-known/acme-challenge/ { root /var/www/wren-acme; }
    location / {
        proxy_pass http://127.0.0.1:\$PORT;
        proxy_http_version 1.1;
        proxy_set_header Host \\\$host;
        proxy_set_header X-Forwarded-For \\\$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \\\$scheme;
        proxy_set_header Connection "";
        proxy_buffering off;
        proxy_read_timeout 1h;
        client_max_body_size 32m;
    }
P
}
apply() { if nginx -t 2>>"\$LOG"; then systemctl reload nginx; return 0; fi; return 1; }
link() { [ -n "\$EN" ] && ln -sf "\$AV/wren-domain-\$1.conf" "\$EN/wren-domain-\$1.conf"; true; }
unlink_d() { rm -f "\$AV/wren-domain-\$1.conf"; [ -n "\$EN" ] && rm -f "\$EN/wren-domain-\$1.conf"; true; }
want=""
[ -f "\$LIST" ] && want="\$(grep -E '^[a-z0-9.-]+\$' "\$LIST" || true)"
for d in \$want; do
  conf="\$AV/wren-domain-\$d.conf"
  live="/etc/letsencrypt/live/wren-d-\$d/fullchain.pem"
  if [ -f "\$live" ] && grep -q "listen 443" "\$conf" 2>/dev/null; then continue; fi
  # never take over a domain another nginx site already serves (osian.tech and friends)
  if grep -rlsE "server_name[^;]*[[:space:]]\$d[[:space:];]" /etc/nginx | grep -v "wren-domain-\$d.conf" | grep -q .; then continue; fi
  if [ ! -f "\$conf" ]; then
    { echo "# wren-domain: added by Wren's domains timer for a custom domain"; echo "server {"; echo "    listen 80;"; echo "    listen [::]:80;"; echo "    server_name \$d;"; proxy; echo "}"; } > "\$conf"; link "\$d"
    apply || { unlink_d "\$d"; log "\$d: nginx refused the http block"; continue; }
  fi
  if [ ! -f "\$live" ]; then
    f="/etc/wren/domains-failed-\$d"
    if [ -f "\$f" ] && [ \$(( \$(date +%s) - \$(stat -c %Y "\$f") )) -lt 3600 ]; then continue; fi
    if certbot certonly --webroot -w /var/www/wren-acme -d "\$d" --cert-name "wren-d-\$d" --non-interactive --agree-tos --register-unsafely-without-email --keep-until-expiring --deploy-hook "systemctl reload nginx" >>"\$LOG" 2>&1; then rm -f "\$f"; log "\$d: certificate issued"; else touch "\$f"; log "\$d: certificate failed (DNS not pointing here yet?), retrying in an hour"; continue; fi
  fi
  { echo "# wren-domain: added by Wren's domains timer for a custom domain"
    echo "server {"; echo "    listen 80;"; echo "    listen [::]:80;"; echo "    server_name \$d;"; echo "    location /.well-known/acme-challenge/ { root /var/www/wren-acme; }"; echo "    location / { return 301 https://\\\$host\\\$request_uri; }"; echo "}"
    echo "server {"; echo "    listen 443 ssl;"; echo "    listen [::]:443 ssl;"; echo "    server_name \$d;"; echo "    ssl_certificate \$live;"; echo "    ssl_certificate_key /etc/letsencrypt/live/wren-d-\$d/privkey.pem;"; proxy; echo "}"; } > "\$conf.new"
  mv "\$conf" "\$conf.prev"; mv "\$conf.new" "\$conf"; link "\$d"
  if apply; then rm -f "\$conf.prev"; log "\$d: live on https"; else mv "\$conf.prev" "\$conf"; apply || true; log "\$d: nginx refused the https block, kept http"; fi
done
# domains that were removed in Wren: take their block + certificate away
for conf in "\$AV"/wren-domain-*.conf; do
  [ -f "\$conf" ] || continue
  d="\${conf##*/wren-domain-}"; d="\${d%.conf}"
  if ! printf '%s\n' \$want | grep -qx "\$d"; then unlink_d "\$d"; apply || true; certbot delete --cert-name "wren-d-\$d" --non-interactive >>"\$LOG" 2>&1 || true; rm -f "/etc/wren/domains-failed-\$d"; log "\$d: removed"; fi
done
SYNC
chmod 700 /etc/wren/domains-sync.sh
cat > /etc/systemd/system/wren-domains.service <<UNIT
[Unit]
Description=Wren custom domains: certificates + nginx blocks for verified domains
After=network-online.target nginx.service
[Service]
Type=oneshot
ExecStart=/etc/wren/domains-sync.sh
UNIT
cat > /etc/systemd/system/wren-domains.timer <<UNIT
[Unit]
Description=Check Wren's custom domains every minute
[Timer]
OnBootSec=1min
OnUnitActiveSec=1min
[Install]
WantedBy=timers.target
UNIT
systemctl daemon-reload
systemctl enable --now wren-domains.timer
echo "On. Add a domain in the studio (Publish -> Your domain); about a minute after it says Verified it's live on https."
echo "What it did: /var/log/wren-domains.log"

say "Wren Connect: hosting on"
setenv() { if grep -qE "^$1=" "$ENVF"; then sed -i "s#^$1=.*#$1=$2#" "$ENVF"; else printf '%s=%s\n' "$1" "$2" >> "$ENVF"; fi; }
setenv WREN_SITES_DOMAIN "$SITES"
[ -n "$ADMIN" ] && setenv WREN_ADMIN_EMAILS "$ADMIN"
mkdir -p /etc/systemd/system/wren-connect.service.d
printf '[Service]\nMemoryMax=768M\n' > /etc/systemd/system/wren-connect.service.d/memory.conf
systemctl daemon-reload
systemctl restart wren-connect
sleep 3

say "Check"
c="$(curl -s -o /dev/null -w '%{http_code}' "https://wren-check.$SITES/" || true)"
if [ "$c" = 000 ]; then echo "HTTPS to wren-check.$SITES didn't answer yet (DNS may still be spreading). Try it in a few minutes."
else echo "https://<name>.$SITES answers over HTTPS (HTTP $c for a site that doesn't exist yet). Publish from the studio now."; fi
echo "Renewal is automatic (certbot's timer). Test it any time: sudo certbot renew --dry-run --cert-name wren-sites"
echo "Renewal problems are written to /var/log/wren-acme.log."
