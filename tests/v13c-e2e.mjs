// v1.3c comments: pinned to a layer from the Comments sheet, shown as a pin on the canvas, live for everyone in the
// project; viewers can comment + reply (and only that); @mentions; resolve; exports leave comments out.
import { createRequire } from "node:module";
import http from "node:http";
import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { readFileSync, mkdirSync, rmSync } from "node:fs";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const html = readFileSync(process.argv[2]);
const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
const STUDIO = 4414, CONNECT = 7945, MOCK = 7946;
const BASE = `http://127.0.0.1:${CONNECT}`, M = `http://127.0.0.1:${MOCK}`;
const PEOPLE = { own: { sub: "u-own", email: "dhyanam@osian.tech", name: "Dhyanam Shah" }, ed: { sub: "u-ed", email: "ed@osian.tech", name: "Ed Editor" }, vi: { sub: "u-vi", email: "vi@osian.tech", name: "Vi Viewer" } };
let next = "own";
const readBody = (req) => new Promise((r) => { let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => r(b)); });
const mock = http.createServer(async (req, res) => {
  const u = new URL(req.url ?? "/", M);
  const out = (s, j) => { res.writeHead(s, { "Content-Type": "application/json" }); res.end(JSON.stringify(j)); };
  if (u.pathname === "/google/authorize") { const b = new URL(u.searchParams.get("redirect_uri")); b.searchParams.set("code", `code-${next}`); b.searchParams.set("state", u.searchParams.get("state")); res.writeHead(302, { Location: b.toString() }); return res.end(); }
  if (u.pathname === "/google/token") { const b = new URLSearchParams(await readBody(req)); return out(200, { access_token: `tok-${String(b.get("code")).slice(5)}`, expires_in: 3600 }); }
  if (u.pathname === "/google/userinfo") { const who = PEOPLE[String(req.headers.authorization).replace("Bearer tok-", "")]; return out(200, { ...who, email_verified: true }); }
  out(404, {});
}).listen(MOCK, "127.0.0.1");
const server = http.createServer((q, r) => { r.writeHead(200, { "content-type": "text/html" }); r.end(html); }).listen(STUDIO);
rmSync("/tmp/wren-v13c-e2e", { recursive: true, force: true });
const connect = spawn(process.execPath, [new URL("../apps/connect/dist/wren-connect.mjs", import.meta.url).pathname], {
  cwd: "/tmp", stdio: ["ignore", "ignore", "pipe"],
  env: { PATH: process.env.PATH, PORT: String(CONNECT), HOST: "127.0.0.1", PUBLIC_URL: BASE, WREN_ENV_FILE: "/nonexistent/.env", AUTO_UPDATE: "0", DATA_DIR: "/tmp/wren-v13c-e2e",
    WREN_OAUTH_GOOGLE_VERIFIED: "1", WREN_OAUTH_GOOGLE_CLIENT_ID: "g-id", WREN_OAUTH_GOOGLE_CLIENT_SECRET: "g-secret", WREN_OAUTH_GOOGLE_AUTHORIZE_URL: `${M}/google/authorize`, WREN_OAUTH_GOOGLE_TOKEN_URL: `${M}/google/token`, WREN_ACCOUNT_USERINFO_URL: `${M}/google/userinfo`, ALLOWED_ORIGINS: `http://localhost:${STUDIO}` },
});
let connectErr = ""; connect.stderr.on("data", (d) => (connectErr += d));
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${BASE}/health`)).ok) break; } catch { /* booting */ } await new Promise((r) => setTimeout(r, 50)); }
async function signIn(who) {
  next = who;
  const verifier = randomBytes(32).toString("base64url"), challenge = createHash("sha256").update(verifier).digest("base64url"), state = randomBytes(18).toString("base64url");
  const go = await fetch(`${BASE}/oauth/start?origin=http%3A%2F%2Flocalhost%3A${STUDIO}&provider=google&state=${state}&challenge=${challenge}&purpose=account`, { redirect: "manual" });
  const auth = await fetch(go.headers.get("location"), { redirect: "manual" });
  const code = new URL(auth.headers.get("location")).searchParams.get("code");
  const s = await (await fetch(`${BASE}/account/session`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ provider: "google", state, code, verifier }) })).json();
  const H = { Authorization: `Bearer ${s.session}`, "Content-Type": "application/json" };
  const prof = await (await fetch(`${BASE}/account/profile`, { method: "PUT", headers: H, body: JSON.stringify({ name: PEOPLE[who].name, username: who + "x", role: "creator", goals: ["website"], experience: "pro", country: "IN", bio: "", photo: "" }) })).json();
  return { session: s.session, user: prof.user, H };
}
const acc = { own: await signIn("own"), ed: await signIn("ed"), vi: await signIn("vi") };

const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome" });
const results = []; const check = (n, ok, d = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${n}${d ? " :: " + String(d).slice(0, 300) : ""}`); };
const step = async (name, fn) => { try { await fn(); } catch (e) { check(`${name} (step crashed)`, false, String(e.message).split("\n").slice(0, 3).join(" / ")); } };
const errors = [];
async function pageFor(who) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addInitScript(([base, s, user]) => {
    localStorage.setItem("nb.connectServer", JSON.stringify({ url: base, relayKey: "" }));
    localStorage.setItem("nb.account", JSON.stringify({ session: s, user, base }));
  }, [BASE, acc[who].session, acc[who].user]);
  await ctx.route(/picsum|wren\.osian\.tech|fonts\.googleapis|fonts\.gstatic/, (r) => r.fulfill({ status: 200, contentType: "text/css", body: "/* stub */" }));
  const page = await ctx.newPage(); page.setDefaultTimeout(10000);
  page.on("pageerror", (e) => errors.push(`${who}: ${e.message}`));
  await page.goto(`http://localhost:${STUDIO}/`); await page.waitForTimeout(600);
  return page;
}
const until = async (fn, ms = 12000) => { for (let t = 0; t < ms; t += 200) { try { if (await fn()) return true; } catch { /* not yet */ } await new Promise((r) => setTimeout(r, 200)); } return false; };
const api = (who, path, init = {}) => fetch(`${BASE}/account${path}`, { ...init, headers: acc[who].H }).then((r) => r.json());



const own = await pageFor("own");
let pid = "", nid = "";
const comments = (pg) => pg.evaluate(() => window.__nbStudio.getState().project?.comments ?? []);
const canvas = (pg) => pg.frameLocator("iframe[title=Canvas]").first();
await step("setup", async () => {
  await own.click(".tpl--meridian"); await own.waitForTimeout(1500);
  pid = await own.evaluate(() => window.__nbStudio.getState().project.id);
  await own.click("button[title='Share with people']");
  await until(async () => (await own.locator("[data-member='owner']").count()) === 1);
  await api("own", `/projects/${pid}/members`, { method: "POST", body: JSON.stringify({ email: "vi@osian.tech", role: "viewer" }) });
  await own.keyboard.press("Escape");
});
const vi = await pageFor("vi");
await step("viewer joins", async () => {
  await until(async () => (await vi.locator(`[data-shared-project='${pid}']`).count()) === 1);
  await vi.click(`[data-shared-project='${pid}']`); await vi.waitForTimeout(1200);
  check("in the room together", await until(async () => (await own.locator("[data-peer='vi@osian.tech']").count()) === 1));
});
await step("owner comments on a layer", async () => {
  nid = await own.evaluate(() => { const st = window.__nbStudio.getState(); const id = st.project.pages[0].root.children[1]?.id ?? st.project.pages[0].root.children[0].id; window.__nbStudio.setState({ selectedId: id }); return id; });
  await own.click("button[title='Comments']"); await own.waitForTimeout(300);
  check("composer says what it's pinned to", ((await own.locator(".cmts__new .hint").textContent()) ?? "").startsWith("On "), await own.locator(".cmts__new .hint").textContent());
  await own.fill("textarea[aria-label='New comment']", "Can we make this warmer? @vi@osian.tech");
  await own.locator("[data-comments] button", { hasText: "Comment" }).click();
  const c = await comments(own);
  check("thread saved on the layer with author + mention", c.length === 1 && c[0].node === nid && c[0].author.name === "Dhyanam Shah" && c[0].mentions?.[0] === "vi@osian.tech", JSON.stringify(c[0] ?? {}).slice(0, 200));
  check("top bar badge counts open threads", ((await own.locator("button[title='Comments'] .icon-btn__badge").textContent()) ?? "") === "1");
  await own.evaluate(() => window.__nbStudio.getState().setSheet(null)); await own.waitForTimeout(400);
  check("a pin on the canvas", await until(async () => (await canvas(own).locator(`.nb-cpin[data-pin='${nid}']`).count()) === 1));
  await own.screenshot({ path: `${shots}/pin.png` });
});
await step("viewer sees it live + replies", async () => {
  check("the viewer gets the thread live", await until(async () => (await comments(vi)).length === 1, 5000));
  check("…and the pin", await until(async () => (await canvas(vi).locator(`.nb-cpin[data-pin='${nid}']`).count()) === 1, 4000));
  await canvas(vi).locator(`.nb-cpin[data-pin='${nid}']`).click();
  check("the pin opens the thread", await until(async () => (await vi.locator(".cmt.is-focus").count()) === 1));
  check("…which says it mentions them", (await vi.locator(".cmt.is-focus .pill", { hasText: "Mentions you" }).count()) === 1);
  await vi.fill("input[aria-label='Reply to Dhyanam Shah']", "Agreed, peach maybe");
  await vi.locator(".cmt.is-focus input").press("Enter");
  check("viewer's reply lands on their side", await until(async () => (await comments(vi))[0]?.replies?.length === 1));
  check("…and reaches the owner live", await until(async () => (await comments(own))[0]?.replies?.[0]?.text === "Agreed, peach maybe", 5000));
  const ok = await vi.evaluate(() => window.__nbStudio.getState().commit((p) => ({ ...p, name: "hacked" })));
  check("viewers still can't change anything else", ok === false);
  check("the viewer's reply is saved to Wren Cloud", await until(async () => (await api("own", `/projects/${pid}`)).data?.comments?.[0]?.replies?.length === 1, 9000));
  await vi.screenshot({ path: `${shots}/thread.png` });
});
await step("resolve + export", async () => {
  if (!(await own.locator("[data-comments]").isVisible())) await own.click("button[title='Comments']");
  await own.waitForTimeout(300);
  await own.locator(`[data-thread] button`, { hasText: "Resolve" }).first().click();
  check("resolving clears it from Open", await until(async () => (await own.locator("[data-thread]").count()) === 0));
  await own.evaluate(() => window.__nbStudio.getState().setSheet(null)); await own.waitForTimeout(400);
  check("…and the pin goes", (await canvas(own).locator(".nb-cpin").count()) === 0);
  check("the viewer's pin goes too", await until(async () => (await canvas(vi).locator(".nb-cpin").count()) === 0, 4000));
  const files = await own.evaluate(() => { const p = window.__nbStudio.getState().project; return window.__wrenCodeFilesFor(p).files ?? {}; });
  const pj = files["builder.project.json"] ?? "";
  check("exports leave comments out", pj.length > 100 && !pj.includes("warmer") && !pj.includes("\"comments\""), pj.length);
});

check("no page errors", errors.length === 0, errors.join(" | "));
console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
await browser.close(); server.close(); mock.close(); connect.kill();
process.exit(results.every(Boolean) ? 0 : 1);
