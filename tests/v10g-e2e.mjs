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
const STUDIO = 4213, CONNECT = 7905, MOCK = 7906;
const BASE = `http://127.0.0.1:${CONNECT}`, M = `http://127.0.0.1:${MOCK}`;
// 1x1 PNG
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

const readBody = (req) => new Promise((r) => { let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => r(b)); });
const mock = http.createServer(async (req, res) => {
  const u = new URL(req.url ?? "/", M);
  const out = (s, j) => { res.writeHead(s, { "Content-Type": "application/json" }); res.end(JSON.stringify(j)); };
  if (u.pathname === "/google/authorize") { const b = new URL(u.searchParams.get("redirect_uri")); b.searchParams.set("code", "g-code"); b.searchParams.set("state", u.searchParams.get("state")); res.writeHead(302, { Location: b.toString() }); return res.end(); }
  if (u.pathname === "/google/token") { await readBody(req); return out(200, { access_token: "ya29.SECRET", refresh_token: "1//SECRET", expires_in: 3600, id_token: "x" }); }
  if (u.pathname === "/google/userinfo") return req.headers.authorization === "Bearer ya29.SECRET" ? out(200, { sub: "g-123", email: "dhyanam@osian.tech", email_verified: true, name: "Dhyanam Shah" }) : out(401, {});
  out(404, {});
}).listen(MOCK, "127.0.0.1");
const server = http.createServer((q, r) => { r.writeHead(200, { "content-type": "text/html" }); r.end(html); }).listen(STUDIO);
rmSync("/tmp/wren-v10g-e2e", { recursive: true, force: true });
const connect = spawn(process.execPath, [new URL("../apps/connect/dist/wren-connect.mjs", import.meta.url).pathname], {
  cwd: "/tmp", stdio: ["ignore", "ignore", "pipe"],
  env: { PATH: process.env.PATH, PORT: String(CONNECT), HOST: "127.0.0.1", PUBLIC_URL: BASE, WREN_ENV_FILE: "/nonexistent/.env", AUTO_UPDATE: "0", DATA_DIR: "/tmp/wren-v10g-e2e",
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
const signIn = async (page) => {
  await page.click(".acct button:has-text('Sign in')"); await page.waitForSelector("[data-auth] button:has-text('Continue with Google')");
  const [popup] = await Promise.all([page.waitForEvent("popup"), page.click("[data-auth] button:has-text('Continue with Google')")]);
  return { popup, ok: await until(async () => (await page.locator(".acct__chip").count()) === 1) };
};
/** The first-sign-in survey (v1.0i). */
const finishSurvey = async (page, username = "dhyanam") => {
  await until(async () => (await page.locator("[data-onboarding]").count()) === 1);
  await page.fill("input[aria-label='Username']", username);
  await page.click("[data-onboarding] button:has-text('Continue')");
  await page.click("[role=radio]:has-text('Student')");
  await page.click("[aria-label='What you want to build'] button:has-text('Website')");
  await page.click("[data-onboarding] button:has-text('Continue')");
  await page.click("[data-onboarding] button:has-text('Start building')");
  return until(async () => (await page.locator("[data-onboarding]").count()) === 0);
};

const A = await device("A");
let tokA = "", projectId = "", assetId = "";

await step("Device A: Sign in to Wren with Google", async () => {
  check("Sign in on Home", (await A.locator(".acct button:has-text('Sign in')").count()) === 1);
  const { popup, ok } = await signIn(A);
  check("a Google window opens", !!popup);
  check("signed in", ok, connectErr.slice(-300));
  tokA = await session(A);
  check("session is a Wren token, no Google token kept", /^ws_/.test(tokA) && !JSON.stringify(await A.evaluate(() => ({ ...localStorage }))).includes("ya29.SECRET"));
  const r = await me(tokA); const j = await r.json(); globalThis.uidA = j.user?.id;
  check("account is Dhyanam", r.ok && j.user.email === "dhyanam@osian.tech" && j.user.name === "Dhyanam Shah", JSON.stringify(j));
  // v1.0i: first sign-in → the welcome survey, which can't be skipped.
  check("welcome survey on first sign-in", await until(async () => (await A.locator("[data-onboarding='1']").count()) === 1));
  check("name filled in from Google", (await A.inputValue("input[aria-label='Full name']")) === "Dhyanam Shah");
  await A.keyboard.press("Escape"); await A.mouse.click(5, 5); await A.waitForTimeout(200);
  check("Escape / clicking outside don't close it", (await A.locator("[data-onboarding]").count()) === 1);
  check("no close button", (await A.locator("[data-onboarding] [aria-label='Close'], [data-onboarding] button:has-text('Skip')").count()) === 0);
  await A.fill("input[aria-label='Username']", "ad");
  check("username rules enforced", await A.locator("[data-onboarding] button:has-text('Continue')").isDisabled());
  await A.fill("input[aria-label='Username']", "dhyanam");
  check("username checked live", await until(async () => (await A.locator("[data-username-state='ok']").count()) === 1));
  await A.setInputFiles("input[aria-label='Profile photo']", { name: "me.png", mimeType: "image/png", buffer: PNG });
  check("photo becomes text (JPEG data URL)", await until(async () => ((await A.locator(".pf-photo img").getAttribute("src")) ?? "").startsWith("data:image/jpeg;base64,")));
  await A.screenshot({ path: join(shots, "v10i-survey-1.png") });
  await A.click("[data-onboarding] button:has-text('Continue')");
  check("step 2 needs a role + a goal", await A.locator("[data-onboarding] button:has-text('Continue')").isDisabled());
  await A.click("[role=radio]:has-text('Student')");
  await A.click("[aria-label='What you want to build'] button:has-text('Mobile app')");
  await A.click("[aria-label='What you want to build'] button:has-text('Website')");
  await A.screenshot({ path: join(shots, "v10i-survey-2.png") });
  await A.click("[data-onboarding] button:has-text('Continue')");
  await A.selectOption("select[aria-label='Country']", "IN");
  await A.fill("textarea[aria-label='About you']", "Building Wren.");
  await A.click("[data-onboarding] button:has-text('Start building')");
  check("survey done", await until(async () => (await A.locator("[data-onboarding]").count()) === 0));
  const prof = (await (await me(tokA)).json()).user;
  check("saved in Wren's database", prof.onboarded && prof.username === "dhyanam" && prof.profile.role === "student" && prof.profile.goals.join() === "mobile-app,website" && prof.profile.country === "IN" && prof.profile.photo.startsWith("data:image/jpeg;base64,"), JSON.stringify({ ...prof, profile: { ...prof.profile, photo: prof.profile.photo.slice(0, 30) } }));
  check("chip shows the photo", ((await A.locator(".acct__chip img").getAttribute("src")) ?? "").startsWith("data:image/jpeg"));
  await A.click(".acct__chip");
  check("menu shows the email + username", ((await A.locator(".acct__menu").textContent()) ?? "").includes("@dhyanam"));
  await A.screenshot({ path: join(shots, "v10g-account.png") });
  await A.click(".acct__menu button:has-text('Your profile')");
  check("profile page", await until(async () => (await A.locator("[data-profile-page]").count()) === 1));
  const page = (await A.locator("[data-profile-page]").textContent()) ?? "";
  check("profile shows name, @username, role, country, bio, goals", ["Dhyanam Shah", "@dhyanam", "Student", "India", "Building Wren.", "Mobile app", "Website"].every((x) => page.includes(x)), page.slice(0, 300));
  await A.click("[data-profile-page] button:has-text('Edit profile')");
  await A.fill("[data-profile-page] textarea[aria-label='About you']", "Making the best builder.");
  await A.click("[data-profile-page] button:has-text('Save')");
  check("edits saved", await until(async () => (await (await me(tokA)).json()).user.profile.bio === "Making the best builder."));
  await A.screenshot({ path: join(shots, "v10i-profile.png") });
  await A.click("[data-profile-page] button:has-text('Projects')");
  await A.waitForTimeout(300);
});

await step("Device A: a project + its image go to Wren Cloud", async () => {
  await A.click(".tpl--blank"); await A.waitForTimeout(1000);
  projectId = await A.evaluate(() => window.__nbStudio.getState().project.id);
  await A.evaluate(() => window.__nbStudio.getState().commit((p) => ({ ...p, name: "Kiln Cafe" })));
  await A.evaluate(() => window.__nbStudio.getState().setLeftTab("assets")); await A.waitForTimeout(300);
  await A.setInputFiles("input[aria-label='Upload files']", { name: "logo.png", mimeType: "image/png", buffer: PNG });
  check("asset added", await until(async () => (await A.evaluate(() => window.__nbStudio.getState().project.assets?.length ?? 0)) === 1));
  assetId = await A.evaluate(() => window.__nbStudio.getState().project.assets[0].id);
  check("project uploaded", await until(async () => (await cloudList(tokA)).some((p) => p.id === projectId && p.name === "Kiln Cafe")), JSON.stringify(await cloudList(tokA)));
  check("image counted in storage", await until(async () => { const u = (await (await me(tokA)).json()).usage; const sz = (await cloudList(tokA)).find((p) => p.id === projectId)?.size ?? 0; return u.bytes >= sz + PNG.length; }), JSON.stringify((await (await me(tokA)).json()).usage));
  const f = await fetch(`${BASE}/account/files/${assetId}`, { headers: { Authorization: `Bearer ${tokA}` } });
  check("image bytes stored", f.ok && Buffer.from(await f.arrayBuffer()).equals(PNG));
  check("other accounts can't read it", (await fetch(`${BASE}/account/files/${assetId}`)).status === 401);
  await A.evaluate(() => window.__nbStudio.getState().goHome()); await A.waitForTimeout(300);
});

const B = await device("B");
let tokB = "";
await step("Device B: sign in, the project is waiting in Wren Cloud", async () => {
  const { ok } = await signIn(B);
  check("signed in on B", ok);
  await B.waitForTimeout(600);
  check("no survey on the second device", (await B.locator("[data-onboarding]").count()) === 0);
  tokB = await session(B);
  check("own session per device", tokB && tokB !== tokA);
  check("listed under In Wren Cloud", await until(async () => (await B.locator(`[data-cloud-project='${projectId}']`).count()) === 1));
  await B.screenshot({ path: join(shots, "v10g-cloud.png") });
  await B.click(`[data-cloud-project='${projectId}']`);
  check("opens in the editor", await until(async () => (await B.evaluate(() => window.__nbStudio.getState().screen)) === "editor"));
  check("same project", (await B.evaluate(() => window.__nbStudio.getState().project.name)) === "Kiln Cafe");
  const has = await B.evaluate(async (id) => new Promise((res) => { const q = indexedDB.open("nb.store.v1", 1); q.onsuccess = () => { const g = q.result.transaction("blobs").objectStore("blobs").get(id); g.onsuccess = () => res(!!g.result && g.result.size); g.onerror = () => res(false); }; q.onerror = () => res(false); }), assetId);
  check("image downloaded on B", has === PNG.length, String(has));
});

await step("Both devices edit: nothing is lost", async () => {
  await B.evaluate(() => window.__nbStudio.getState().commit((p) => ({ ...p, name: "Kiln Cafe (B)" })));
  check("B's edit synced", await until(async () => (await cloudList(tokA)).find((p) => p.id === projectId)?.name === "Kiln Cafe (B)"));
  // A still has the older copy and edits it without syncing first.
  await A.evaluate((id) => { const st = window.__nbStudio.getState(); st.open(st.projects.find((x) => x.id === id)?.project ?? JSON.parse(localStorage.getItem("nb.projects.v1")).find((x) => x.id === id).project); }, projectId);
  await A.waitForTimeout(500);
  // v1.3b: both devices have it open, so B's edit may already have arrived live (then there's nothing to keep).
  const sawB = await A.evaluate(() => window.__nbStudio.getState().project?.name === "Kiln Cafe (B)");
  await A.evaluate(() => window.__nbStudio.getState().commit((p) => ({ ...p, name: "Kiln Cafe (A)" })));
  check("A's edit wins in the cloud", await until(async () => (await cloudList(tokA)).find((p) => p.id === projectId)?.name === "Kiln Cafe (A)"));
  const kept = await A.evaluate(async (id) => new Promise((res) => { const q = indexedDB.open("nb.store.v1", 1); q.onsuccess = () => { const g = q.result.transaction("versions").objectStore("versions").getAll(); g.onsuccess = () => res(g.result.filter((v) => v.projectId === id && /another device/.test(v.label)).map((v) => v.project.name)); }; }), projectId);
  check("B's edit isn't lost: it reached A live, or was kept as a version", sawB || kept.includes("Kiln Cafe (B)"), JSON.stringify({ sawB, kept }));
});

await step("Delete on Home removes the cloud copy", async () => {
  await B.evaluate(() => window.__nbStudio.getState().goHome());
  await B.evaluate((id) => window.__nbStudio.getState().deleteProject(id), projectId);
  check("gone from Wren Cloud", await until(async () => !(await cloudList(tokA)).some((p) => p.id === projectId)));
});

await step("Sign out everywhere + delete account", async () => {
  await A.evaluate(() => window.__nbStudio.getState().goHome()); await A.waitForTimeout(300);
  await A.click(".acct__chip");
  await A.click(".acct__menu button:has-text('Your profile')");
  await A.click(".acct__danger summary");
  await A.fill(".acct__danger input", "dhyanam@osian.tech");
  await A.click(".acct__danger button:has-text('Delete account')");
  check("A is signed out", await until(async () => (await A.locator(".acct button:has-text('Sign in')").count()) === 1));
  check("every session ends", (await me(tokA)).status === 401 && (await me(tokB)).status === 401);
  check("files erased", (await fetch(`${BASE}/account/files/${assetId}`, { headers: { Authorization: `Bearer ${tokA}` } })).status === 401);
  // v2.5d everything goes on this device too: projects (+ branches), agent + connection data; Recent is empty, no count.
  await A.waitForTimeout(800);
  const left = await A.evaluate(() => ({ projects: JSON.parse(localStorage.getItem("nb.projects.v1") || "[]").length, keys: Object.keys(localStorage).filter((k) => /^(nb\.|wren)/.test(k) && k !== "nb.prefs.v1" && k !== "nb.connectServer") }));
  check("this device's projects are gone", left.projects === 0 && (await A.locator(".proj").count()) === 0, JSON.stringify(left));
  check("Recent shows no count", (await A.locator(".home .section-title:has-text('Recent') .count").count()) === 0);
  check("nothing of the account left in storage", left.keys.every((k) => !/projects|account|vault|agent|cloud|mcp/.test(k)), left.keys.join(","));
  check("says it's all deleted", /everything in it is deleted/.test((await A.textContent(".hud").catch(() => "")) ?? ""), await A.textContent(".hud").catch(() => "none"));
  const { ok } = await signIn(A);
  check("a new account gets the survey again", await finishSurvey(A, "dhyanam2"));
  const fresh = await session(A);
  const again = await (await me(fresh)).json();
  check("signing in again makes a new account", ok && again.user.id !== globalThis.uidA);
  await A.waitForTimeout(2500);
  check("the new account starts empty (nothing re-uploaded)", (await cloudList(fresh)).length === 0, JSON.stringify((await cloudList(fresh)).map((p) => p.name)));
});

check("no page errors", errors.length === 0, errors.join(" | "));
const failed = results.filter((x) => !x).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
if (failed && connectErr) console.log("connect stderr:", connectErr.slice(-800));
await browser.close(); server.close(); mock.close(); connect.kill();
process.exit(failed ? 1 : 0);
