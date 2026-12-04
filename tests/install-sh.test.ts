import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync, chmodSync } from "node:fs";
import { join } from "node:path";

/**
 * The KVM installer next to an existing website (osian.tech). Every system command is a logging shim and every
 * system path lives in a scratch root, so each web-server setup can be checked: nginx, Apache, Caddy, a panel,
 * something unknown, nothing at all. The rule in all of them: other sites are never touched.
 */

const DEPLOY = new URL("../apps/connect/deploy/", import.meta.url).pathname;
const BASE = "/tmp/wren-install-tests";
const DOMAIN = "wren.osian.tech";
const IP = "203.0.113.7";
const OSIAN_NGINX = "server {\n    listen 80;\n    server_name osian.tech www.osian.tech;\n    root /var/www/osian;\n}\n";
const OSIAN_CADDY = "osian.tech {\n\troot * /var/www/osian\n\tfile_server\n}\n";
const OSIAN_APACHE = "<VirtualHost *:80>\n    ServerName osian.tech\n    DocumentRoot /var/www/osian\n</VirtualHost>\n";
const L = (proc: string, port: number, addr = "0.0.0.0") => `LISTEN 0      511      ${addr}:${port}      0.0.0.0:*    users:(("${proc}",pid=1${port},fd=6))`;

const SHIMS: Record<string, string> = {
  ss: `cat "$WREN_SS_FILE" 2>/dev/null || true`,
  systemctl: `echo "systemctl $*" >> "$WREN_LOG"`,
  nginx: `echo "nginx $*" >> "$WREN_LOG"; [ "$1" = "-t" ] && exit "\${WREN_NGINX_T:-0}"; exit 0`,
  certbot: `echo "certbot $*" >> "$WREN_LOG"; exit "\${WREN_CERTBOT:-0}"`,
  "apt-get": `echo "apt-get $*" >> "$WREN_LOG"`,
  useradd: `echo "useradd $*" >> "$WREN_LOG"; touch "$WREN_ROOT/.user-wren"`,
  id: `[ "$1" = "-u" ] && { echo 0; exit 0; }; [ -f "$WREN_ROOT/.user-wren" ]`,
  chown: `exit 0`,
  curl: `case "$*" in *api.ipify.org*) echo "$WREN_SERVER_IP";; *"/health"*) echo '{"ok":true}';; *api.github.com/repos/*) echo "curl github $*" >> "$WREN_LOG"; [ "\${WREN_GH_OK:-1}" = 1 ];; *SHASUMS256.txt*) echo "curl shasums" >> "$WREN_LOG"; cat "$WREN_SHAS";; *node-v22*) echo "curl node" >> "$WREN_LOG"; out=""; prev=""; for a in "$@"; do [ "$prev" = "-o" ] && out="$a"; prev="$a"; done; cp "$WREN_TARBALL" "$out";; esac`,
  uname: `echo x86_64`,
  gh: `echo "gh $* cfg=\${GH_CONFIG_DIR:-none}" >> "$WREN_LOG"; [ "$1 $2" = "auth token" ] && echo "gho_testtoken123"; exit 0`,
  getent: `[ -n "\${WREN_DNS_IP:-}" ] && echo "$WREN_DNS_IP     STREAM $2" || exit 2`,
  a2enmod: `echo "a2enmod $*" >> "$WREN_LOG"`,
  a2ensite: `echo "a2ensite $*" >> "$WREN_LOG"; ln -sf "../sites-available/$1" "$WREN_ROOT/etc/apache2/sites-enabled/$1"`,
  a2dissite: `echo "a2dissite $*" >> "$WREN_LOG"; rm -f "$WREN_ROOT/etc/apache2/sites-enabled/$1"`,
  apachectl: `echo "apachectl $*" >> "$WREN_LOG"; exit "\${WREN_APACHE_T:-0}"`,
  caddy: `echo "caddy $*" >> "$WREN_LOG"; [ "$1" = "validate" ] && exit "\${WREN_CADDY_V:-0}"; exit 0`,
};

interface Scenario { name: string; listeners?: string[]; files?: Record<string, string>; links?: Record<string, string>; extraShims?: string[]; env?: Record<string, string>; dns?: string | null }
function setup(s: Scenario) {
  const dir = join(BASE, s.name);
  rmSync(dir, { recursive: true, force: true });
  const root = join(dir, "root"), bin = join(dir, "bin"), kit = join(dir, "kit");
  mkdirSync(root, { recursive: true }); mkdirSync(bin, { recursive: true }); mkdirSync(join(kit, "studio"), { recursive: true });
  for (const f of ["install.sh", ".env.example", "wren-connect.service"]) cpSync(join(DEPLOY, f), join(kit, f));
  writeFileSync(join(kit, "wren-connect.mjs"), "// wren connect (test)\n");
  writeFileSync(join(kit, "studio", "index.html"), "<!doctype html><title>Wren</title>");
  for (const [name, body] of Object.entries(SHIMS)) { writeFileSync(join(bin, name), `#!/usr/bin/env bash\n${body}\n`); chmodSync(join(bin, name), 0o755); }
  for (const name of s.extraShims ?? []) { writeFileSync(join(bin, name), `#!/usr/bin/env bash\necho "${name} $*" >> "$WREN_LOG"\n`); chmodSync(join(bin, name), 0o755); }
  for (const [p, body] of Object.entries(s.files ?? {})) { mkdirSync(join(root, p, ".."), { recursive: true }); writeFileSync(join(root, p), body); }
  for (const [p, target] of Object.entries(s.links ?? {})) { mkdirSync(join(root, p, ".."), { recursive: true }); symlinkSync(target, join(root, p)); }
  writeFileSync(join(dir, "ss.txt"), (s.listeners ?? []).join("\n") + (s.listeners?.length ? "\n" : ""));
  const env = {
    PATH: `${bin}:/usr/bin:/bin`, HOME: dir, WREN_ROOT: root, WREN_LOG: join(dir, "log.txt"), WREN_SS_FILE: join(dir, "ss.txt"), WREN_NODE: process.execPath, WREN_SLEEP: "0",
    WREN_SERVER_IP: IP, ...(s.dns === null ? {} : { WREN_DNS_IP: s.dns ?? IP }), ...(s.env ?? {}),
  };
  const run = (...args: string[]) => {
    const r = spawnSync("bash", [join(kit, "install.sh"), ...args], { env, encoding: "utf8" });
    return { code: r.status, out: `${r.stdout}${r.stderr}`, log: existsSync(env.WREN_LOG) ? readFileSync(env.WREN_LOG, "utf8") : "" };
  };
  const read = (p: string) => readFileSync(join(root, p), "utf8");
  const has = (p: string) => existsSync(join(root, p)) || (() => { try { return lstatSync(join(root, p)).isSymbolicLink(); } catch { return false; } })();
  const tree = (): string[] => { const out: string[] = []; const walk = (d: string) => { for (const e of readdirSync(d, { withFileTypes: true })) { const f = join(d, e.name); if (e.isDirectory()) walk(f); else out.push(f.slice(root.length)); } }; walk(root); return out.sort(); };
  return { run, read, has, tree, root };
}
const nginxSite = { files: { "etc/nginx/sites-available/osian.tech": OSIAN_NGINX }, links: { "etc/nginx/sites-enabled/osian.tech": "../sites-available/osian.tech" }, listeners: [L("nginx", 80), L("nginx", 443)] };
const NCONF = `etc/nginx/sites-available/wren-connect-${DOMAIN}.conf`;
const NLINK = `etc/nginx/sites-enabled/wren-connect-${DOMAIN}.conf`;

test("nginx already serving osian.tech: adds only the subdomain, gets a certificate, updates + uninstalls cleanly", () => {
  const t = setup({ name: "nginx", ...nginxSite });
  const r = t.run(DOMAIN);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /Web server: nginx\. Your sites on it stay as they are/);
  const conf = t.read(NCONF);
  assert.match(conf, new RegExp(`server_name ${DOMAIN.replace(/\./g, "\\.")};`));
  assert.match(conf, /proxy_pass http:\/\/127\.0\.0\.1:8787;/);
  assert.match(conf, /proxy_buffering off;/);
  assert.match(conf, /proxy_set_header Host \$host;/, "nginx variables stay literal");
  assert.ok(t.has(NLINK), "enabled");
  assert.equal(t.read("etc/nginx/sites-available/osian.tech"), OSIAN_NGINX, "osian.tech untouched");
  assert.ok(r.log.includes("nginx -t") && r.log.includes("systemctl reload nginx"));
  assert.ok(!r.log.includes("systemctl restart nginx"), "never restarts the web server");
  assert.match(r.log, new RegExp(`certbot --nginx -d ${DOMAIN.replace(/\./g, "\\.")} --non-interactive --agree-tos --redirect --keep-until-expiring --register-unsafely-without-email`));
  const env = t.read("opt/wren-connect/.env");
  assert.match(env, /^PUBLIC_URL=https:\/\/wren\.osian\.tech$/m);
  assert.match(env, /^PORT=8787$/m);
  assert.match(env, /^HOST=127\.0\.0\.1$/m);
  assert.match(env, /https:\/\/wren\.osian\.tech\/oauth\/callback/);
  assert.match(env, /^AUTO_UPDATE=1$/m);
  assert.match(env, /^UPDATE_URL=https:\/\/api\.github\.com\/repos\/jinnysudo\/nocode-studio\/contents\/connect\/latest\.json\?ref=main$/m);
  assert.ok(!/^GITHUB_TOKEN=/m.test(env), "no token without a sign-in");
  assert.match(r.out, /Not signed in to GitHub, so no auto-updates yet\. In a terminal run: bash install\.sh wren\.osian\.tech --github/);
  assert.equal((env.match(/^AUTO_UPDATE=/gm) ?? []).length, 1, "not duplicated");
  const key = /^RELAY_KEY=([A-Za-z0-9_-]{32})$/m.exec(env)?.[1];
  assert.ok(key, "a relay key");
  assert.ok(r.out.includes(`Relay key (Wren -> Agents -> Connect server): ${key}`));
  assert.match(t.read("etc/systemd/system/wren-connect.service"), new RegExp(`ExecStart=${process.execPath.replace(/[.]/g, "\\.")} /opt/wren-connect/wren-connect.mjs`));
  assert.ok(t.has("opt/wren-connect/studio/index.html") && t.has("opt/wren-connect/wren-connect.mjs"));
  assert.ok(r.log.includes("systemctl restart wren-connect"));
  // An older .env without auto-update gets it added, nothing else changes
  writeFileSync(join(t.root, "opt/wren-connect/.env"), env.replace(/^(AUTO_UPDATE|UPDATE_URL|UPDATE_EVERY_MIN)=.*\n/gm, ""));
  // Update: same config, same key, nothing duplicated
  const again = t.run(DOMAIN);
  assert.equal(again.code, 0, again.out);
  const env2 = t.read("opt/wren-connect/.env");
  assert.ok(env2.includes(`RELAY_KEY=${key}`) && /^PORT=8787$/m.test(env2), "keeps .env");
  assert.equal((env2.match(/^AUTO_UPDATE=1$/gm) ?? []).length, 1, "adds auto-update once");
  assert.equal((env2.match(/^UPDATE_URL=/gm) ?? []).length, 1);
  assert.match(again.out, /Kept your existing/);
  assert.equal(t.tree().filter((f) => f.includes("wren-connect-")).length, 2, "one site file + its link");
  // Uninstall
  const un = t.run(DOMAIN, "--uninstall");
  assert.equal(un.code, 0, un.out);
  assert.ok(!t.has(NCONF) && !t.has(NLINK) && !t.has("etc/systemd/system/wren-connect.service"));
  assert.equal(t.read("etc/nginx/sites-available/osian.tech"), OSIAN_NGINX);
  assert.ok(t.has("etc/nginx/sites-enabled/osian.tech"));
  assert.ok(un.log.includes("systemctl disable --now wren-connect"));
});

test("nginx refuses the new file: it's taken back out and nothing reloads", () => {
  const t = setup({ name: "nginx-bad", ...nginxSite, env: { WREN_NGINX_T: "1" } });
  const r = t.run(DOMAIN);
  assert.equal(r.code, 1);
  assert.match(r.out, /took it back out/);
  assert.ok(!t.has(NCONF) && !t.has(NLINK));
  assert.ok(!r.log.includes("reload nginx"));
  assert.equal(t.read("etc/nginx/sites-available/osian.tech"), OSIAN_NGINX);
});

test("--check changes nothing", () => {
  const t = setup({ name: "check", ...nginxSite });
  const before = t.tree();
  const r = t.run(DOMAIN, "--check");
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /would write: .*wren-connect-wren\.osian\.tech\.conf/);
  assert.match(r.out, /Nothing was changed/);
  assert.deepEqual(t.tree(), before);
  assert.equal(r.log, "", "no system command ran");
});

test("Apache serving osian.tech: its own site with streaming proxy, config test, certificate", () => {
  const t = setup({ name: "apache", listeners: [L("apache2", 80), L("apache2", 443)], files: { "etc/apache2/sites-available/osian.tech.conf": OSIAN_APACHE, "etc/apache2/sites-enabled/.keep": "" } });
  const r = t.run(DOMAIN, "--email=dhyanam@osian.tech");
  assert.equal(r.code, 0, r.out);
  const conf = t.read(`etc/apache2/sites-available/wren-connect-${DOMAIN}.conf`);
  assert.match(conf, /ServerName wren\.osian\.tech/);
  assert.match(conf, /ProxyPass \/ http:\/\/127\.0\.0\.1:8787\/ flushpackets=on/);
  assert.ok(r.log.includes("a2enmod proxy proxy_http headers") && r.log.includes(`a2ensite wren-connect-${DOMAIN}.conf`) && r.log.includes("apachectl configtest") && r.log.includes("systemctl reload apache2"));
  assert.match(r.log, /certbot --apache -d wren\.osian\.tech .* --email dhyanam@osian\.tech/);
  assert.equal(t.read("etc/apache2/sites-available/osian.tech.conf"), OSIAN_APACHE);
  const un = t.run(DOMAIN, "--uninstall");
  assert.equal(un.code, 0, un.out);
  assert.ok(!t.has(`etc/apache2/sites-available/wren-connect-${DOMAIN}.conf`));
  assert.ok(un.log.includes(`a2dissite wren-connect-${DOMAIN}.conf`));
});

test("Caddy serving osian.tech: one marked block appended, backed up, validated; uninstall restores", () => {
  const t = setup({ name: "caddy", listeners: [L("caddy", 80), L("caddy", 443)], files: { "etc/caddy/Caddyfile": OSIAN_CADDY } });
  const r = t.run(DOMAIN);
  assert.equal(r.code, 0, r.out);
  const cf = t.read("etc/caddy/Caddyfile");
  assert.ok(cf.startsWith(OSIAN_CADDY), "osian.tech block first, untouched");
  assert.match(cf, /# wren-connect wren\.osian\.tech\nwren\.osian\.tech \{\n\tencode gzip\n\treverse_proxy 127\.0\.0\.1:8787 \{\n\t\tflush_interval -1\n\t\}\n\}\n# \/wren-connect wren\.osian\.tech/);
  assert.ok(t.tree().some((f) => f.includes("Caddyfile.bak-wren-")), "backup first");
  assert.ok(r.log.includes("caddy validate") && r.log.includes("systemctl reload caddy"));
  assert.ok(!r.log.includes("certbot"), "Caddy does its own certificates");
  t.run(DOMAIN);
  assert.equal(t.read("etc/caddy/Caddyfile").split("# wren-connect wren.osian.tech").length, 2, "not added twice");
  const un = t.run(DOMAIN, "--uninstall");
  assert.equal(un.code, 0, un.out);
  const after = t.read("etc/caddy/Caddyfile");
  assert.ok(after.startsWith(OSIAN_CADDY) && !after.includes("wren"), after);
});

test("Caddy refuses the change: the Caddyfile is put back", () => {
  const t = setup({ name: "caddy-bad", listeners: [L("caddy", 443)], files: { "etc/caddy/Caddyfile": OSIAN_CADDY }, env: { WREN_CADDY_V: "1" } });
  const r = t.run(DOMAIN);
  assert.equal(r.code, 1);
  assert.equal(t.read("etc/caddy/Caddyfile"), OSIAN_CADDY);
  assert.ok(!r.log.includes("reload caddy"));
});

test("a panel (CloudPanel) owns nginx: no edits, exact reverse-proxy steps instead", () => {
  const t = setup({ name: "cloudpanel", ...nginxSite, extraShims: ["clpctl"] });
  const r = t.run(DOMAIN);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /managed by CloudPanel/);
  assert.match(r.out, /Create a Reverse Proxy -> Domain Name wren\.osian\.tech, Reverse Proxy Url http:\/\/127\.0\.0\.1:8787/);
  assert.ok(!t.has(NCONF));
  assert.ok(!r.log.includes("nginx") && !r.log.includes("certbot"));
  assert.ok(t.has("opt/wren-connect/.env"), "the service itself is installed");
});

test("something unknown on 80/443 (LiteSpeed): left alone, steps printed", () => {
  const t = setup({ name: "litespeed", listeners: [L("litespeed", 80), L("litespeed", 443)] });
  const r = t.run(DOMAIN);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /Something else answers on ports 80\/443 \(litespeed \)/);
  assert.match(r.out, /Proxy to: http:\/\/127\.0\.0\.1:8787/);
  assert.ok(!r.log.includes("caddy") && !r.log.includes("apt-get install -y debian-keyring"));
});

test("port 8787 is taken: picks the next free one everywhere", () => {
  const t = setup({ name: "port", ...nginxSite, listeners: [...nginxSite.listeners, L("python3", 8787, "127.0.0.1")] });
  const r = t.run(DOMAIN);
  assert.equal(r.code, 0, r.out);
  assert.match(t.read("opt/wren-connect/.env"), /^PORT=8788$/m);
  assert.match(t.read(NCONF), /proxy_pass http:\/\/127\.0\.0\.1:8788;/);
});

test("DNS not set up yet: says how, installs, skips the certificate", () => {
  const t = setup({ name: "nodns", ...nginxSite, dns: null });
  const r = t.run(DOMAIN);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /doesn't resolve yet\. Add an A record: wren -> 203\.0\.113\.7/);
  assert.ok(t.has(NCONF));
  assert.ok(!r.log.includes("certbot"));
});

test("the subdomain already belongs to another nginx site: not touched", () => {
  const t = setup({ name: "taken", ...nginxSite, files: { ...nginxSite.files, "etc/nginx/sites-available/old-wren": "server { server_name wren.osian.tech; }\n" } });
  const r = t.run(DOMAIN);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /already has another site for wren\.osian\.tech/);
  assert.ok(!t.has(NCONF));
});

test("fresh server: Caddy's welcome page makes way for Wren", () => {
  const t = setup({ name: "fresh", files: { "etc/caddy/Caddyfile": ":80 {\n\troot * /usr/share/caddy\n\tfile_server\n}\n" } });
  const r = t.run(DOMAIN);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /No web server yet/);
  const cf = t.read("etc/caddy/Caddyfile");
  assert.ok(!cf.includes(":80 {") && cf.includes("wren.osian.tech {"), cf);
});

test("bad input", () => {
  const t = setup({ name: "bad" });
  assert.equal(t.run("not a domain").code, 1);
  assert.equal(t.run().code, 1);
  assert.equal(t.run(DOMAIN, "--nope").code, 1);
});

/** A fake Node 22 tarball + checksum list, and a system Node 18 (like Ubuntu's apt nodejs). */
function nodeFixtures(dir: string, goodSum = true) {
  const pkg = join(dir, "pkg", "node-v22.99.0-linux-x64", "bin");
  mkdirSync(pkg, { recursive: true });
  writeFileSync(join(pkg, "node"), `#!/usr/bin/env bash\n[ "$1" = "-p" ] && { echo 22; exit 0; }\n[ "$1" = "-v" ] && { echo v22.99.0; exit 0; }\n`); chmodSync(join(pkg, "node"), 0o755);
  const tarball = join(dir, "node-v22.99.0-linux-x64.tar.xz");
  spawnSync("tar", ["-cJf", tarball, "-C", join(dir, "pkg"), "node-v22.99.0-linux-x64"]);
  const sum = spawnSync("sha256sum", [tarball], { encoding: "utf8" }).stdout.split(" ")[0];
  writeFileSync(join(dir, "SHASUMS256.txt"), `${"0".repeat(64)}  node-v22.99.0-linux-arm64.tar.xz\n${goodSum ? sum : "f".repeat(64)}  node-v22.99.0-linux-x64.tar.xz\n${"1".repeat(64)}  node-v22.99.0-linux-x64.tar.gz\n`);
  const sys = join(dir, "node18");
  writeFileSync(sys, `#!/usr/bin/env bash\n[ "$1" = "-p" ] && { echo 18; exit 0; }\necho v18.19.1\n`); chmodSync(sys, 0o755);
  return { WREN_NODE: "", WREN_NODE_PATHS: sys, WREN_TARBALL: tarball, WREN_SHAS: join(dir, "SHASUMS256.txt") };
}

test("system Node 18 (Ubuntu's): Wren gets a private, checksum-verified Node 22 and the system one is never touched", () => {
  const dir = join(BASE, "node18-fx"); rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
  const t = setup({ name: "node18", ...nginxSite, env: nodeFixtures(dir) });
  const plan = t.run(DOMAIN, "--check");
  assert.match(plan.out, /System Node is v18\.19\.1\. It stays exactly as it is\./);
  assert.match(plan.out, /would download a private Node\.js 22 for Wren into .*\/opt\/wren-connect\/runtime/);
  assert.ok(!plan.out.includes("NodeSource") && !plan.out.includes("apt-get install -y ca-certificates"));
  const r = t.run(DOMAIN);
  assert.equal(r.code, 0, r.out);
  assert.ok(t.has("opt/wren-connect/runtime/bin/node"), "private runtime unpacked");
  assert.match(r.out, /Wren uses \/opt\/wren-connect\/runtime\/bin\/node v22\.99\.0/);
  assert.match(t.read("etc/systemd/system/wren-connect.service"), /^ExecStart=\/opt\/wren-connect\/runtime\/bin\/node \/opt\/wren-connect\/wren-connect\.mjs$/m);
  assert.ok(!r.log.includes("apt-get install -y nodejs") && !r.log.includes("apt-get update"), "no system package changes for Node");
  // Update run: reuses the private runtime, no new download
  const again = t.run(DOMAIN);
  assert.equal(again.code, 0, again.out);
  assert.equal((again.log.match(/curl node/g) ?? []).length, 1, "downloaded once");
});

test("a Node download that fails its checksum stops the install before anything runs", () => {
  const dir = join(BASE, "badsum-fx"); rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
  const t = setup({ name: "badsum", ...nginxSite, env: nodeFixtures(dir, false) });
  const r = t.run(DOMAIN);
  assert.equal(r.code, 1);
  assert.match(r.out, /didn't match its checksum/);
  assert.ok(!t.has("opt/wren-connect/runtime/bin/node") && !t.has("etc/systemd/system/wren-connect.service") && !t.has(NCONF));
});

test("GitHub sign-in: device code flow, token checked against the private repo, kept only in .env", () => {
  const t = setup({ name: "github", ...nginxSite, env: { WREN_FORCE_TTY: "1" } });
  const r = t.run(DOMAIN, "--github");
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /open https:\/\/github\.com\/login\/device/);
  assert.match(r.log, /gh auth login --hostname github\.com --git-protocol https --web --scopes repo --insecure-storage cfg=\/tmp\//, "a throwaway gh config");
  assert.match(r.log, /curl github .*api\.github\.com\/repos\/jinnysudo\/nocode-studio/, "checks the token can read the repo");
  assert.match(t.read("opt/wren-connect/.env"), /^GITHUB_TOKEN=gho_testtoken123$/m);
  assert.match(r.out, /Auto-update: on\. New Wren builds from jinnysudo\/nocode-studio install themselves/);
  // Re-run: already signed in, no new login
  const again = t.run(DOMAIN);
  assert.equal(again.code, 0, again.out);
  assert.match(again.out, /Signed in\. Updates come from jinnysudo\/nocode-studio\./);
  assert.equal((again.log.match(/gh auth login/g) ?? []).length, 1, "no second login");
  assert.equal((t.read("opt/wren-connect/.env").match(/^GITHUB_TOKEN=/gm) ?? []).length, 1);
});

test("GitHub sign-in with an account that can't read the repo: nothing saved, clear retry hint", () => {
  const t = setup({ name: "github-noaccess", ...nginxSite, env: { WREN_FORCE_TTY: "1", WREN_GH_OK: "0" } });
  const r = t.run(DOMAIN, "--github");
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /can't read jinnysudo\/nocode-studio\. Try again: bash install\.sh wren\.osian\.tech --github/);
  assert.ok(!/^GITHUB_TOKEN=/m.test(t.read("opt/wren-connect/.env")));
});

test("an old public-feed .env moves to the private repo feed", () => {
  const t = setup({ name: "migrate", ...nginxSite });
  t.run(DOMAIN);
  const f = "opt/wren-connect/.env";
  writeFileSync(join(t.root, f), t.read(f).replace(/^UPDATE_URL=.*$/m, "UPDATE_URL=https://raw.githubusercontent.com/jinnysudo/wren-updates/main/connect/latest.json"));
  t.run(DOMAIN);
  assert.match(t.read(f), /^UPDATE_URL=https:\/\/api\.github\.com\/repos\/jinnysudo\/nocode-studio\/contents\/connect\/latest\.json\?ref=main$/m);
  assert.equal((t.read(f).match(/^UPDATE_URL=/gm) ?? []).length, 1);
});
