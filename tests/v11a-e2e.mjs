// v1.1a Wren Hosting end to end: publish from the studio to a real Connect (signed in), the live site renders in a
// browser at <slug>.<sites domain>, preview first then make it live, change the address.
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
const STUDIO = 4261, CONNECT = 7951, MOCK = 7952;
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
rmSync("/tmp/wren-v11a-e2e", { recursive: true, force: true });
const connect = spawn(process.execPath, [new URL("../apps/connect/dist/wren-connect.mjs", import.meta.url).pathname], {
  cwd: "/tmp", stdio: ["ignore", "ignore", "pipe"],
  env: { PATH: process.env.PATH, PORT: String(CONNECT), HOST: "127.0.0.1", PUBLIC_URL: BASE, WREN_ENV_FILE: "/nonexistent/.env", AUTO_UPDATE: "0", DATA_DIR: "/tmp/wren-v11a-e2e", WREN_SITES_DOMAIN: "sites.test", WREN_HOSTING_TOOLCHAIN: "/opt/sd-artifact/node_modules",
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
const local = (u) => u.replace(/^https:\/\/([^/]+)/, `http://$1:${CONNECT}`);
const setHeading = (text) => S((t) => { const st = window.__nbStudio.getState(); const pg = st.project.pages[0]; const f = (n) => n.type === "element.heading" ? n : (n.children ?? []).map(f).find(Boolean); const h = f(pg.root); st.setProps(h.id, { text: t }); }, text);
const sheet = () => page.textContent("[data-publish]").then((t) => t ?? "");

await page.goto(`http://localhost:${STUDIO}/`); await wait(600);
await page.click(".tpl--blank"); await wait(1200);
await S(() => { const st = window.__nbStudio.getState(); st.updateProject({ name: "Kiln Cafe" }); st.addBlock("element.heading"); }); await wait(300);
await setHeading("Kiln opens Friday");
const site = await browser.newPage();
const siteErrors = []; site.on("pageerror", (e) => siteErrors.push(e.message));
let liveUrl = "";

await step("publish for the first time", async () => {
  await page.click("button[title^='Publish to the web']"); await wait(600);
  check("sheet offers an address on the sites domain", await until(async () => (await page.inputValue("input[aria-label='Site address']")) === "kiln-cafe") && (await sheet()).includes(".sites.test"), await sheet());
  await page.screenshot({ path: join(shots, "v11a-new.png") });
  await page.click(".publish__btns button:has-text('Publish')");
  check("builds, then goes live", await until(async () => (await page.locator("[data-publish-url]").count()) === 1, 30000), await sheet());
  liveUrl = (await page.getAttribute("[data-publish-url]", "href")) ?? "";
  check("address is kiln-cafe.sites.test", liveUrl === "https://kiln-cafe.sites.test", liveUrl);
  check("publish listed as live", ((await page.textContent("[data-deploy]")) ?? "").includes("Live"));
  await page.screenshot({ path: join(shots, "v11a-live.png") });
});

await step("the live site works in a browser", async () => {
  await site.goto(local(liveUrl)); await site.waitForTimeout(800);
  check("React app renders the page", ((await site.textContent("body")) ?? "").includes("Kiln opens Friday"), (await site.textContent("body"))?.slice(0, 120));
  check("has a title + no errors", (await site.title()).length > 0 && siteErrors.length === 0, `${await site.title()} ${siteErrors.join("|")}`);
  const r = await site.goto(local(`${liveUrl}/no-such-page`));
  check("unknown address = 404 status", r.status() === 404);
  await site.screenshot({ path: join(shots, "v11a-site.png") });
});

await step("preview first, then make it live", async () => {
  await setHeading("Kiln opens Saturday"); await wait(400);
  await page.click(".publish__btns button:has-text('Preview first')");
  check("preview builds", await until(async () => (await page.locator("[data-deploy][data-status=ready]").count()) === 2, 30000));
  const prev = await page.locator("[data-deploy][data-status=ready]").first().locator("a.publish__link").getAttribute("href");
  check("preview has its own address", /^https:\/\/kiln-cafe--[a-z0-9]{8}\.sites\.test$/.test(prev ?? ""), prev);
  await site.goto(local(prev)); await site.waitForTimeout(700);
  check("preview shows the change", ((await site.textContent("body")) ?? "").includes("Saturday"));
  await site.goto(local(liveUrl)); await site.waitForTimeout(700);
  check("live site unchanged", ((await site.textContent("body")) ?? "").includes("Friday"));
  await page.locator("[data-deploy][data-status=ready]").first().locator("button:has-text('Make live')").click();
  await wait(1200);
  await site.goto(local(liveUrl)); await site.waitForTimeout(700);
  check("made live", ((await site.textContent("body")) ?? "").includes("Saturday"));
  check("roll back is offered on the old one", (await page.locator("[data-deploy] button:has-text('Make live')").count()) === 1);
});

await step("change the address", async () => {
  await page.fill("input[aria-label='Change address']", "kiln");
  await page.click("button:has-text('Change address')"); await wait(1000);
  check("new address shows", ((await page.getAttribute("[data-publish-url]", "href")) ?? "") === "https://kiln.sites.test");
  await site.goto(`http://kiln.sites.test:${CONNECT}/`); await site.waitForTimeout(600);
  check("served at the new address", ((await site.textContent("body")) ?? "").includes("Saturday"));
});

check("no page errors", errors.length === 0 && siteErrors.length === 0, [...errors, ...siteErrors].join(" | "));
await browser.close(); server.close(); mock.close(); connect.kill();
const pass = results.filter(Boolean).length;
console.log(`\n${pass}/${results.length} passed`);
process.exit(pass === results.length ? 0 : 1);
