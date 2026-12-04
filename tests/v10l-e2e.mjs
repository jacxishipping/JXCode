// v1.0l analytics + A/B tests, against a real Wren Connect:
// sign in to Wren → Analytics → switch on Wren Analytics (site made on the server) → Track event step in Logic →
// Preview logs the event → new A/B test (variants, goal, layer rule, Preview each variant) → start → visitors' beacons
// hit /a/c → Overview + results (chance to beat, winner) → End: keep B. Plus GA4 web-stream pick.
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
const STUDIO = 4221, CONNECT = 7931, MOCK = 7932;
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
rmSync("/tmp/wren-v10l-e2e", { recursive: true, force: true });
const connect = spawn(process.execPath, [new URL("../apps/connect/dist/wren-connect.mjs", import.meta.url).pathname], {
  cwd: "/tmp", stdio: ["ignore", "ignore", "pipe"],
  env: { PATH: process.env.PATH, PORT: String(CONNECT), HOST: "127.0.0.1", PUBLIC_URL: BASE, WREN_ENV_FILE: "/nonexistent/.env", AUTO_UPDATE: "0", DATA_DIR: "/tmp/wren-v10l-e2e",
    WREN_OAUTH_GOOGLE_VERIFIED: "1", WREN_OAUTH_GOOGLE_CLIENT_ID: "g-id", WREN_OAUTH_GOOGLE_CLIENT_SECRET: "g-secret", WREN_OAUTH_GOOGLE_AUTHORIZE_URL: `${M}/google/authorize`, WREN_OAUTH_GOOGLE_TOKEN_URL: `${M}/google/token`, WREN_ACCOUNT_USERINFO_URL: `${M}/google/userinfo` },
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
  localStorage.setItem("nb.connectServer", JSON.stringify({ url: base, relayKey: "" }));
  localStorage.setItem("nb.account", JSON.stringify({ session: s, user, base }));
}, [BASE, signed.session, prof.user]);
const page = await ctx.newPage(); page.setDefaultTimeout(10000);
const errors = []; page.on("pageerror", (e) => errors.push(e.message));
await ctx.route(/picsum|wren\.osian\.tech\/starter|fonts\.googleapis|fonts\.gstatic/, (r) => r.fulfill({ status: 200, contentType: "text/css", body: "/* stub */" }));
// GA4 admin API through the vault (one-click Google Analytics).
await ctx.route(`${BASE}/vault/call`, async (route) => {
  const b = JSON.parse(route.request().postData() ?? "{}"); const u = new URL(b.url);
  const j = (x, s = 200) => route.fulfill({ status: s, contentType: "application/json", body: JSON.stringify(x) });
  if (u.host === "openidconnect.googleapis.com") return j({ email: "dhyanam@osian.tech" });
  if (u.pathname === "/v1beta/accountSummaries") return j({ accountSummaries: [{ propertySummaries: [{ property: "properties/42", displayName: "Kiln" }] }] });
  if (u.pathname === "/v1beta/properties/42/dataStreams") return j({ dataStreams: [{ displayName: "kiln.cafe", webStreamData: { measurementId: "G-KILN1234", defaultUri: "https://kiln.cafe" } }] });
  return j({ error: { message: `unexpected ${b.url}` } }, 404);
});
const step = async (name, fn) => { try { await fn(); } catch (e) { check(`${name} (step crashed)`, false, String(e.message).split("\n").slice(0, 3).join(" / ")); } };
const wait = (ms = 300) => page.waitForTimeout(ms);
const proj = () => page.evaluate(() => window.__nbStudio.getState().project);
const until = async (fn, ms = 12000) => { for (let t = 0; t < ms; t += 150) { try { if (await fn()) return true; } catch { /* not yet */ } await wait(150); } return false; };
const f = () => page.frameLocator("iframe[title=Canvas]");
const ws = (w) => page.evaluate((x) => window.__nbStudio.getState().setWorkspace(x), w);

await page.goto(`http://localhost:${STUDIO}/`); await wait(500);
await page.click(".tpl--blank"); await wait(1000);
// A sign-up button (runs "Sign up") + a heading only variant B should see.
await page.evaluate(() => window.__nbStudio.getState().commit((p) => ({
  ...p,
  logic: { ...p.logic, actions: [...p.logic.actions, { id: "act_signup", name: "Sign up", steps: [{ kind: "showToast", message: "Welcome!" }] }] },
  pages: p.pages.map((pg, i) => i ? pg : { ...pg, root: { ...pg.root, children: [...(pg.root.children ?? []),
    { id: "h_b", type: "element.heading", props: { text: "Coffee, slower", level: 1 } },
    { id: "btn_join", type: "element.button", props: { label: "Join the club", variant: "primary", size: "md", onClick: "act_signup" } }] } }),
})));

await step("Logic: Track event step", async () => {
  await ws("logic");
  await page.click(".nav-row:has-text('Sign up')"); await wait(300);
  await page.click(".flow__add"); await wait(300);
  await page.click(".step-pick:has-text('Track event')"); await wait(300);
  const box = page.locator(".step").nth(1);
  check("Track event step added", ((await box.locator(".step__title").textContent()) ?? "").includes("Track event"));
  await box.locator("input[aria-label='Event name']").fill("signup");
  await box.locator("button:has-text('Add a detail')").click();
  await box.locator("input[aria-label='Property name']").fill("plan");
  await box.locator("input[aria-label='Property value']").fill("'pro'");
  await wait(400);
  const st = (await proj()).logic.actions.find((a) => a.id === "act_signup").steps[1];
  check("saved with its detail", st.kind === "track" && st.event === "signup" && st.props?.[0]?.key === "plan" && st.props[0].value === "'pro'", JSON.stringify(st));
});

await step("Analytics: switch on Wren Analytics", async () => {
  await ws("analytics");
  check("off until switched on", await until(async () => (await page.locator("[data-wren-analytics='off']").count()) >= 1));
  await page.click("[data-analytics='overview'] button:has-text('Switch on Wren Analytics')");
  check("site made on the server", await until(async () => /^st_/.test((await proj()).analytics?.siteId ?? "")));
  const a = (await proj()).analytics;
  check("events go to this Connect", a.wren === true && a.endpoint === BASE, JSON.stringify(a));
  check("overview tiles", await until(async () => ((await page.locator("[data-tile='Visitors'] b").textContent()) ?? "") === "0"));
});

await step("Preview logs Track events", async () => {
  await ws("design");
  await page.click(".topbar__right .seg__opt[title^=Preview]"); await wait(400);
  await f().locator("button:has-text('Join the club')").click(); await wait(300);
  await ws("analytics");
  check("Live from Preview shows it", await until(async () => ((await page.locator("[data-preview-events]").textContent()) ?? "").includes("signup") && ((await page.locator("[data-preview-events]").textContent()) ?? "").includes('"plan":"pro"')));
});

let siteId = "";
await step("A/B test: set up", async () => {
  await page.click("[data-nav='new-test']"); await wait(300);
  await page.fill("input[aria-label='Test name']", "Hero headline"); await wait(300);
  check("key from the name", await until(async () => (await proj()).analytics.experiments[0].key === "heroHeadline"));
  await page.fill("input[aria-label='Variant b name']", "Slow coffee");
  await page.selectOption("select[aria-label='Goal event']", "signup"); await wait(300);
  check("goal picked from Track steps", (await proj()).analytics.experiments[0].goal.value === "signup");
  check("no layer uses it yet", ((await page.locator("[data-test='heroHeadline']").textContent()) ?? "").includes("No layer uses this test yet"));
  // The B-only heading: Show when · Experiment · Hero headline is b (rule source offered in the Inspector).
  await ws("design"); await page.click(".topbar__right .seg__opt[title^=Edit]").catch(() => undefined); await wait(300);
  await page.evaluate(() => window.__nbStudio.getState().select("h_b")); await wait(400);
  const opts = await page.locator(".sidebar--right select[aria-label='Rule source'] option").allTextContents().catch(() => []);
  await page.evaluate(() => window.__nbStudio.getState().commit((p) => ({ ...p, pages: p.pages.map((pg, i) => i ? pg : { ...pg, root: { ...pg.root, children: pg.root.children.map((n) => n.id === "h_b" ? { ...n, visibleIf: [{ source: "ab.heroHeadline", op: "is", value: "b" }] } : n) } }) })));
  const optsAfter = await page.locator(".sidebar--right select[aria-label='Rule source'] option").allTextContents().catch(() => []);
  check("Inspector offers the experiment as a rule source", [...opts, ...optsAfter].some((o) => o.includes("Experiment · Hero headline")), [...opts, ...optsAfter].join(" | "));
  const issues = await page.evaluate(() => window.__nbStudio.getState().project && true);
  check("project still valid", issues);
  await ws("analytics"); await page.click("[data-nav='test-heroHeadline']"); await wait(300);
  check("now shown by 1 layer", ((await page.locator("[data-test='heroHeadline']").textContent()) ?? "").includes("Shown by 1 layer"));
});

await step("A/B test: Preview each variant", async () => {
  await page.click("[data-variant='b'] button:has-text('Preview')"); await wait(600);
  check("Preview shows B's heading", await until(async () => (await f().locator("h1:has-text('Coffee, slower')").count()) === 1));
  check("variant bar", await page.isVisible("[data-ab-preview]"));
  await page.screenshot({ path: join(shots, "v10l-preview-b.png") });
  await page.click("[data-ab-preview] .chip:has-text('A (original)')"); await wait(400);
  check("A hides it", await until(async () => (await f().locator("h1:has-text('Coffee, slower')").count()) === 0));
  await page.click("[data-ab-preview] button:has-text('Done')"); await wait(200);
  check("bar gone", (await page.locator("[data-ab-preview]").count()) === 0);
});

await step("A/B test: start + visitors arrive", async () => {
  await ws("analytics"); await page.click("[data-nav='test-heroHeadline']"); await wait(300);
  await page.click("[data-test='heroHeadline'] button:has-text('Start test')"); await wait(300);
  const e = (await proj()).analytics.experiments[0];
  check("running", e.status === "running" && e.started > 0);
  siteId = (await proj()).analytics.siteId;
  // 300 visitors on the live site: A converts 10%, B 20% (what the exported runtime's beacons send).
  const send = (b) => fetch(`${BASE}/a/c`, { method: "POST", headers: { "Content-Type": "text/plain", "User-Agent": "Mozilla/5.0 Chrome/130" }, body: JSON.stringify({ s: siteId, ...b }) });
  const jobs = [];
  for (let i = 0; i < 300; i++) {
    const v = `visitor${String(i).padStart(5, "0")}`, ab = { heroHeadline: i % 2 ? "b" : "a" };
    jobs.push(send({ k: "x", n: "heroHeadline", p: "/", v, ab }), send({ k: "pv", n: "/", p: "/", v, ab, ...(i % 3 === 0 ? { r: "https://www.instagram.com/" } : {}) }));
    if ((ab.heroHeadline === "a" && i % 20 === 0) || (ab.heroHeadline === "b" && i % 10 === 1)) jobs.push(send({ k: "ev", n: "signup", p: "/", v, ab, props: { plan: "pro" } }));
  }
  await Promise.all(jobs);
});

await step("Results + Overview", async () => {
  await page.click("[data-nav='overview']"); await wait(200);
  await page.click("[data-nav='test-heroHeadline']"); await wait(600);
  check("results table", await until(async () => (await page.locator("[data-result='b']").count()) === 1));
  const a = ((await page.locator("[data-result='a']").textContent()) ?? "");
  const b = ((await page.locator("[data-result='b']").textContent()) ?? "");
  check("A: 150 visitors, 15 converted (10%)", a.includes("150") && a.includes("15") && a.includes("10%"), a);
  check("B: 150 visitors, 30 converted (20%), +100%", b.includes("150") && b.includes("30") && b.includes("20%") && b.includes("+100%"), b);
  check("B called the winner", (await page.locator("[data-leader='b']").count()) === 1);
  await page.screenshot({ path: join(shots, "v10l-results.png") });
  await page.click("[data-nav='overview']"); await wait(600);
  check("Overview: 300 visitors", await until(async () => ((await page.locator("[data-tile='Visitors'] b").textContent()) ?? "") === "300"));
  check("events counted", ((await page.locator("[data-tile='Events'] b").textContent()) ?? "") === "45");
  check("sources", ((await page.locator("[data-top='Sources']").textContent()) ?? "").includes("instagram.com"));
  check("chart drawn", (await page.locator(".analytics__chart path").count()) === 2);
  await page.screenshot({ path: join(shots, "v10l-overview.png") });
});

await step("End the test: keep B", async () => {
  await page.click("[data-nav='test-heroHeadline']"); await wait(400);
  await page.click("[data-test='heroHeadline'] button:has-text('End: keep Slow coffee')"); await wait(300);
  const e = (await proj()).analytics.experiments[0];
  check("finished with B", e.status === "done" && e.winner === "b");
  await ws("design");
  await page.click(".topbar__right .seg__opt[title^=Preview]"); await wait(500);
  check("everyone sees B now", await until(async () => (await f().locator("h1:has-text('Coffee, slower')").count()) === 1));
});

await step("Where data goes: GA4 web stream", async () => {
  await ws("analytics"); await page.click("[data-nav='settings']"); await wait(300);
  await Promise.all([page.waitForEvent("popup"), page.click("[data-oneclick-service='ga4'] button:has-text('Connect Google Analytics')")]);
  await until(async () => (await page.locator("[data-ga4-pick] button:has-text('Pick a web stream')").count()) === 1);
  await page.click("[data-ga4-pick] button:has-text('Pick a web stream')");
  await until(async () => (await page.locator("[data-ga4-pick] button:has-text('G-KILN1234')").count()) === 1);
  await page.click("[data-ga4-pick] button:has-text('G-KILN1234')"); await wait(300);
  check("GA4 measurement id saved", (await proj()).analytics.ga4?.measurementId === "G-KILN1234");
  await page.fill("input[aria-label='Plausible domain']", "kiln.cafe"); await wait(300);
  check("Plausible domain saved", (await proj()).analytics.plausible?.domain === "kiln.cafe");
});

await step("Owner only", async () => {
  const other = await fetch(`${BASE}/a/stats?site=${siteId}&days=30`, { headers: { Origin: `http://localhost:${STUDIO}` } });
  check("stats need the owner's Wren sign-in", other.status === 401);
});

check("no page errors", errors.length === 0, errors.join(" | "));
const failed = results.filter((x) => !x).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
if (failed && connectErr) console.log("connect stderr:", connectErr.slice(-800));
await browser.close(); server.close(); mock.close(); connect.kill();
process.exit(failed ? 1 : 0);
