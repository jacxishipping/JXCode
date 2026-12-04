// v2.0d Wren AI: paste React → real Wren layers through Connect + the model (a fake one here), section by section;
// one repair round; undo; code component → layers; signed out = sign-in prompt.
import { createRequire } from "node:module";
import http from "node:http";
import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { readFileSync, mkdirSync, rmSync } from "node:fs";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const html = readFileSync(process.argv[2]);
const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
const STUDIO = 4416, CONNECT = 7947, MOCK = 7948;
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
  if (u.pathname === "/v1/chat/completions") {
    const b = JSON.parse(await readBody(req));
    calls.push(b);
    const user = b.messages[1].content, last = b.messages.at(-1).content;
    if (user.includes("BROKEN-ONCE") && b.messages.length === 2) return out(200, { choices: [{ message: { content: "section\n      heading" } }] });
    const title = /<h[12][^>]*>([^<]+)</.exec(user)?.[1] ?? "Untitled";
    const cls = /className="([\w-]+)/.exec(user)?.[1] ?? "x";
    const wm = `section .paddingY=space.8 +name="${cls}"\n  container .maxWidth=1120\n    heading text="${title}" level="2"\n    text text="From Wren AI"\n    button label="Go"${last.includes("doesn't parse") ? "" : ""}`;
    return out(200, { choices: [{ message: { content: "```wrenml\n" + wm + "\n```" } }] });
  }
  out(404, {});
}).listen(MOCK, "127.0.0.1");
const calls = [];
const server = http.createServer((q, r) => { r.writeHead(200, { "content-type": "text/html" }); r.end(html); }).listen(STUDIO);
rmSync("/tmp/wren-v20d-e2e", { recursive: true, force: true });
const connect = spawn(process.execPath, [new URL("../apps/connect/dist/wren-connect.mjs", import.meta.url).pathname], {
  cwd: "/tmp", stdio: ["ignore", "ignore", "pipe"],
  env: { PATH: process.env.PATH, PORT: String(CONNECT), HOST: "127.0.0.1", PUBLIC_URL: BASE, WREN_ENV_FILE: "/nonexistent/.env", AUTO_UPDATE: "0", DATA_DIR: "/tmp/wren-v20d-e2e",
    WREN_OAUTH_GOOGLE_VERIFIED: "1", WREN_OAUTH_GOOGLE_CLIENT_ID: "g-id", WREN_OAUTH_GOOGLE_CLIENT_SECRET: "g-secret", WREN_OAUTH_GOOGLE_AUTHORIZE_URL: `${M}/google/authorize`, WREN_OAUTH_GOOGLE_TOKEN_URL: `${M}/google/token`, WREN_ACCOUNT_USERINFO_URL: `${M}/google/userinfo`, ALLOWED_ORIGINS: `http://localhost:${STUDIO}`, WREN_AI_URL: `${M}/v1`, WREN_AI_PER_HOUR: "50" },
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
const acc = { own: await signIn("own") };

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



const comments = (pg) => pg.evaluate(() => window.__nbStudio.getState().project?.comments ?? []);

const own = await pageFor("own");
const S = () => own.evaluate(() => { const p = window.__nbStudio.getState().project; return p; });
const sec = (n, cls, extra = "") => `      <section className="${cls}">\n        <h2>Section ${n}${extra}</h2>\n        <p>${"Long copy here. ".repeat(380)}</p>\n      </section>`;
const PAGE = `import "./page.css";\nexport default function Landing() {\n  const items = [1, 2];\n  return (\n    <main className="page">\n${sec(1, "hero")}\n${sec(2, "features", " BROKEN-ONCE")}\n${sec(3, "pricing")}\n    </main>\n  );\n}\n`;
const CSS = `.page { display: flex; flex-direction: column; }\n.hero { padding: 96px 24px; background: #FBF8EE; }\n.features { display: grid; gap: 24px; }\n.pricing { padding: 64px; }\n@media (max-width: 599px) { .hero { padding: 48px 16px; } }\nbody { margin: 0; }`;
let before = 0;
await step("open + status", async () => {
  await own.click(".tpl--meridian"); await own.waitForTimeout(1500);
  before = (await S()).pages[0].root.children.length;
  await own.evaluate(() => window.__nbStudio.getState().setSheet("aipaste"));
  await own.locator("[data-ai-paste]").waitFor();
  check("Wren AI shows as on", await until(async () => (await own.locator("[data-ai-paste] [data-ai='on']").count()) === 1));
  const lib = await own.evaluate(() => { window.__nbStudio.getState().setSheet(null); return true; });
  await own.waitForTimeout(300);
  check("Library offers React → layers", lib && (await own.locator("[data-ai-open]").count()) === 1);
  await own.locator("[data-ai-open]").scrollIntoViewIfNeeded(); await own.click("[data-ai-open]");
  await own.locator("[data-ai-paste]").waitFor();
});

await step("paste a 3-section page", async () => {
  await own.fill("textarea[aria-label='React code for Wren AI']", PAGE);
  await own.fill("textarea[aria-label='CSS for Wren AI (optional)']", CSS);
  await own.getByRole("button", { name: "Turn into layers" }).click();
  check("sheet closes when all sections convert", await until(async () => (await own.locator("[data-ai-paste]").count()) === 0, 20000));
  const p = await S();
  const kids = p.pages[0].root.children;
  const added = kids.slice(-3);
  check("three sections added at the end of the page", kids.length === before + 3 && added.every((n) => n.type === "layout.section"), `${before} → ${kids.length}`);
  check("their content came back as real blocks", added.map((n) => n.children[0].children[0].props.text).join("|") === "Section 1|Section 2 BROKEN-ONCE|Section 3", added.map((n) => n.children?.[0]?.children?.[0]?.props?.text).join("|"));
  check("fresh ids", new Set(added.flatMap((n) => [n.id, n.children[0].id])).size === 6 && !added.some((n) => !n.id.startsWith("section_")));
  const sectionCalls = calls.filter((c) => c.messages.length === 2);
  check("one model call per section", sectionCalls.length === 3, String(sectionCalls.length));
  check("each call carries only its own CSS", sectionCalls.every((c, i) => { const u = c.messages[1].content; const mine = ["hero", "features", "pricing"][i]; return u.includes(`.${mine}`) && ["hero", "features", "pricing"].filter((x) => x !== mine).every((x) => !u.includes(`.${x} {`)) && !u.includes("body {"); }));
  check("media rules ride along with their class", sectionCalls[0].messages[1].content.includes("@media (max-width: 599px)"));
  const repair = calls.find((c) => c.messages.length === 4);
  check("broken answer got one repair round", !!repair && /doesn't parse: line 2/.test(repair.messages[3].content));
  check("model asked for deterministic output", sectionCalls.every((c) => c.temperature === 0 && c.messages[0].role === "system"));
});

await step("undo takes all of it back", async () => {
  await own.evaluate(() => window.__nbStudio.getState().undo()); await own.waitForTimeout(300);
  check("one undo step", (await S()).pages[0].root.children.length === before);
  await own.evaluate(() => window.__nbStudio.getState().redo()); await own.waitForTimeout(300);
});

await step("code component → layers", async () => {
  await own.evaluate(() => window.__nbStudio.getState().commit((p) => ({ ...p, codeComponents: [...(p.codeComponents ?? []), { id: "code_hero1", name: "PromoHero", source: 'export default function PromoHero() {\n  return (\n    <section className="promo">\n      <h1>Spring sale</h1>\n    </section>\n  );\n}\n', props: [] }], pages: p.pages.map((pg, i) => (i ? pg : { ...pg, root: { ...pg.root, children: [{ id: "n_codehero", type: "code.component", props: { component: "code_hero1", values: {} } }, ...pg.root.children] } })) })));
  await own.evaluate(() => window.__nbStudio.getState().select("n_codehero")); await own.waitForTimeout(500);
  const btn = own.locator("[data-ai-turn] button", { hasText: "Turn into layers" });
  check("inspector offers Turn into layers", await until(async () => (await btn.count()) === 1));
  await btn.click();
  check("code component replaced in place", await until(async () => { const k = (await S()).pages[0].root.children[0]; return k.type === "layout.section" && k.children[0].children[0].props.text === "Spring sale"; }));
  check("the code component itself is kept", (await S()).codeComponents.some((c) => c.id === "code_hero1"));
  await own.evaluate(() => window.__nbStudio.getState().undo()); await own.waitForTimeout(300);
  check("undo brings the code component layer back", (await S()).pages[0].root.children[0].id === "n_codehero");
  await own.screenshot({ path: `${shots}/turn.png` });
});

await step("signed out", async () => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.route(/picsum|wren\.osian\.tech|fonts\.googleapis|fonts\.gstatic/, (r) => r.fulfill({ status: 200, contentType: "text/css", body: "/* stub */" }));
  const pg = await ctx.newPage(); pg.on("pageerror", (e) => errors.push(`anon: ${e.message}`));
  await pg.goto(`http://localhost:${STUDIO}/`); await pg.waitForTimeout(500);
  await pg.click(".tpl--meridian"); await pg.waitForTimeout(1200);
  await pg.evaluate(() => window.__nbStudio.getState().setSheet("aipaste"));
  await pg.locator("[data-ai-paste]").waitFor();
  await pg.fill("textarea[aria-label='React code for Wren AI']", "<section><h1>x</h1></section>");
  check("asks to sign in", (await pg.locator("[data-ai='signed-out']").count()) === 1);
  check("convert is off until then", await pg.getByRole("button", { name: "Turn into layers" }).isDisabled());
  await ctx.close();
});

// v2.5e "My model": no Wren account, straight to your own model (a fake Ollama here); links + icons fixed from the code.
await step("my own model", async () => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.route(/picsum|wren\.osian\.tech|fonts\.googleapis|fonts\.gstatic/, (r) => r.fulfill({ status: 200, contentType: "text/css", body: "/* stub */" }));
  const asked = [];
  await ctx.route(/127\.0\.0\.1:11599\/v1\//, async (r) => {
    const url = r.request().url();
    if (url.endsWith("/models")) return r.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify({ data: [{ id: "wren-import:latest" }] }) });
    asked.push(JSON.parse(r.request().postData() || "{}"));
    const wrenml = 'section\n  heading text="From my model"\n  link label=Pricing\n  icon icon=dashboard';
    return r.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify({ choices: [{ message: { content: "```\n" + wrenml + "\n```" } }] }) });
  });
  const pg = await ctx.newPage(); pg.on("pageerror", (e) => errors.push(`own: ${e.message}`));
  await pg.goto(`http://localhost:${STUDIO}/`); await pg.waitForTimeout(500);
  await pg.click(".tpl--meridian"); await pg.waitForTimeout(1200);
  await pg.evaluate(() => window.__nbStudio.getState().setSheet("aipaste"));
  await pg.locator("[data-ai-paste]").waitFor();
  await pg.click("[data-own-model] button[role=switch]");
  await pg.fill("input[aria-label='Model address']", "http://127.0.0.1:11599/v1");
  await pg.click("[data-own-model] button:has-text('Check')");
  check("own model checks out", await until(async () => (await pg.locator("[data-own-ok]").count()) === 1), (await pg.locator("[data-own-model]").textContent()) ?? "");
  check("no sign-in needed: the pill names the model", await until(async () => (await pg.locator("[data-ai='own']").textContent())?.includes("wren-import")));
  const before = await pg.evaluate(() => window.__nbStudio.getState().project.pages[0].root.children.length);
  await pg.fill("textarea[aria-label='React code for Wren AI']", '<section><h1>From my model</h1><a href="/pricing">Pricing</a><LayoutDashboard /></section>');
  await pg.getByRole("button", { name: "Turn into layers" }).click();
  check("layers land", await until(async () => (await pg.evaluate(() => window.__nbStudio.getState().project.pages[0].root.children.length)) === before + 1, 10000));
  const added = await pg.evaluate(() => { const k = window.__nbStudio.getState().project.pages[0].root.children; return k[k.length - 1]; });
  const link = added.children.find((c) => c.type === "element.link"), icon = added.children.find((c) => c.type === "element.icon");
  check("the link got its page back from the code", link?.props.to === "/pricing", JSON.stringify(link?.props));
  check("the icon name snapped", icon?.props.icon === "layout-dashboard", JSON.stringify(icon?.props));
  check("asked like training: system prompt + fenced tsx, temperature 0", asked[0]?.messages?.[0]?.role === "system" && asked[0].messages[1].content.startsWith("```tsx\n<section>") && asked[0].temperature === 0 && asked[0].model === "wren-import");
  check("remembered on this device", await pg.evaluate(() => JSON.parse(localStorage.getItem("wren.ai.own") || "{}").base) === "http://127.0.0.1:11599/v1");
  await ctx.close();
});

await step("v2.7.5: home Import → ✨ Wren AI makes a new project; Add shows the shortcut on top", async () => {
  const pg = await pageFor("own");
  await pg.evaluate(() => window.__nbStudio.getState().goHome());
  await pg.waitForTimeout(500);
  await pg.getByRole("button", { name: "Import", exact: true }).click();
  await pg.getByText("✨ Wren AI", { exact: true }).click();
  await pg.locator("[data-ai-import]").waitFor();
  await pg.waitForTimeout(400); await pg.screenshot({ path: `${shots}/v275-import-ai.png` });
  check("AI tab shows Wren AI as on", await until(async () => (await pg.locator("[data-ai-import] [data-ai='on']").count()) === 1));
  await pg.fill("[data-ai-import] input[aria-label='Project name']", "AI Hero");
  await pg.fill("[data-ai-import] textarea[aria-label='React code for Wren AI']", 'export default function Hero() {\n  return (\n    <section className="hero"><h1>Build apps without code</h1></section>\n  );\n}');
  await pg.getByRole("button", { name: "Make a project with Wren AI" }).click();
  check("a new project opens with the AI section", await until(async () => pg.evaluate(() => { const p = window.__nbStudio.getState().project; return p?.name === "AI Hero" && p.pages[0].root.children.some((n) => n.type === "layout.section" && JSON.stringify(n).includes("Build apps without code")); }), 15000));
  await pg.evaluate(() => window.__nbStudio.getState().setSheet("add"));
  check("Add has the Wren AI shortcut on top", await until(async () => (await pg.locator("[data-ai-open-top]").count()) >= 1));
  await pg.screenshot({ path: `${shots}/v275-add-ai.png` });
  await pg.context().close();
});

check("no page errors", !errors.length, errors.join(" | "));
check("server healthy", !/Error/.test(connectErr), connectErr.slice(0, 300));
console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
await browser.close(); server.close(); mock.close(); connect.kill();
process.exit(results.every(Boolean) ? 0 : 1);
