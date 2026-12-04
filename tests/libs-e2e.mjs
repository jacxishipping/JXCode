// v2.5f shared libraries across devices + a team (built on the v1.0g harness).
// v1.0g Wren accounts + Wren Cloud: sign in to Wren with Google (mock Google behind a real Wren Connect), a project
// and its uploaded image go to Wren Cloud, a second "device" (fresh browser context) signs in and opens it, edits on
// both sides keep the other copy as a version, delete on Home deletes in the cloud, delete account erases it all.
import { createRequire } from "node:module";
import http from "node:http";
import { spawn } from "node:child_process";
import { readFileSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const html = readFileSync(process.argv[2]);
const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
const STUDIO = 4243, CONNECT = 7935, MOCK = 7936;
const BASE = `http://127.0.0.1:${CONNECT}`, M = `http://127.0.0.1:${MOCK}`;
// 1x1 PNG
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

let who = { sub: "g-ada", email: "ada@example.com", name: "Ada" };
const readBody = (req) => new Promise((r) => { let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => r(b)); });
const mock = http.createServer(async (req, res) => {
  const u = new URL(req.url ?? "/", M);
  const out = (s, j) => { res.writeHead(s, { "Content-Type": "application/json" }); res.end(JSON.stringify(j)); };
  if (u.pathname === "/google/authorize") { const b = new URL(u.searchParams.get("redirect_uri")); b.searchParams.set("code", "g-code"); b.searchParams.set("state", u.searchParams.get("state")); res.writeHead(302, { Location: b.toString() }); return res.end(); }
  if (u.pathname === "/google/token") { await readBody(req); return out(200, { access_token: "ya29.SECRET", refresh_token: "1//SECRET", expires_in: 3600, id_token: "x" }); }
  if (u.pathname === "/google/userinfo") return req.headers.authorization === "Bearer ya29.SECRET" ? out(200, { ...who, email_verified: true }) : out(401, {});
  out(404, {});
}).listen(MOCK, "127.0.0.1");
const server = http.createServer((q, r) => { r.writeHead(200, { "content-type": "text/html" }); r.end(html); }).listen(STUDIO);
rmSync("/tmp/wren-libs-e2e", { recursive: true, force: true });
const connect = spawn(process.execPath, [new URL("../apps/connect/dist/wren-connect.mjs", import.meta.url).pathname], {
  cwd: "/tmp", stdio: ["ignore", "ignore", "pipe"],
  env: { PATH: process.env.PATH, PORT: String(CONNECT), HOST: "127.0.0.1", PUBLIC_URL: BASE, WREN_ENV_FILE: "/nonexistent/.env", AUTO_UPDATE: "0", DATA_DIR: "/tmp/wren-libs-e2e",
    WREN_OAUTH_GOOGLE_CLIENT_ID: "g-id", WREN_OAUTH_GOOGLE_CLIENT_SECRET: "g-secret", WREN_OAUTH_GOOGLE_AUTHORIZE_URL: `${M}/google/authorize`, WREN_OAUTH_GOOGLE_TOKEN_URL: `${M}/google/token`, WREN_ACCOUNT_USERINFO_URL: `${M}/google/userinfo` },
});
let connectErr = ""; connect.stderr.on("data", (d) => (connectErr += d));
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${BASE}/health`)).ok) break; } catch { /* booting */ } await new Promise((r) => setTimeout(r, 50)); }

const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome" });
const results = []; const check = (n, ok, d = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${n}${d ? " :: " + d : ""}`); };
const errors = [];
async function device(name) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.route(/picsum|wren\.osian\.tech\/starter|fonts\.googleapis|fonts\.gstatic/, (r) => r.fulfill({ status: 200, contentType: "text/css", body: "/* stub */" }));
  const page = await ctx.newPage(); page.setDefaultTimeout(8000);
  page.on("pageerror", (e) => errors.push(`${name}: ${e.message}`));
  await page.goto(`http://localhost:${STUDIO}/`); await page.waitForTimeout(300);
  await page.evaluate((url) => localStorage.setItem("nb.connectServer", JSON.stringify({ url, relayKey: "" })), BASE);
  await page.reload(); await page.waitForTimeout(400);
  return page;
}
const step = async (name, fn) => { try { await fn(); } catch (e) { check(`${name} (step crashed)`, false, String(e.message).split("\n").slice(0, 3).join(" / ")); } };
const until = async (fn, ms = 8000) => { for (let t = 0; t < ms; t += 100) { try { if (await fn()) return true; } catch { /* not yet */ } await new Promise((r) => setTimeout(r, 100)); } return false; };
const session = (page) => page.evaluate(() => JSON.parse(localStorage.getItem("nb.account") || "null")?.session);
const me = async (tok) => fetch(`${BASE}/account/me`, { headers: { Authorization: `Bearer ${tok}` } });
const cloudList = async (tok) => (await (await fetch(`${BASE}/account/projects`, { headers: { Authorization: `Bearer ${tok}` } })).json()).projects;

const signIn = async (page, person) => {
  who = person;
  await page.click(".acct button:has-text('Sign in')"); await page.waitForSelector("[data-auth] button:has-text('Continue with Google')");
  const [popup] = await Promise.all([page.waitForEvent("popup"), page.click("[data-auth] button:has-text('Continue with Google')")]);
  const ok = await until(async () => (await page.locator(".acct__chip").count()) === 1);
  if (await until(async () => (await page.locator("[data-onboarding]").count()) === 1, 3000)) {
    await page.fill("input[aria-label='Username']", person.sub.replace("g-", "") + "x");
    await page.click("[data-onboarding] button:has-text('Continue')");
    await page.click("[role=radio]:has-text('Student')");
    await page.click("[aria-label='What you want to build'] button:has-text('Website')");
    await page.click("[data-onboarding] button:has-text('Continue')");
    await page.click("[data-onboarding] button:has-text('Start building')");
    await until(async () => (await page.locator("[data-onboarding]").count()) === 0);
  }
  return { popup, ok };
};
const S = (pg) => pg.evaluate(() => window.__nbStudio.getState());
const lib = (pg) => pg.evaluate(() => window.__nbStudio.getState().library.map((x) => ({ id: x.id, name: x.name, version: x.version, lib: x.lib, by: x.by })));
const ADA = { sub: "g-ada", email: "ada@example.com", name: "Ada" }, BOB = { sub: "g-bob", email: "bob@example.com", name: "Bob" };
const openAdd = async (pg) => { await pg.evaluate(() => window.__nbStudio.getState().setSheet("add")); await pg.locator("[data-lib-shelf]").waitFor(); };
let A, A2, B, cardId = "";

await step("Ada publishes a component to Personal", async () => {
  A = await device("ada-laptop");
  await signIn(A, ADA);
  await A.click(".tpl--meridian"); await A.waitForTimeout(1200);
  const first = (await S(A)).project.pages[0].root.children.find((n) => n.children?.length).children[0].id;
  await A.evaluate((id) => window.__nbStudio.getState().makeComponent(id), first);
  const comps = (await S(A)).project.components;
  const cmp = comps[comps.length - 1];
  await A.evaluate((id) => window.__nbStudio.getState().publishComponent(id), cmp.id);
  check("in her Personal library on Wren Cloud", await until(async () => (await lib(A)).some((x) => x.lib && x.version === 1)), JSON.stringify(await lib(A)));
  const it = (await lib(A))[0]; cardId = it.id;
  check("the project's copy is linked to it (library, version, fingerprint)", await until(async () => { const c = (await S(A)).project.components.find((c) => c.library?.id === cardId); return c?.library?.version === 1 && !!c.library.lib && !!c.library.hash; }));
});

await step("her second device has it after signing in", async () => {
  A2 = await device("ada-phone");
  await signIn(A2, ADA);
  await A2.click(".tpl--meridian"); await A2.waitForTimeout(1000);
  check("synced to the other device", await until(async () => (await lib(A2)).some((x) => x.id === cardId), 10000), JSON.stringify(await lib(A2)));
  await openAdd(A2);
  check("Add panel shows it under Personal", await until(async () => (await A2.locator("[data-lib-item]").count()) >= 1 && /Personal/.test((await A2.locator("[data-lib-shelf]").textContent()) ?? "")));
});

await step("Ada makes a team library and shares it with Bob", async () => {
  await openAdd(A);
  await A.click("[data-lib-manage]");
  await A.fill("input[aria-label='New team library name']", "Design system");
  await A.click("[data-lib-manager] button:has-text('Create')");
  check("team library created", await until(async () => (await A.locator("[data-lib-row='Design system']").count()) === 1));
  await A.fill("input[aria-label='Email to share with']", "bob@example.com");
  await A.click("[data-lib-row='Design system'] button:has-text('Share')");
  check("Bob is a member who can publish", await until(async () => (await A.locator("[data-lib-member='bob@example.com']").count()) === 1));
  // publish a second component into the team library
  const secs = (await S(A)).project.pages[0].root.children.filter((n) => n.children?.length);
  await A.evaluate((id) => window.__nbStudio.getState().makeComponent(id), secs[1].children[0].id);
  const comps = (await S(A)).project.components; const cmp = comps[comps.length - 1];
  await A.evaluate(() => { const L = window.__wrenLibs; L.setTarget(L.useLibs.getState().libs.find((l) => l.name === "Design system").id); });
  await A.evaluate((id) => window.__nbStudio.getState().publishComponent(id), cmp.id);
  check("published into the team library", await until(async () => (await lib(A)).some((x) => x.lib && x.name === cmp.name && x.id !== cardId), 8000), JSON.stringify(await lib(A)));
});

await step("Bob sees the team library, edits, publishes v2; Ada is offered the update", async () => {
  B = await device("bob");
  await signIn(B, BOB);
  await B.click(".tpl--meridian"); await B.waitForTimeout(1000);
  check("Bob gets the team's component (not Ada's Personal one)", await until(async () => { const l = await lib(B); return l.length === 1 && l[0].id !== cardId; }, 10000), JSON.stringify(await lib(B)));
  const it = (await lib(B))[0];
  await B.evaluate((id) => window.__nbStudio.getState().insertFromLibrary(id), it.id);
  const mine = await until(async () => (await S(B)).project.components.some((c) => c.library?.id === it.id));
  check("inserted in Bob's project", mine);
  const cid = (await S(B)).project.components.find((c) => c.library?.id === it.id).id;
  await B.evaluate((id) => { const st = window.__nbStudio.getState(); st.commit((p) => ({ ...p, components: p.components.map((c) => (c.id === id ? { ...c, name: c.name + " (Bob)" } : c)) })); }, cid);
  await B.evaluate((id) => window.__nbStudio.getState().publishComponent(id), cid);
  check("Bob published v2", await until(async () => (await lib(B))[0]?.version === 2), JSON.stringify(await lib(B)));
  // Ada edits her copy locally, then her library syncs: update offered with Keep mine
  const aCid = (await S(A)).project.components.find((c) => c.library?.id === it.id).id;
  await A.evaluate((id) => { const st = window.__nbStudio.getState(); st.commit((p) => ({ ...p, components: p.components.map((c) => (c.id === id ? { ...c, root: { ...c.root, style: { ...(c.root.style ?? {}), opacity: 0.9 } } } : c)) })); }, aCid);
  await A.evaluate(() => window.dispatchEvent(new Event("focus")));
  check("Ada's device pulls v2", await until(async () => (await lib(A)).some((x) => x.id === it.id && x.version === 2), 8000));
  await openAdd(A);
  const row = A.locator(`[data-lib-item]`, { hasText: "this project has v1, edited" });
  check("Update offered, with Keep mine because she edited it", await until(async () => (await row.count()) === 1 && (await row.locator("button:has-text('Keep mine')").count()) === 1), (await A.locator("[data-lib-shelf]").textContent()) ?? "");
  await row.locator("button:has-text('Keep mine')").click();
  check("Keep mine stops the nudge", await until(async () => (await A.locator("[data-lib-item]", { hasText: "this project has v1" }).count()) === 0));
  check("her edit is still there", (await S(A)).project.components.find((c) => c.id === aCid).root.style?.opacity === 0.9);
  // Ada publishes from her stale v1 → conflict
  await A.evaluate((id) => window.__nbStudio.getState().publishComponent(id), aCid);
  check("publishing on top of Bob's v2 is a conflict", await until(async () => (await A.locator("[data-lib-conflict]").count()) === 1), "");
  await A.click("[data-lib-conflict] button:has-text('Publish anyway')");
  check("Publish anyway makes v3", await until(async () => (await lib(A)).some((x) => x.id === it.id && x.version === 3)));
});

await step("viewer role + removal reaches everyone", async () => {
  // Bob becomes a viewer
  await A.evaluate(async () => { const a = JSON.parse(localStorage.getItem("nb.account")); const libs = (await (await fetch(a.base + "/account/libraries", { headers: { Authorization: `Bearer ${a.session}` } })).json()).libraries; const t = libs.find((l) => l.name === "Design system"); await fetch(`${a.base}/account/libraries/${t.id}/members`, { method: "POST", headers: { Authorization: `Bearer ${a.session}`, "Content-Type": "application/json" }, body: JSON.stringify({ email: "bob@example.com", role: "viewer" }) }); });
  await B.evaluate(() => window.dispatchEvent(new Event("focus"))); await B.waitForTimeout(1200);
  await openAdd(B);
  check("viewers can't remove items", await until(async () => (await B.locator("[data-lib-shelf] .shelf__x").count()) === 0));
  const teamItem = (await lib(A)).find((x) => x.version === 3);
  await A.evaluate((id) => window.__nbStudio.getState().removeFromLibrary(id), teamItem.id);
  await B.evaluate(() => window.dispatchEvent(new Event("focus")));
  check("removed for Bob too", await until(async () => !(await lib(B)).some((x) => x.id === teamItem.id), 8000), JSON.stringify(await lib(B)));
  check("Bob's project keeps its copy", (await S(B)).project.components.some((c) => c.library?.id === teamItem.id));
});

check("no page errors", errors.length === 0, errors.join(" | "));
const failed = results.filter((x) => !x).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
if (failed && connectErr) console.log("connect stderr:", connectErr.slice(-800));
await browser.close(); server.close(); mock.close(); connect.kill();
process.exit(failed ? 1 : 0);
