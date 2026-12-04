// v1.1b Wren Hosting: server functions (the app's own MCP server) run on the host with a secret set in Publish,
// function log, custom domain records + check, switch layout.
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
const STUDIO = 4271, CONNECT = 7961, MOCK = 7962;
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
rmSync("/tmp/wren-v11b-e2e", { recursive: true, force: true });
const connect = spawn(process.execPath, [new URL("../apps/connect/dist/wren-connect.mjs", import.meta.url).pathname], {
  cwd: "/tmp", stdio: ["ignore", "ignore", "pipe"],
  env: { PATH: process.env.PATH, PORT: String(CONNECT), HOST: "127.0.0.1", PUBLIC_URL: BASE, WREN_ENV_FILE: "/nonexistent/.env", AUTO_UPDATE: "0", DATA_DIR: "/tmp/wren-v11b-e2e", WREN_SITES_DOMAIN: "sites.test", WREN_HOSTING_TOOLCHAIN: "/opt/sd-artifact/node_modules",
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

const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome", args: ["--host-resolver-rules=MAP *.sites.test 127.0.0.1"] });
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
const until = async (fn, ms = 20000) => { for (let t = 0; t < ms; t += 200) { try { if (await fn()) return true; } catch { /* not yet */ } await wait(200); } return false; };
const S = (fn, arg) => page.evaluate(fn, arg);
const hostReq = (host, path, o = {}) => new Promise((ok, bad) => { const r = http.request({ host: "127.0.0.1", port: CONNECT, path, method: o.method ?? "GET", headers: { Host: host, ...(o.headers ?? {}) } }, (res) => { let b = ""; res.on("data", (c) => (b += c)); res.on("end", () => ok({ status: res.statusCode, headers: res.headers, body: b })); }); r.on("error", bad); if (o.body) r.write(o.body); r.end(); });
const mcp = (token) => hostReq("kiln.sites.test", "/api/mcp", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", "MCP-Protocol-Version": "2025-06-18", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "e2e", version: "1" } } }) });

await page.goto(`http://localhost:${STUDIO}/`); await wait(600);
await page.click(".tpl--blank"); await wait(1200);
await S(() => { const st = window.__nbStudio.getState(); st.updateProject({ name: "Kiln", appMcp: { enabled: true, collections: [], endpoints: [], pages: true, requireToken: true } }); }); await wait(300);

await step("publish a site with a server function", async () => {
  await page.click("button[title^='Publish to the web']"); await wait(600);
  await until(async () => (await page.inputValue("input[aria-label='Site address']")) === "kiln");
  await page.click(".publish__btns button:has-text('Publish')");
  check("goes live", await until(async () => (await page.locator("[data-publish-url]").count()) === 1, 40000), (await page.textContent("[data-publish]"))?.slice(0, 300));
  check("Server functions lists /api/mcp", await until(async () => ((await page.textContent("[data-functions]")) ?? "").includes("/api/mcp")));
  check("MCP_TOKEN flagged as needed", (await page.locator("input[aria-label='Value for MCP_TOKEN']").count()) === 1);
  const r = await mcp("");
  check("function refuses without its token", r.status === 401 || r.status === 500 || r.status === 503, `${r.status} ${r.body.slice(0, 120)}`);
});

await step("set the secret, the function works", async () => {
  await page.fill("input[aria-label='Value for MCP_TOKEN']", "tok-0123456789abcdef");
  await page.locator("input[aria-label='Value for MCP_TOKEN']").locator("xpath=..").locator("button:has-text('Save')").click();
  check("saved (no longer missing)", await until(async () => (await page.locator("input[aria-label='Value for MCP_TOKEN']").count()) === 0));
  check("listed as set", ((await page.textContent(".publish")) ?? "").includes("MCP_TOKEN"));
  const ok = await mcp("tok-0123456789abcdef");
  check("app MCP server answers initialize on Wren Hosting", ok.status === 200 && /"serverInfo"/.test(ok.body), `${ok.status} ${ok.body.slice(0, 200)}`);
  const bad = await mcp("wrong-token");
  check("wrong token refused", bad.status === 401, String(bad.status));
  await page.click("button:has-text('Show function log')"); await wait(500);
  check("function log shows the calls", /POST \/api\/mcp 200/.test((await page.textContent("[data-fn-log]")) ?? ""), (await page.textContent("[data-fn-log]"))?.slice(-300));
  await page.screenshot({ path: join(shots, "v11b-functions.png"), fullPage: false });
});

await step("custom domain", async () => {
  await page.fill("input[aria-label='Add a domain']", "www.kiln-cafe.test");
  await page.locator("input[aria-label='Add a domain']").locator("xpath=..").locator("button:has-text('Add')").click();
  const row = page.locator("[data-domain='www.kiln-cafe.test']");
  await until(async () => (await row.count()) === 1, 30000);
  check("domain added, waiting for DNS", (await row.count()) === 1 && (await row.getAttribute("data-verified")) === "no", await page.textContent("[data-domain-msg]").catch(() => "no msg"));
  const t = (await row.textContent()) ?? "";
  check("shows the CNAME to the site's address + a TXT", t.includes("CNAME") && t.includes("kiln.sites.test") && t.includes("_wren-verify.www.kiln-cafe.test"), t.slice(0, 300));
  await row.locator("button:has-text('Check now')").click();
  check("check says it doesn't point here yet", await until(async () => ((await page.textContent("[data-domain-msg]").catch(() => "")) ?? "").includes("doesn't point here yet"), 30000));
  const res = await hostReq("www.kiln-cafe.test", "/");
  check("unverified domain isn't served", !res.body.includes('<div id="root">'), `${res.status} ${res.body.slice(0, 80)}`);
  const none = await hostReq("nobody.sites.test", "/");
  check("unknown site address = 404 page", none.status === 404 && none.body.includes("no Wren site"), `${none.status}`);
  await row.scrollIntoViewIfNeeded();
  await page.screenshot({ path: join(shots, "v11b-domain.png") });
});

await step("switches sit right", async () => {
  const sw = page.locator("button[role=switch][aria-label='Password protect']");
  await sw.scrollIntoViewIfNeeded();
  const a = await sw.boundingBox(), k = await sw.locator(".switch__knob").boundingBox();
  check("knob inside its track", a && k && k.y >= a.y && k.y + k.height <= a.y + a.height + 0.5 && k.x >= a.x, JSON.stringify({ a, k }));
});

check("no page errors", errors.length === 0, errors.join(" | "));
await browser.close(); server.close(); mock.close(); connect.kill();
const pass = results.filter(Boolean).length;
console.log(`\n${pass}/${results.length} passed`);
process.exit(pass === results.length ? 0 : 1);
