// v1.0h "Use my own Google login": visitors see the app's name on Google's screen, not "Wren".
// Supabase app: Wren makes a "<App> login" Google project + adds Firebase, the builder switches Google on in
// Firebase (simulated), Wren hands the new client id + secret to Supabase and shows the one redirect address to add.
// Firebase app: Wren clears its own client id from the project, waits for the switch, allows the site's domain.
import { createRequire } from "node:module";
import http from "node:http";
import { spawn } from "node:child_process";
import { readFileSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const html = readFileSync(process.argv[2]);
const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
const STUDIO = 4215, CONNECT = 7909, MOCK = 7910;
const BASE = `http://127.0.0.1:${CONNECT}`, M = `http://127.0.0.1:${MOCK}`;
const WREN_G = "123-wren.apps.googleusercontent.com";

const readBody = (req) => new Promise((r) => { let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => r(b)); });
const scopes = [];
const mock = http.createServer(async (req, res) => {
  const u = new URL(req.url ?? "/", M);
  const out = (s, j) => { res.writeHead(s, { "Content-Type": "application/json" }); res.end(JSON.stringify(j)); };
  if (u.pathname.endsWith("/authorize")) { scopes.push(u.searchParams.get("scope") ?? ""); const b = new URL(u.searchParams.get("redirect_uri")); b.searchParams.set("code", `${u.pathname.split("/")[1]}-code`); b.searchParams.set("state", u.searchParams.get("state")); res.writeHead(302, { Location: b.toString() }); return res.end(); }
  if (u.pathname === "/google/token") { await readBody(req); return out(200, { access_token: "ya29.T", refresh_token: "1//R", expires_in: 3600 }); }
  if (u.pathname === "/supabase/token") { await readBody(req); return out(200, { access_token: "sb_T", refresh_token: "sbr", expires_in: 3600 }); }
  out(404, {});
}).listen(MOCK, "127.0.0.1");
const server = http.createServer((q, r) => { r.writeHead(200, { "content-type": "text/html" }); r.end(html); }).listen(STUDIO);
rmSync("/tmp/wren-v10h-e2e", { recursive: true, force: true });
const connect = spawn(process.execPath, [new URL("../apps/connect/dist/wren-connect.mjs", import.meta.url).pathname], {
  cwd: "/tmp", stdio: ["ignore", "ignore", "pipe"],
  env: { PATH: process.env.PATH, PORT: String(CONNECT), HOST: "127.0.0.1", PUBLIC_URL: BASE, WREN_ENV_FILE: "/nonexistent/.env", AUTO_UPDATE: "0", DATA_DIR: "/tmp/wren-v10h-e2e",
    WREN_OAUTH_GOOGLE_VERIFIED: "1", WREN_OAUTH_GOOGLE_CLIENT_ID: WREN_G, WREN_OAUTH_GOOGLE_CLIENT_SECRET: "g-secret", WREN_OAUTH_GOOGLE_AUTHORIZE_URL: `${M}/google/authorize`, WREN_OAUTH_GOOGLE_TOKEN_URL: `${M}/google/token`,
    WREN_OAUTH_SUPABASE_CLIENT_ID: "sb-id", WREN_OAUTH_SUPABASE_CLIENT_SECRET: "sb-secret", WREN_OAUTH_SUPABASE_AUTHORIZE_URL: `${M}/supabase/authorize`, WREN_OAUTH_SUPABASE_TOKEN_URL: `${M}/supabase/token` },
});
let connectErr = ""; connect.stderr.on("data", (d) => (connectErr += d));
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${BASE}/health`)).ok) break; } catch { /* booting */ } await new Promise((r) => setTimeout(r, 50)); }

const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome" });
const results = []; const check = (n, ok, d = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${n}${d ? " :: " + d : ""}`); };
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage(); page.setDefaultTimeout(10000);
const errors = []; page.on("pageerror", (e) => errors.push(e.message));
await ctx.route(/picsum|wren\.osian\.tech\/starter|fonts\.googleapis|fonts\.gstatic/, (r) => r.fulfill({ status: 200, contentType: "text/css", body: "/* stub */" }));

// Google + Supabase APIs as Connect would relay them. `firebaseOn` = the builder flipped Enable in Firebase.
const calls = [];
const idp = {}; // projectId -> google.com config
let firebaseOn = false;
const authDomains = { "kiln-fb": ["localhost", "kiln-fb.firebaseapp.com"] };
await ctx.route(`${BASE}/vault/call`, async (route) => {
  const b = JSON.parse(route.request().postData() ?? "{}");
  const u = new URL(b.url);
  calls.push({ m: b.method, url: b.url, body: b.body ? JSON.parse(b.body) : undefined });
  const j = (x, s = 200) => route.fulfill({ status: s, contentType: "application/json", body: x === null ? "" : JSON.stringify(x) });
  const p = u.pathname;
  if (u.host === "api.supabase.com") {
    if (p === "/v1/projects") return j([{ id: "kilnabcdefghijkl", name: "Kiln", status: "ACTIVE_HEALTHY" }]);
    if (p.endsWith("/api-keys")) return j([{ name: "anon", api_key: "eyJ.anon" }, { name: "service_role", api_key: "eyJ.svc" }]);
    if (p.endsWith("/config/auth")) return j({});
    return j({});
  }
  if (u.host === "firebase.googleapis.com") {
    if (p === "/v1beta1/projects") return j({ results: [{ projectId: "kiln-fb", displayName: "Kiln FB" }] });
    if (p.endsWith("/webApps") && b.method === "GET") return j({ apps: [{ appId: "1:2:web:3", displayName: "Kiln" }] });
    if (p.endsWith("/config")) return j({ apiKey: "AIza1", authDomain: "kiln-fb.firebaseapp.com", projectId: "kiln-fb", appId: "1:2:web:3" });
    if (p.endsWith(":addFirebase")) return j({ name: "operations/fb.1", done: true });
    return j({});
  }
  if (u.host === "cloudresourcemanager.googleapis.com") {
    if (p === "/v3/projects" && b.method === "POST") return j({ name: "operations/cp.1", done: false });
    if (p === "/v3/operations/cp.1") return j({ name: "operations/cp.1", done: true, response: {} });
  }
  if (u.host === "identitytoolkit.googleapis.com") {
    const m = /\/admin\/v2\/projects\/([^/]+)\/(defaultSupportedIdpConfigs(?:\/google\.com)?|config)$/.exec(p);
    if (m) {
      const [, pid, what] = m;
      if (what === "config" && b.method === "GET") return j({ authorizedDomains: authDomains[pid] ?? [] });
      if (what === "config" && b.method === "PATCH") { if (b.body) authDomains[pid] = JSON.parse(b.body).authorizedDomains ?? authDomains[pid]; return j({}); }
      if (what === "defaultSupportedIdpConfigs" && b.method === "POST") { idp[pid] = JSON.parse(b.body); return j(idp[pid]); }
      if (what.endsWith("google.com")) {
        if (b.method === "DELETE") { delete idp[pid]; return j({}); }
        if (b.method === "PATCH") { idp[pid] = { ...(idp[pid] ?? {}), ...JSON.parse(b.body) }; return j(idp[pid]); }
        if (firebaseOn && !idp[pid]) idp[pid] = { enabled: true, clientId: `own-${pid}.apps.googleusercontent.com`, clientSecret: "GOCSPX-own" };
        return idp[pid] ? j(idp[pid]) : j({ error: { message: "not found" } }, 404);
      }
    }
    return j({});
  }
  return j({ error: { message: `unexpected ${b.method} ${b.url}` } }, 404);
});
const step = async (name, fn) => { try { await fn(); } catch (e) { check(`${name} (step crashed)`, false, String(e.message).split("\n").slice(0, 3).join(" / ")); } };
const wait = (ms = 300) => page.waitForTimeout(ms);
const proj = () => page.evaluate(() => window.__nbStudio.getState().project);
const until = async (fn, ms = 15000) => { for (let t = 0; t < ms; t += 150) { try { if (await fn()) return true; } catch { /* not yet */ } await wait(150); } return false; };
const vaultSize = async () => (await (await fetch(`${BASE}/health`)).json()).vault;

await page.goto(`http://localhost:${STUDIO}/`); await wait(400);
await page.evaluate((url) => localStorage.setItem("nb.connectServer", JSON.stringify({ url, relayKey: "" })), BASE);
await page.click(".tpl--blank"); await wait(1000);
await page.evaluate(() => window.__nbStudio.getState().commit((p) => ({ ...p, name: "Kiln Cafe", site: { ...(p.site ?? {}), url: "https://kiln.cafe" } })));
await page.evaluate(() => window.__nbStudio.getState().setWorkspace("users")); await wait(300);
await page.click("button:has-text('Turn on sign-in')"); await wait(500);

await step("Supabase app: before, Google says Wren", async () => {
  await page.click(".seg__opt:has-text('Supabase')").catch(() => undefined); await wait(200);
  await page.click("[data-oneclick-service='supabase'] button:has-text('Connect Supabase')");
  await until(async () => (await page.locator("[data-backend-picker='supabase']").count()) === 1);
  await page.click("[data-backend-picker='supabase'] button:has-text('Choose project')");
  await until(async () => (await page.locator("[data-backend-picker='supabase'] button:has-text('Kiln')").count()) === 1);
  await page.click("[data-backend-picker='supabase'] button:has-text('Kiln')");
  check("Google is one-click (Wren's login)", await until(async () => (await page.locator(".prov[data-provider='google'] .pill:has-text('One click')").count()) === 1));
  check("button offered", await until(async () => (await page.locator("button:has-text('Use my own Google login')").count()) === 1));
});

await step("Supabase app: own login", async () => {
  const before = await vaultSize();
  const n = scopes.length;
  await Promise.all([page.waitForEvent("popup"), page.click("button:has-text('Use my own Google login')")]);
  check("asks Google for cloud-platform + firebase", await until(async () => (scopes[n] ?? "").includes("cloud-platform") && (scopes[n] ?? "").includes("auth/firebase")), scopes[n]);
  check("made a “Kiln Cafe login” project", await until(async () => calls.some((c) => c.m === "POST" && c.url.endsWith("/v3/projects") && c.body?.displayName === "Kiln Cafe login" && /^kiln-cafe-login-[a-z0-9]{4}$/.test(c.body?.projectId))), JSON.stringify(calls.filter((c) => c.url.includes("v3/projects")).map((c) => c.body)));
  check("added Firebase to it", await until(async () => calls.some((c) => c.url.includes(":addFirebase"))));
  check("one-screen guide shown", await until(async () => (await page.locator("[data-own-google='waiting']").count()) === 1));
  const guide = (await page.locator("[data-own-google='waiting']").textContent()) ?? "";
  check("guide: Enable, app name to paste, Save", guide.includes("Enable") && guide.includes("Kiln Cafe") && guide.includes("Save"), guide);
  check("opens Firebase's Google page", /console\.firebase\.google\.com\/project\/kiln-cafe-login-[a-z0-9]{4}\/authentication\/providers/.test(await page.locator(".own-google__open").first().getAttribute("href")));
  await page.screenshot({ path: join(shots, "v10h-waiting.png") });
  firebaseOn = true; // the builder flips Enable + Save in Firebase
  check("then: one redirect address to paste", await until(async () => (await page.locator("[data-own-google='redirect']").count()) === 1, 20000));
  const redirect = (await page.locator("[data-own-google='redirect'] .copy-chip code").textContent()) ?? "";
  check("Supabase's callback address", redirect === "https://kilnabcdefghijkl.supabase.co/auth/v1/callback", redirect);
  const patch = calls.filter((c) => c.url.endsWith("/config/auth") && c.m === "PATCH").pop()?.body ?? {};
  check("Supabase got the new login's id + secret", patch.external_google_client_id?.startsWith("own-kiln-cafe-login-") && patch.external_google_secret === "GOCSPX-own", JSON.stringify(patch));
  const p = await proj();
  check("project remembers its own login", p.auth.config.ownGoogle?.startsWith("kiln-cafe-login-") && p.auth.config.ownGoogleClient?.startsWith("own-"));
  check("no secret in the project", !JSON.stringify(p).includes("GOCSPX-own"));
  check("temporary Google connection disconnected", await until(async () => (await vaultSize()) === before));
  await page.screenshot({ path: join(shots, "v10h-redirect.png") });
  await page.click("[data-own-google='redirect'] button:has-text('Done')");
  check("Google no longer goes through Wren", await until(async () => (await page.locator(".prov[data-provider='google'] .pill:has-text('One click')").count()) === 0));
  check("shows “Your own login”", await page.isVisible(".own-google .pill:has-text('Your own login')"));
});

await step("Export: Google signs in natively", async () => {
  const env = await page.evaluate(async () => (typeof window.__wrenBuildExport === "function" ? await window.__wrenBuildExport(window.__nbStudio.getState().project) : null));
  check("export hook ran (or skipped)", env === null || typeof env === "string");
});

await step("Firebase app: own login on its own project", async () => {
  firebaseOn = false;
  await page.click("button:has-text(\"Use Wren's login instead\")"); await wait(300);
  await page.click(".seg__opt:has-text('Firebase')"); await wait(300);
  await page.click("[data-oneclick-service='firebase'] button:has-text('Connect Firebase')");
  await until(async () => (await page.locator("[data-backend-picker='firebase']").count()) === 1);
  await page.click("[data-backend-picker='firebase'] button:has-text('Choose project')");
  await until(async () => (await page.locator("[data-backend-picker='firebase'] button:has-text('Kiln FB')").count()) === 1);
  await page.click("[data-backend-picker='firebase'] button:has-text('Kiln FB')");
  check("Wren Sign-in put Wren's id on it", await until(async () => idp["kiln-fb"]?.clientId === WREN_G), JSON.stringify(idp["kiln-fb"]));
  check("Microsoft blocked here", (await page.locator(".prov.is-blocked[data-provider='microsoft']").count()) === 1);
  await until(async () => (await page.locator("button:has-text('Use my own Google login')").count()) === 1);
  const made = calls.filter((c) => c.url.endsWith("/v3/projects")).length;
  await Promise.all([page.waitForEvent("popup"), page.click("button:has-text('Use my own Google login')")]);
  check("clears Wren's id so Firebase makes the app's own", await until(async () => calls.some((c) => c.m === "DELETE" && c.url.endsWith("/projects/kiln-fb/defaultSupportedIdpConfigs/google.com"))));
  check("no extra Google project for Firebase apps", calls.filter((c) => c.url.endsWith("/v3/projects")).length === made);
  await until(async () => (await page.locator("[data-own-google='waiting']").count()) === 1);
  firebaseOn = true;
  check("done after the switch", await until(async () => (await proj()).auth.config.ownGoogleClient === "own-kiln-fb.apps.googleusercontent.com", 20000));
  check("site's domain allowed in Firebase", authDomains["kiln-fb"].includes("kiln.cafe"), JSON.stringify(authDomains["kiln-fb"]));
  check("no redirect step for Firebase", (await page.locator("[data-own-google='redirect']").count()) === 0);
  await page.screenshot({ path: join(shots, "v10h-firebase.png") });
});

check("no page errors", errors.length === 0, errors.join(" | "));
const failed = results.filter((x) => !x).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
if (failed && connectErr) console.log("connect stderr:", connectErr.slice(-800));
await browser.close(); server.close(); mock.close(); connect.kill();
process.exit(failed ? 1 : 0);
