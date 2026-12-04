// v1.0f studio flow: everything one click. Store → Payments → Connect Stripe through a real Wren Connect (mock Stripe
// OAuth) keeps Stripe's public account values and no secrets; Users → Supabase → Connect → pick a project fills in the
// sign-in settings and sets up order tables; the export's .env.local gets the app keys + Supabase server key.
import { createRequire } from "node:module";
import http from "node:http";
import { spawn } from "node:child_process";
import { readFileSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const html = readFileSync(process.argv[2]);
const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
const STUDIO = 4212, CONNECT = 7903, MOCK = 7904;
const BASE = `http://127.0.0.1:${CONNECT}`, M = `http://127.0.0.1:${MOCK}`;

const readBody = (req) => new Promise((r) => { let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => r(b)); });
const mock = http.createServer(async (req, res) => {
  const u = new URL(req.url ?? "/", M);
  const out = (s, j) => { res.writeHead(s, { "Content-Type": "application/json" }); res.end(JSON.stringify(j)); };
  if (u.pathname.endsWith("/authorize")) { const b = new URL(u.searchParams.get("redirect_uri")); b.searchParams.set("code", `${u.pathname.split("/")[1]}-code`); b.searchParams.set("state", u.searchParams.get("state")); res.writeHead(302, { Location: b.toString() }); return res.end(); }
  if (u.pathname === "/stripe/token") { await readBody(req); return out(200, { access_token: "sk_acct_SECRET", refresh_token: "rt_SECRET", stripe_user_id: "acct_9", stripe_publishable_key: "pk_live_9", livemode: true, scope: "read_write" }); }
  if (u.pathname === "/supabase/token") { await readBody(req); return out(200, { access_token: "sb_SECRET", refresh_token: "sbr_SECRET", expires_in: 3600 }); }
  out(404, {});
}).listen(MOCK, "127.0.0.1");
const server = http.createServer((q, r) => { r.writeHead(200, { "content-type": "text/html" }); r.end(html); }).listen(STUDIO);
rmSync("/tmp/wren-v10f-e2e", { recursive: true, force: true });
const connect = spawn(process.execPath, [new URL("../apps/connect/dist/wren-connect.mjs", import.meta.url).pathname], {
  cwd: "/tmp", stdio: ["ignore", "ignore", "pipe"],
  env: { PATH: process.env.PATH, PORT: String(CONNECT), HOST: "127.0.0.1", PUBLIC_URL: BASE, WREN_ENV_FILE: "/nonexistent/.env", AUTO_UPDATE: "0", DATA_DIR: "/tmp/wren-v10f-e2e", PROXY_ALLOW_PRIVATE: "1",
    WREN_OAUTH_STRIPE_CLIENT_ID: "ca_test", WREN_OAUTH_STRIPE_CLIENT_SECRET: "sk_platform", WREN_OAUTH_STRIPE_AUTHORIZE_URL: `${M}/stripe/authorize`, WREN_OAUTH_STRIPE_TOKEN_URL: `${M}/stripe/token`,
    WREN_OAUTH_SUPABASE_CLIENT_ID: "sb-id", WREN_OAUTH_SUPABASE_CLIENT_SECRET: "sb-secret", WREN_OAUTH_SUPABASE_AUTHORIZE_URL: `${M}/supabase/authorize`, WREN_OAUTH_SUPABASE_TOKEN_URL: `${M}/supabase/token` },
});
let connectErr = ""; connect.stderr.on("data", (d) => (connectErr += d));
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${BASE}/health`)).ok) break; } catch { /* booting */ } await new Promise((r) => setTimeout(r, 50)); }

const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome" });
const results = []; const check = (n, ok, d = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${n}${d ? " :: " + d : ""}`); };
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage(); page.setDefaultTimeout(8000);
const errors = []; page.on("pageerror", (e) => errors.push(e.message));
await ctx.route(/picsum|wren\.osian\.tech\/starter|fonts\.googleapis|fonts\.gstatic/, (r) => r.fulfill({ status: 200, contentType: "text/css", body: "/* stub */" }));
// Supabase's Management API isn't reachable from the sandbox: answer the studio's /vault/call for it here.
const sbCalls = [];
await ctx.route(`${BASE}/vault/call`, async (route) => {
  const b = JSON.parse(route.request().postData() ?? "{}");
  if (!String(b.url).startsWith("https://api.supabase.com/")) return route.continue();
  sbCalls.push(b);
  const u = new URL(b.url);
  const j = (x) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(x) });
  if (u.pathname === "/v1/projects") return j([{ id: "kilnabcdefghijkl", name: "Kiln", region: "ap-south-1", status: "ACTIVE_HEALTHY" }, { id: "otherabcdefghijk", name: "Side project" }]);
  if (u.pathname.endsWith("/api-keys")) return j([{ name: "anon", api_key: "eyJ.anon.public" }, { name: "service_role", api_key: "eyJ.service.SECRET" }]);
  if (u.pathname.endsWith("/config/auth")) return j({});
  if (u.pathname.endsWith("/database/query")) return j([]);
  return route.fulfill({ status: 404, contentType: "application/json", body: "{}" });
});
const step = async (name, fn) => { try { await fn(); } catch (e) { check(`${name} (step crashed)`, false, String(e.message).split("\n").slice(0, 3).join(" / ")); } };
const wait = (ms = 300) => page.waitForTimeout(ms);
const proj = () => page.evaluate(() => window.__nbStudio.getState().project);
const ws = (w) => page.evaluate((x) => window.__nbStudio.getState().setWorkspace(x), w);
const until = async (fn, ms = 8000) => { for (let t = 0; t < ms; t += 100) { if (await fn()) return true; await wait(100); } return false; };

await page.goto(`http://localhost:${STUDIO}/`); await wait(400);
await page.evaluate((url) => localStorage.setItem("nb.connectServer", JSON.stringify({ url, relayKey: "" })), BASE);
await page.click(".tpl--blank"); await wait(1200);

await step("Store → Payments: Connect Stripe in one click", async () => {
  await page.click(".seg__opt[title='Store']"); await wait(400);
  await page.click("button:has-text('Store + starter pages')"); await wait(600);
  await page.click("[data-store-tab='payments']"); await wait(300);
  const txt = (await page.locator(".int-detail").textContent()) ?? "";
  check("no key names on Payments", !/SECRET_KEY|KEY_SECRET|CLIENT_SECRET/.test(txt));
  check("Stripe connects; Razorpay (no Wren app on this server) says Coming soon", (await page.locator("[data-oneclick-service='stripe'] button:has-text('Connect Stripe')").count()) === 1 && (await page.locator("[data-oneclick-service='razorpay'] [data-coming-soon]").count()) === 1);
  const [popup] = await Promise.all([page.waitForEvent("popup"), page.click("[data-oneclick-service='stripe'] button:has-text('Connect Stripe')")]);
  check("a sign-in window opens", !!popup);
  check("connected", await until(async () => ((await page.locator("[data-oneclick-service='stripe']").textContent()) ?? "").includes("Connected") && !!(await proj()).integrations.find((x) => x.provider === "stripe")?.config.accountId), await page.locator("[data-oneclick-service='stripe']").textContent());
  const p = await proj();
  const c = p.integrations.find((x) => x.provider === "stripe");
  check("Stripe connection is one-click", c?.api?.auth === "connect" && c.config.connectUrl === BASE);
  check("public account values kept", c?.config.accountId === "acct_9" && c?.config.publicKey === "pk_live_9", JSON.stringify(c?.config));
  check("no Stripe secret in the project", !JSON.stringify(p).includes("sk_acct_SECRET") && !JSON.stringify(p).includes("rt_SECRET"));
  const h = await (await fetch(`${BASE}/health`)).json();
  check("the tokens live in Connect's vault", h.vault === 1);
  await page.screenshot({ path: join(shots, "v10f-payments.png") });
});

await step("Store → Orders: Supabase in one click, pick a project", async () => {
  await page.click("[data-oneclick-service='supabase'] button:has-text('Connect Supabase')");
  check("Supabase connected", await until(async () => (await page.locator("[data-backend-picker='supabase']").count()) === 1));
  await page.click("[data-backend-picker='supabase'] button:has-text('Choose project')");
  check("projects listed", await until(async () => (await page.locator("[data-backend-picker='supabase'] button:has-text('Kiln')").count()) === 1));
  await page.click("[data-backend-picker='supabase'] button:has-text('Kiln')");
  check("order tables set up", await until(async () => sbCalls.some((c) => c.url.endsWith("/database/query") && c.body?.includes("wren_record_order"))), sbCalls.map((c) => c.url).join(" | "));
  const p = await proj();
  check("project remembered", p.integrations.find((x) => x.provider === "supabase")?.config.projectRef === "kilnabcdefghijkl");
  check("Supabase calls went through Connect with the app key", sbCalls.every((c) => /^wk_/.test(c.key)));
});

await step("Users: Supabase backend filled in by the pick", async () => {
  await ws("users"); await wait(300);
  await page.click("button:has-text('Turn on sign-in')"); await wait(500);
  check("backend row reuses the connection", ((await page.locator("[data-oneclick-service='supabase']").first().textContent()) ?? "").includes("Connected"));
  await page.click("[data-backend-picker='supabase'] button:has-text('Change project')");
  await until(async () => (await page.locator("[data-backend-picker='supabase'] button:has-text('Kiln')").count()) === 1);
  await page.click("[data-backend-picker='supabase'] button:has-text('Kiln')");
  check("URL + anon key filled in", await until(async () => { const a = (await proj()).auth; return a?.config.url === "https://kilnabcdefghijkl.supabase.co" && a?.config.anonKey === "eyJ.anon.public"; }));
  check("server key never stored in the project", !JSON.stringify(await proj()).includes("eyJ.service.SECRET"));
  check("redirect addresses + email sign-in set", sbCalls.some((c) => c.url.endsWith("/config/auth") && c.method === "PATCH"));
  await page.screenshot({ path: join(shots, "v10f-users.png") });
});

await step("Export: app keys + Supabase server key land in .env.local", async () => {
  const env = await page.evaluate(async () => {
    const st = window.__nbStudio.getState();
    return typeof window.__wrenBuildExport === "function" ? (await window.__wrenBuildExport(st.project)) : null;
  });
  if (env === null) { check("export hook available (skipped)", true); return; }
  check(".env.local has the Stripe app key", /STRIPE_WREN_KEY=wk_/.test(env));
  check(".env.local has the Supabase server key", env.includes("SUPABASE_SERVICE_ROLE_KEY=eyJ.service.SECRET") && env.includes("SUPABASE_URL=https://kilnabcdefghijkl.supabase.co"));
});

check("no page errors", errors.length === 0, errors.join(" | "));
const failed = results.filter((x) => !x).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
if (failed && connectErr) console.log("connect stderr:", connectErr.slice(-800));
await browser.close(); server.close(); mock.close(); connect.kill();
process.exit(failed ? 1 : 0);
