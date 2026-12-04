// v1.3a sharing: the owner invites an editor + a viewer by email (Share sheet); they see it under "Shared with you",
// the editor's changes reach the owner's copy through Wren Cloud, the viewer gets a read-only project; removing
// someone takes it away. Against a real Wren Connect with three Wren accounts.
import { createRequire } from "node:module";
import http from "node:http";
import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { readFileSync, mkdirSync, rmSync } from "node:fs";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const html = readFileSync(process.argv[2]);
const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
const STUDIO = 4412, CONNECT = 7941, MOCK = 7942;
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
rmSync("/tmp/wren-v13a-e2e", { recursive: true, force: true });
const connect = spawn(process.execPath, [new URL("../apps/connect/dist/wren-connect.mjs", import.meta.url).pathname], {
  cwd: "/tmp", stdio: ["ignore", "ignore", "pipe"],
  env: { PATH: process.env.PATH, PORT: String(CONNECT), HOST: "127.0.0.1", PUBLIC_URL: BASE, WREN_ENV_FILE: "/nonexistent/.env", AUTO_UPDATE: "0", DATA_DIR: "/tmp/wren-v13a-e2e",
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
let pid = "";
await step("owner shares by email", async () => {
  await own.click(".tpl--blank"); await own.waitForTimeout(1200);
  pid = await own.evaluate(() => window.__nbStudio.getState().project.id);
  await own.evaluate(() => window.__nbStudio.getState().commit((p) => ({ ...p, name: "Kiln shop" })));
  await own.click("button[title='Share with people']"); await own.waitForTimeout(300);
  check("Share sheet shows the owner", await until(async () => (await own.locator("[data-member='owner']").textContent()).includes("Dhyanam Shah (you)")));
  check("the project went up to Wren Cloud first", (await api("own", "/projects")).projects.some((p) => p.id === pid));
  await own.fill("input[aria-label='Email to invite']", "Ed@osian.tech");
  await own.locator("[data-share] button", { hasText: "Invite" }).click();
  check("editor invited", await until(async () => (await own.locator("[data-member='ed@osian.tech']").count()) === 1));
  await own.fill("input[aria-label='Email to invite']", "vi@osian.tech");
  await own.selectOption("select[aria-label='Role for the invite']", "viewer").catch(async () => { await own.locator("[aria-label='Role for the invite']").click(); await own.locator("text=Can view").last().click(); });
  await own.locator("[data-share] button", { hasText: "Invite" }).click();
  check("viewer invited", await until(async () => (await own.locator("[data-member='vi@osian.tech']").count()) === 1));
  await own.fill("input[aria-label='Email to invite']", "later@osian.tech");
  await own.locator("[data-share] button", { hasText: "Invite" }).click();
  check("someone without a Wren account yet shows as invited", await until(async () => ((await own.locator("[data-member='later@osian.tech']").textContent()) ?? "").includes("invited, not signed in yet")));
  const m = await api("own", `/projects/${pid}/members`);
  check("roles on the server", m.members.map((x) => `${x.email}:${x.role}`).join(",") === "ed@osian.tech:editor,vi@osian.tech:viewer,later@osian.tech:viewer", JSON.stringify(m.members.map((x) => x.role)));
  await own.screenshot({ path: `${shots}/share.png` });
  await own.keyboard.press("Escape");
});

const ed = await pageFor("ed");
await step("editor opens it from Shared with you + edits", async () => {
  check("Shared with you lists it", await until(async () => ((await ed.locator(`[data-shared-project='${pid}']`).textContent()) ?? "").includes("Dhyanam Shah · can edit")));
  await ed.click(`[data-shared-project='${pid}']`); await ed.waitForTimeout(1200);
  check("it opens", (await ed.evaluate(() => window.__nbStudio.getState().project?.name)) === "Kiln shop");
  check("editors aren't view only", (await ed.locator("[data-view-only]").count()) === 0);
  const ok = await ed.evaluate(() => window.__nbStudio.getState().commit((p) => ({ ...p, name: "Kiln shop by Ed" })));
  check("editor can change it", ok === true);
  check("the change reaches Wren Cloud (owner's copy)", await until(async () => (await api("own", `/projects/${pid}`)).name === "Kiln shop by Ed"));
});

const vi = await pageFor("vi");
await step("viewer gets a read-only copy", async () => {
  check("Shared with you says can view", await until(async () => ((await vi.locator(`[data-shared-project='${pid}']`).textContent()) ?? "").includes("can view")));
  await vi.click(`[data-shared-project='${pid}']`); await vi.waitForTimeout(1200);
  check("opens with the editor's change", (await vi.evaluate(() => window.__nbStudio.getState().project?.name)) === "Kiln shop by Ed");
  check("View only badge", await vi.locator("[data-view-only]").isVisible());
  const ok = await vi.evaluate(() => window.__nbStudio.getState().commit((p) => ({ ...p, name: "hacked" })));
  check("edits are refused", ok === false && (await vi.evaluate(() => window.__nbStudio.getState().project?.name)) === "Kiln shop by Ed");
  const put = await fetch(`${BASE}/account/shared/${acc.own.user.id}/${pid}`, { method: "PUT", headers: acc.vi.H, body: JSON.stringify({ name: "hacked", data: { id: pid, pages: [] }, base: 99 }) });
  check("…and the server refuses a viewer's save too", put.status === 403, put.status);
  await vi.screenshot({ path: `${shots}/view-only.png` });
});

await step("strangers + removal", async () => {
  const s = await fetch(`${BASE}/account/shared/${acc.own.user.id}/${pid}`, { headers: { Authorization: "Bearer nope" } });
  check("no session: no access", s.status === 401);
  await own.click("button[title='Share with people']"); await own.waitForTimeout(500);
  await own.locator("[data-member='ed@osian.tech'] button[title='Remove ed@osian.tech']").click();
  check("owner removes the editor", await until(async () => (await own.locator("[data-member='ed@osian.tech']").count()) === 0));
  const after = await fetch(`${BASE}/account/shared/${acc.own.user.id}/${pid}`, { headers: acc.ed.H });
  check("the editor can't read it any more", after.status === 404, after.status);
});

check("no page errors", errors.length === 0, errors.join(" | "));
console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
await browser.close(); server.close(); mock.close(); connect.kill();
process.exit(results.every(Boolean) ? 0 : 1);
