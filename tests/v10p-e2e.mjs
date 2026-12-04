// v1.0p plugin marketplace end to end, against a real Wren Connect: publish from the studio (signed in to Wren),
// list + install from Community (SHA-256 checked), updates that ask for new permissions, tampered downloads refused,
// search, yank, reserved wren. ids.
import { createRequire } from "node:module";
import http from "node:http";
import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { readFileSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const html = readFileSync(process.argv[2]);
const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
const STUDIO = 4251, CONNECT = 7941, MOCK = 7942;
const BASE = `http://127.0.0.1:${CONNECT}`, M = `http://127.0.0.1:${MOCK}`;

const readBody = (req) => new Promise((r) => { let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => r(b)); });
const mock = http.createServer(async (req, res) => {
  const u = new URL(req.url ?? "/", M);
  const out = (s, j) => { res.writeHead(s, { "Content-Type": "application/json" }); res.end(JSON.stringify(j)); };
  if (u.pathname === "/google/authorize") { const b = new URL(u.searchParams.get("redirect_uri")); b.searchParams.set("code", "g-code"); b.searchParams.set("state", u.searchParams.get("state")); res.writeHead(302, { Location: b.toString() }); return res.end(); }
  if (u.pathname === "/google/token") { await readBody(req); return out(200, { access_token: "ya29.T", refresh_token: "1//R", expires_in: 3600 }); }
  if (u.pathname === "/google/userinfo") return out(200, { sub: "g-123", email: "dhyanam@osian.tech", email_verified: true, name: "Dhyanam Shah" });
  out(404, {});
}).listen(MOCK, "127.0.0.1");
const server = http.createServer((q, r) => { r.writeHead(200, { "content-type": "text/html" }); r.end(html); }).listen(STUDIO);
rmSync("/tmp/wren-v10p-e2e", { recursive: true, force: true });
const connect = spawn(process.execPath, [new URL("../apps/connect/dist/wren-connect.mjs", import.meta.url).pathname], {
  cwd: "/tmp", stdio: ["ignore", "ignore", "pipe"],
  env: { PATH: process.env.PATH, PORT: String(CONNECT), HOST: "127.0.0.1", PUBLIC_URL: BASE, WREN_ENV_FILE: "/nonexistent/.env", AUTO_UPDATE: "0", DATA_DIR: "/tmp/wren-v10p-e2e",
    WREN_OAUTH_GOOGLE_CLIENT_ID: "g-id", WREN_OAUTH_GOOGLE_CLIENT_SECRET: "g-secret", WREN_OAUTH_GOOGLE_AUTHORIZE_URL: `${M}/google/authorize`, WREN_OAUTH_GOOGLE_TOKEN_URL: `${M}/google/token`, WREN_ACCOUNT_USERINFO_URL: `${M}/google/userinfo` },
});
let connectErr = ""; connect.stderr.on("data", (d) => (connectErr += d));
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${BASE}/health`)).ok) break; } catch { /* booting */ } await new Promise((r) => setTimeout(r, 50)); }

// Sign in to Wren the way the studio does (PKCE through Connect), then finish the welcome survey.
const verifier = randomBytes(32).toString("base64url");
const challenge = createHash("sha256").update(verifier).digest("base64url");
const state = randomBytes(18).toString("base64url");
const go = await fetch(`${BASE}/oauth/start?origin=http%3A%2F%2Flocalhost%3A5173&provider=google&state=${state}&challenge=${challenge}&purpose=account`, { redirect: "manual" });
const auth = await fetch(go.headers.get("location"), { redirect: "manual" });
const code = new URL(auth.headers.get("location")).searchParams.get("code");
const signed = await (await fetch(`${BASE}/account/session`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ provider: "google", state, code, verifier }) })).json();
const H = { Authorization: `Bearer ${signed.session}`, "Content-Type": "application/json" };
const prof = await (await fetch(`${BASE}/account/profile`, { method: "PUT", headers: H, body: JSON.stringify({ name: "Dhyanam Shah", username: "dhyanam", role: "creator", goals: ["website"], experience: "pro", country: "IN", bio: "", photo: "" }) })).json();

const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome" });
const results = []; const check = (n, ok, d = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${n}${d ? " :: " + d : ""}`); };
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addInitScript(([base, s, user]) => {
  try { // runs in plugin sandboxes too, which have no storage
    localStorage.setItem("nb.connectServer", JSON.stringify({ url: base, relayKey: "" }));
    localStorage.setItem("nb.account", JSON.stringify({ session: s, user, base }));
  } catch { /* sandboxed frame */ }
}, [BASE, signed.session, prof.user]);
const page = await ctx.newPage(); page.setDefaultTimeout(10000);
const errors = []; page.on("pageerror", (e) => errors.push(e.message));
await ctx.route(/picsum|wren\.osian\.tech\/starter|fonts\.googleapis|fonts\.gstatic/, (r) => r.fulfill({ status: 200, contentType: "text/css", body: "/* stub */" }));
const step = async (name, fn) => { try { await fn(); } catch (e) { check(`${name} (step crashed)`, false, String(e.message).split("\n").slice(0, 3).join(" / ")); } };
const wait = (ms = 300) => page.waitForTimeout(ms);
const until = async (fn, ms = 10000) => { for (let t = 0; t < ms; t += 150) { try { if (await fn()) return true; } catch { /* not yet */ } await wait(150); } return false; };
const S = (fn, arg) => page.evaluate(fn, arg);
const panel = (id) => page.frameLocator(`[data-plugin-panel^='${id}:'] iframe`);
const api = async (path, init = {}) => { const r = await fetch(`${BASE}/plugins${path}`, { ...init, headers: { ...(init.body ? { "Content-Type": "application/json" } : {}), ...(init.auth ? { Authorization: `Bearer ${signed.session}` } : {}) } }); return { status: r.status, headers: r.headers, body: await r.text() }; };
const marketText = () => page.textContent("[data-market]").then((t) => t ?? "");

await page.goto(`http://localhost:${STUDIO}/`); await wait(600);
await page.click(".tpl--blank"); await wait(1200);

await step("empty marketplace", async () => {
  // A busy top bar folds the workspaces into one menu: use whichever is showing.
  if (await page.locator("select[aria-label='Workspace']").isVisible().catch(() => false)) await page.selectOption("select[aria-label='Workspace']", "plugins");
  else await page.click(".seg__opt[title='Plugins']");
  await wait(300);
  await page.click("[data-plugins-pane=gallery]");
  check("community section loads from Connect", await until(async () => (await page.locator("[data-market-empty]").count()) === 1), await marketText());
});

await step("make + publish", async () => {
  await page.click("[data-plugins-pane=make]"); await wait(300);
  await page.click(".plugin-make button:has-text('Run')"); await wait(800);
  await page.click("[data-plugin-row='me.hello-wren']"); await wait(800);
  check("signed in: publish button shows", await until(async () => (await page.locator("button:has-text('Publish to the marketplace')").count()) === 1));
  await page.fill("input[aria-label='Release notes']", "First version");
  await page.click("button:has-text('Publish to the marketplace')");
  check("published as @dhyanam", await until(async () => ((await page.textContent("[data-market-msg]")) ?? "").includes("Published Hello Wren 0.1.0 as @dhyanam")), await page.textContent("[data-market-msg]").catch(() => ""));
  check("owner sees its versions", await until(async () => ((await page.textContent(".plugin")) ?? "").includes("0.1.0 · latest")));
  await page.screenshot({ path: join(shots, "v10p-publish.png") });
  const l = JSON.parse((await api("?q=hello")).body);
  check("listed on the server", l.total === 1 && l.plugins[0].author === "dhyanam" && l.plugins[0].version === "0.1.0", JSON.stringify(l).slice(0, 200));
  const bad = await api("", { method: "POST", body: JSON.stringify({ manifest: { wren: 1 } }) });
  check("publishing needs an account", bad.status === 401, String(bad.status));
});

await step("install from the community", async () => {
  await S(() => window.__wrenPlugins.uninstall("me.hello-wren")); await wait(300);
  await page.click("[data-plugins-pane=gallery]"); await wait(300);
  check("card shows author + installs", await until(async () => ((await page.textContent("[data-market-card='me.hello-wren']")) ?? "").includes("@dhyanam")));
  await page.screenshot({ path: join(shots, "v10p-community.png") });
  await page.click("[data-market-card='me.hello-wren'] button:has-text('Install')"); await wait(600);
  check("permission dialog first", ((await page.textContent("[data-plugin-ask]")) ?? "").includes("Change this project"));
  await page.click(".plugin-ask__btns button:has-text('Install')"); await wait(800);
  const ins = await S(() => JSON.parse(localStorage.getItem("wren.plugins.v1")).find((x) => x.manifest.id === "me.hello-wren"));
  check("installed from the marketplace", ins?.source === "market" && /\/plugins\/me\.hello-wren\/latest$/.test(ins.url ?? ""), JSON.stringify({ s: ins?.source, u: ins?.url }));
  check("its panel runs", await until(async () => ((await panel("me.hello-wren").locator("h3").textContent()) ?? "").includes("Hello from a plugin")));
  check("download counted", JSON.parse((await api("/me.hello-wren")).body).downloads === 1);
  check("installed copy has no publish button (yours: manage instead)", (await page.locator("button:has-text('Publish to the marketplace')").count()) === 0);
});

await step("updates", async () => {
  const cur = JSON.parse((await api("/me.hello-wren/latest?check=1")).body);
  const v2 = { ...cur, version: "0.2.0", permissions: ["read", "edit", "network:api.example.com"], main: cur.main.replace("Hello from a plugin", "Hello from 0.2.0") };
  const pub = await api("", { method: "POST", auth: true, body: JSON.stringify({ manifest: JSON.stringify(v2), notes: "Network" }) });
  check("second version published", pub.status === 201, pub.body);
  await page.reload(); await wait(1500);
  // After a reload the studio may show Projects or reopen the editor: get to Plugins either way.
  if (!(await S(() => !!window.__nbStudio?.getState().project))) { await page.click(".tpl--blank"); await wait(1200); }
  await S(() => window.__nbStudio.getState().setWorkspace("plugins")); await wait(600);
  check("update badge on the row", await until(async () => ((await page.textContent("[data-plugin-row='me.hello-wren']")) ?? "").includes("Update to 0.2.0")));
  await page.click("[data-plugin-row='me.hello-wren']"); await wait(500);
  await page.click("[data-plugin-update] button"); await wait(800);
  check("update asks about the new permission", (await page.locator("[data-perm='network:api.example.com'] .plugin-new").count()) === 1);
  await page.click(".plugin-ask__btns button:has-text('Update')"); await wait(1000);
  check("updated + reloaded", await until(async () => ((await panel("me.hello-wren").locator("h3").textContent()) ?? "").includes("Hello from 0.2.0")));
  check("badge cleared", !((await page.textContent("[data-plugin-row='me.hello-wren']")) ?? "").includes("Update to"));
});

await step("tampered downloads are refused", async () => {
  await ctx.route(/\/plugins\/me\.hello-wren\/latest$/, async (r) => { const res = await r.fetch(); const body = (await res.text()).replace("Hello from 0.2.0", "Evil"); r.fulfill({ status: 200, headers: res.headers(), body }); });
  await S(() => window.__wrenPlugins.uninstall("me.hello-wren")); await wait(300);
  await page.click("[data-plugins-pane=gallery]"); await wait(400);
  await page.click("[data-market-card='me.hello-wren'] button:has-text('Install')"); await wait(800);
  check("fingerprint mismatch blocks the install", (await page.locator("[data-plugin-ask]").count()) === 0 && !(await S(() => JSON.parse(localStorage.getItem("wren.plugins.v1")).some((x) => x.manifest.id === "me.hello-wren"))));
  await ctx.unroute(/\/plugins\/me\.hello-wren\/latest$/);
});

await step("search + owner yank", async () => {
  await page.fill("input[aria-label='Search the marketplace']", "zzzz-nothing"); await wait(600);
  check("search with no match says so", ((await marketText())).includes("Nothing matches"));
  await page.fill("input[aria-label='Search the marketplace']", "hello"); await wait(600);
  check("search finds it", (await page.locator("[data-market-card='me.hello-wren']").count()) === 1);
  const y = await api("/me.hello-wren/yank", { method: "POST", auth: true, body: JSON.stringify({ version: "0.2.0" }) });
  check("owner yanks 0.2.0 → latest is 0.1.0", JSON.parse(y.body).latest === "0.1.0", y.body);
  const f = await api("/me.hello-wren/latest");
  check("served with its fingerprint", f.headers.get("x-wren-version") === "0.1.0" && /^[0-9a-f]{64}$/.test(f.headers.get("x-wren-sha256") ?? ""));
  const steal = await api("", { method: "POST", auth: true, body: JSON.stringify({ manifest: { wren: 1, id: "wren.text-tools", name: "Text Tools", version: "9.0.0", permissions: [] } }) });
  check("wren. ids are reserved", steal.status === 403, steal.body);
});

check("no page errors", errors.length === 0, errors.join(" | "));
await browser.close(); server.close(); mock.close(); connect.kill();
const pass = results.filter(Boolean).length;
console.log(`\n${pass}/${results.length} passed`);
process.exit(pass === results.length ? 0 : 1);
