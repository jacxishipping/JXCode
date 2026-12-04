// v1.3b live multiplayer: owner + editor in the same project see each other (top bar + selections) and each
// other's edits as they happen; a viewer watches but can't send edits; someone joining late gets the live state.
import { createRequire } from "node:module";
import http from "node:http";
import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { readFileSync, mkdirSync, rmSync } from "node:fs";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const html = readFileSync(process.argv[2]);
const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
const STUDIO = 4413, CONNECT = 7943, MOCK = 7944;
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
rmSync("/tmp/wren-v13b-e2e", { recursive: true, force: true });
const connect = spawn(process.execPath, [new URL("../apps/connect/dist/wren-connect.mjs", import.meta.url).pathname], {
  cwd: "/tmp", stdio: ["ignore", "ignore", "pipe"],
  env: { PATH: process.env.PATH, PORT: String(CONNECT), HOST: "127.0.0.1", PUBLIC_URL: BASE, WREN_ENV_FILE: "/nonexistent/.env", AUTO_UPDATE: "0", DATA_DIR: "/tmp/wren-v13b-e2e",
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
const name = (pg) => pg.evaluate(() => window.__nbStudio.getState().project?.name);
await step("setup: owner shares with an editor + viewer", async () => {
  await own.click(".tpl--meridian"); await own.waitForTimeout(1500);
  pid = await own.evaluate(() => window.__nbStudio.getState().project.id);
  await own.click("button[title='Share with people']");
  await until(async () => (await own.locator("[data-member='owner']").count()) === 1);
  await api("own", `/projects/${pid}/members`, { method: "POST", body: JSON.stringify({ email: "ed@osian.tech", role: "editor" }) });
  await api("own", `/projects/${pid}/members`, { method: "POST", body: JSON.stringify({ email: "vi@osian.tech", role: "viewer" }) });
  await own.keyboard.press("Escape");
  check("project is in Wren Cloud", (await api("own", "/projects")).projects.some((p) => p.id === pid));
});
const ed = await pageFor("ed");
await step("both in the room", async () => {
  await until(async () => (await ed.locator(`[data-shared-project='${pid}']`).count()) === 1);
  await ed.click(`[data-shared-project='${pid}']`); await ed.waitForTimeout(1500);
  check("owner sees Ed in the top bar", await until(async () => (await own.locator("[data-peer='ed@osian.tech']").count()) === 1));
  check("Ed sees the owner", await until(async () => (await ed.locator("[data-peer='dhyanam@osian.tech']").count()) === 1));
});
await step("live edits both ways", async () => {
  await own.evaluate(() => window.__nbStudio.getState().commit((p) => ({ ...p, name: "Meridian live" })));
  check("owner's rename shows up for Ed right away", await until(async () => (await name(ed)) === "Meridian live", 4000));
  // Ed edits a heading's text on the first page; the owner sees it.
  const tid = await ed.evaluate(() => { const st = window.__nbStudio.getState(); const find = (n) => (n.type === "element.text" || n.type === "element.heading") ? n : (n.children ?? []).map(find).find(Boolean); const n = find(st.project.pages[0].root); st.commit((p) => { const walk = (x) => x.id === n.id ? { ...x, props: { ...x.props, text: "Edited by Ed" } } : { ...x, children: (x.children ?? []).map(walk) }; return { ...p, pages: p.pages.map((pg, i) => i === 0 ? { ...pg, root: walk(pg.root) } : pg) }; }); return n.id; });
  const textOn = (pg) => pg.evaluate((id) => { const f = (n) => n.id === id ? n : (n.children ?? []).map(f).find(Boolean); return f(window.__nbStudio.getState().project.pages[0].root)?.props.text; }, tid);
  check("Ed's text edit shows up for the owner", await until(async () => (await textOn(own)) === "Edited by Ed", 4000));
  check("…on the owner's canvas too", await until(async () => ((await own.frameLocator("iframe[title=Canvas]").first().locator(`[data-nid='${tid}']`).textContent()) ?? "").includes("Edited by Ed"), 4000));
  // Same moment, different layers: both survive.
  await Promise.all([
    own.evaluate(() => window.__nbStudio.getState().commit((p) => ({ ...p, seo: { ...(p.seo ?? {}), title: "Owner title" } }))),
    ed.evaluate(() => window.__nbStudio.getState().commit((p) => ({ ...p, pages: p.pages.map((pg, i) => i === 1 ? { ...pg, name: "Ed page" } : pg) }))),
  ]);
  await own.waitForTimeout(800);
  const both = async (pg) => pg.evaluate(() => { const p = window.__nbStudio.getState().project; return `${p.seo?.title}|${p.pages[1]?.name}`; });
  check("simultaneous edits to different things both land on both sides", await until(async () => (await both(own)) === "Owner title|Ed page" && (await both(ed)) === "Owner title|Ed page", 5000), `${await both(own)} / ${await both(ed)}`);
  check("live edits don't add undo steps for the other person", await own.evaluate(() => window.__nbStudio.getState().past.every((p) => p.pages[1]?.name !== "Ed page")));
});
await step("selections", async () => {
  const sid = await ed.evaluate(() => { const st = window.__nbStudio.getState(); const id = st.project.pages[0].root.children[0].id; st.select?.(id) ?? window.__nbStudio.setState({ selectedId: id }); return id; });
  const f = own.frameLocator("iframe[title=Canvas]").first();
  check("owner sees Ed's selection outlined in Ed's colour", await until(async () => (await f.locator(`[data-nid='${sid}'].nb-peer`).count()) === 1, 4000));
  check("…with Ed's name", await until(async () => ((await f.locator(".nb-peer-tag").first().textContent()) ?? "") === "Ed", 2000));
  await own.screenshot({ path: `${shots}/live.png` });
});
const vi = await pageFor("vi");
await step("viewer watches; late joiner gets the live state", async () => {
  await own.evaluate(() => window.__nbStudio.getState().commit((p) => ({ ...p, name: "Unsaved yet" })));
  await until(async () => (await vi.locator(`[data-shared-project='${pid}']`).count()) === 1);
  await vi.click(`[data-shared-project='${pid}']`);
  check("the viewer joins and gets edits made moments ago", await until(async () => (await name(vi)) === "Unsaved yet", 6000), await name(vi));
  check("the others see the viewer", await until(async () => (await own.locator("[data-peer='vi@osian.tech']").count()) === 1));
  const r = await fetch(`${BASE}/account/collab/${acc.own.user.id}/${pid}`, { method: "POST", headers: acc.vi.H, body: JSON.stringify({ client: "x".repeat(12), type: "ops", ops: [{ p: ["name"], v: "hacked" }] }) });
  check("a viewer can't push edits into the room", r.status === 403 || r.status === 409, r.status);
  await own.evaluate(() => window.__nbStudio.getState().commit((p) => ({ ...p, name: "Final name" })));
  check("…but sees the owner's edits live", await until(async () => (await name(vi)) === "Final name", 4000));
  const strangers = await fetch(`${BASE}/account/collab/${acc.own.user.id}/${pid}/events?client=abcdefgh1234`, { headers: { Authorization: "Bearer nope" } });
  check("no session: no room", strangers.status === 401, strangers.status);
});
await step("leaving", async () => {
  await ed.evaluate(() => { const st = window.__nbStudio.getState(); (st.goHome ?? st.close ?? (() => window.__nbStudio.setState({ screen: "home" })))(); });
  await ed.evaluate(() => window.__nbStudio.setState({ screen: "home" }));
  check("closing the project leaves the room", await until(async () => (await own.locator("[data-peer='ed@osian.tech']").count()) === 0, 5000));
  check("everyone ended on the same project", (await name(own)) === "Final name");
});

check("no page errors", errors.length === 0, errors.join(" | "));
console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
await browser.close(); server.close(); mock.close(); connect.kill();
process.exit(results.every(Boolean) ? 0 : 1);
