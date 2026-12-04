// v1.1p the site + its own server (Python, PHP, Go, Java). Python + Java run here for real against a mock API:
// static pages with clean addresses, 404s, path safety, form sends kept + forwarded, and /api/connect running saved
// requests with bearer, header-key, one-click (Wren Connect vault) and OAuth 2 refresh auth, params filled the same
// way as the React export. PHP + Go (no toolchains here) are checked for their files. Plus a browser form send.
import { createRequire } from "node:module";
import http from "node:http";
import { spawn } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const html = readFileSync(process.argv[2]);
const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
const STUDIO = 4321, MOCK = 4322, PORTS = { python: 4331, java: 4332 };
const M = `http://127.0.0.1:${MOCK}`;
const results = []; const check = (n, ok, d = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${n}${d ? " :: " + String(d).slice(0, 300) : ""}`); };
const step = async (name, fn) => { try { await fn(); } catch (e) { check(`${name} (step crashed)`, false, String(e.message).split("\n").slice(0, 3).join(" / ")); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// The mock: API endpoints + Wren Connect's vault + an OAuth token endpoint + a forms webhook.
const seen = [];
const mock = http.createServer((q, r) => { let b = ""; q.on("data", (c) => (b += c)); q.on("end", () => {
  seen.push({ method: q.method, url: q.url, headers: q.headers, body: b });
  const out = (s, j) => { r.writeHead(s, { "content-type": "application/json" }); r.end(JSON.stringify(j)); };
  if (q.url === "/vault/token") return JSON.parse(b).key === "wk_docs" ? out(200, { access_token: "vt1", expires_in: 3600 }) : out(401, {});
  if (q.url === "/token") return b.includes("grant_type=refresh_token") && b.includes("refresh_token=rt1") && b.includes("client_secret=cs1") ? out(200, { access_token: "oa1", expires_in: 3600 }) : out(400, { error: "bad" });
  if (q.url === "/hook") return out(200, {});
  if (q.url.startsWith("/forecast/")) return q.headers.authorization === "Bearer tok-weather" ? out(200, { temp: 21, url: q.url }) : out(401, { error: "no" });
  if (q.url === "/contacts") return q.headers["x-key"] === "crm-secret" ? out(201, { got: JSON.parse(b) }) : out(401, {});
  if (q.url === "/docs") return q.headers.authorization === "Bearer vt1" ? out(200, { docs: [1, 2] }) : out(401, {});
  if (q.url === "/events") return q.headers.authorization === "Bearer oa1" ? out(200, { events: ["e"] }) : out(401, {});
  out(404, {});
}); }).listen(MOCK, "127.0.0.1");

const studioSrv = http.createServer((q, r) => { r.writeHead(200, { "content-type": "text/html" }); r.end(html); }).listen(STUDIO);
const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome" });
const errors = [];
const stub = (c) => c.route(/picsum|wren\.osian\.tech\/starter|fonts\.googleapis|fonts\.gstatic|unsplash/, (r) => r.fulfill({ status: 200, contentType: "text/css", body: "/* stub */" }));
const sctx = await browser.newContext({ viewport: { width: 1440, height: 900 } }); await stub(sctx);
const studio = await sctx.newPage(); studio.setDefaultTimeout(6000); studio.on("pageerror", (e) => errors.push(`studio: ${e.message}`));
await studio.goto(`http://localhost:${STUDIO}/`); await studio.waitForTimeout(400);
await studio.evaluate(() => localStorage.removeItem("nb.prefs.v1"));
await studio.click(".tpl--meridian"); await studio.waitForTimeout(1400);
await studio.evaluate((M) => window.__nbStudio.getState().commit((p) => ({ ...p, integrations: [...p.integrations,
  { id: "weather", provider: "rest", name: "Weather API", config: {}, api: { baseUrl: M, auth: "bearer", endpoints: [{ id: "forecast", name: "Forecast", method: "GET", path: "/forecast/{city}", query: [{ key: "units", value: "{units}" }], params: [{ key: "city", type: "string", required: true }, { key: "units", type: "string" }] }] } },
  { id: "crm", provider: "rest", name: "CRM", config: {}, api: { baseUrl: M, auth: "header", keyName: "X-Key", endpoints: [{ id: "create", name: "Create contact", method: "POST", path: "/contacts", body: '{"name": "{name}", "age": {age}, "note": "hi {name}", "vip": {vip}}', params: [{ key: "name", type: "string" }, { key: "age", type: "number" }, { key: "vip", type: "boolean" }] }] } },
  { id: "docs", provider: "rest", name: "Docs", config: {}, api: { baseUrl: M, auth: "connect", connect: { provider: "google", scopes: [] }, endpoints: [{ id: "list", name: "List", method: "GET", path: "/docs", params: [] }] } },
  { id: "cal", provider: "rest", name: "Cal", config: {}, api: { baseUrl: M, auth: "oauth2", oauth: { authorizeUrl: `${M}/authorize`, tokenUrl: `${M}/token`, clientId: "cid", scopes: "", pkce: true }, endpoints: [{ id: "events", name: "Events", method: "GET", path: "/events", params: [] }] } },
] })), M);

const base = "/tmp/wren-v11p"; rmSync(base, { recursive: true, force: true });
const write = (dir, files) => { for (const [k, v] of Object.entries(files)) { mkdirSync(dirname(join(dir, k)), { recursive: true }); writeFileSync(join(dir, k), v); } };
const all = {};
for (const lang of ["python", "php", "go", "java"]) {
  await step(`${lang} files`, async () => {
    const files = await studio.evaluate((l) => window.__wrenServerSite(window.__nbStudio.getState().project, l), lang);
    all[lang] = files; write(join(base, lang), files);
    const keys = Object.keys(files);
    const main = { python: "server.py", php: "index.php", go: "main.go", java: "Server.java" }[lang];
    check(`${lang}: server + site + spec + Dockerfile + CI`, [main, "wren-server.json", "site/index.html", "site/work/index.html", "site/styles.css", "site/wren.js", "Dockerfile", "README.md", ".env.example", ".github/workflows/check.yml"].every((k) => keys.includes(k)) && (lang !== "go" || keys.includes("go.mod")) && (lang !== "php" || keys.includes(".htaccess")));
    const spec = JSON.parse(files["wren-server.json"]);
    check(`${lang}: only connections with keys in the spec, no secrets`, Object.keys(spec.connections).sort().join() === "cal,crm,docs,weather" && !/tok-weather|crm-secret|wk_docs/.test(files["wren-server.json"]));
    check(`${lang}: .env.example names every secret`, ["WEATHER_API_TOKEN", "CRM_API_KEY", "DOCS_WREN_KEY", "CAL_REFRESH_TOKEN"].every((k) => files[".env.example"].includes(k)), files[".env.example"]);
    check(`${lang}: pages are in server mode`, files["site/contact/index.html"].includes('"server":true'));
    if (lang === "go") check("go: standard library only", !/github\.com|golang\.org\/x/.test(files["main.go"]) && /^package main/m.test(files["main.go"]));
    if (lang === "php") check("php: no Composer, strict types", files["index.php"].startsWith("<?php") && files["index.php"].includes("declare(strict_types=1)") && !/require.*vendor/.test(files["index.php"]));
  });
}

const procs = [];
const ENV = { PATH: process.env.PATH, HOME: process.env.HOME ?? "/tmp", QUIET: "1", FORMS_WEBHOOK_URL: `${M}/hook`, WEATHER_API_TOKEN: "tok-weather", CRM_API_KEY: "crm-secret", DOCS_WREN_KEY: "wk_docs", WREN_CONNECT_URL: M, CAL_REFRESH_TOKEN: "rt1", CAL_CLIENT_SECRET: "cs1" };
async function start(lang) {
  const dir = join(base, lang), port = PORTS[lang];
  const cmd = lang === "python" ? ["python3", ["server.py"]] : ["java", ["Server.java"]];
  const p = spawn(cmd[0], cmd[1], { cwd: dir, env: { ...ENV, PORT: String(port) }, stdio: ["ignore", "ignore", "pipe"] });
  let err = ""; p.stderr.on("data", (d) => (err += d)); procs.push(p);
  for (let i = 0; i < 200; i++) { try { if ((await fetch(`http://127.0.0.1:${port}/api/health`)).ok) return; } catch { /* booting */ } await sleep(100); }
  throw new Error(`${lang} server didn't start: ${err.slice(-300)}`);
}
const post = (port, path, body) => fetch(`http://127.0.0.1:${port}${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

for (const lang of ["python", "java"]) {
  await step(`${lang} server`, async () => {
    await start(lang);
    const P = PORTS[lang], B = `http://127.0.0.1:${P}`;
    const home = await fetch(`${B}/`);
    check(`${lang}: home page`, home.ok && /text\/html/.test(home.headers.get("content-type")) && (await home.text()).includes("Brands that"));
    const red = await fetch(`${B}/work`, { redirect: "manual" });
    check(`${lang}: /work → /work/`, red.status === 301 && red.headers.get("location") === "/work/");
    check(`${lang}: /work/ page`, (await (await fetch(`${B}/work/`)).text()).includes("<title>Work"));
    const css = await fetch(`${B}/styles.css`);
    check(`${lang}: stylesheet with its type`, css.ok && /text\/css/.test(css.headers.get("content-type")));
    const nf = await fetch(`${B}/nope`);
    check(`${lang}: 404 page`, nf.status === 404 && (await nf.text()).includes("<html"));
    const trav = await fetch(`${B}/%2e%2e/wren-server.json`);
    check(`${lang}: can't read files outside site/`, trav.status === 404);
    const before = seen.filter((s) => s.url === "/hook").length;
    const f = await post(P, "/api/forms", { form: "Contact", values: { email: "a@b.co", msg: "Hi ✓" }, page: "/contact/" });
    check(`${lang}: form send accepted`, f.ok && (await f.json()).ok === true);
    await sleep(500);
    const lines = readFileSync(join(base, lang, "data/submissions.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
    check(`${lang}: kept in data/submissions.jsonl`, lines.at(-1).values.msg === "Hi ✓" && lines.at(-1).form === "Contact" && !!lines.at(-1).received);
    check(`${lang}: forwarded to FORMS_WEBHOOK_URL`, seen.filter((s) => s.url === "/hook").length === before + 1);
    // Bearer + path/query params
    const w = await post(P, "/api/connect", { connection: "weather", endpoint: "forecast", inputs: { city: "New York", units: "metric", evil: "x" } });
    const wj = await w.json();
    check(`${lang}: bearer request + params`, w.ok && wj.temp === 21 && wj.url === "/forecast/New%20York?units=metric", JSON.stringify(wj));
    const miss = await post(P, "/api/connect", { connection: "weather", endpoint: "forecast", inputs: {} });
    check(`${lang}: required param missing → 400`, miss.status === 400 && /needs a value for city/.test((await miss.json()).error));
    // Header key + JSON body template
    const c = await post(P, "/api/connect", { connection: "crm", endpoint: "create", inputs: { name: 'Asha "Q"', age: "31", vip: "true" } });
    const cj = await c.json();
    check(`${lang}: header key + typed JSON body`, c.status === 201 && cj.got.name === 'Asha "Q"' && cj.got.age === 31 && cj.got.note === 'hi Asha "Q"' && cj.got.vip === true, JSON.stringify(cj));
    // One-click (Wren Connect vault), cached
    const vaultBefore = seen.filter((s) => s.url === "/vault/token").length;
    const d1 = await (await post(P, "/api/connect", { connection: "docs", endpoint: "list", inputs: {} })).json();
    const d2 = await (await post(P, "/api/connect", { connection: "docs", endpoint: "list", inputs: {} })).json();
    check(`${lang}: one-click token from Wren Connect, cached`, d1.docs?.length === 2 && d2.docs?.length === 2 && seen.filter((s) => s.url === "/vault/token").length === vaultBefore + 1);
    // OAuth 2 refresh
    const e = await (await post(P, "/api/connect", { connection: "cal", endpoint: "events", inputs: {} })).json();
    check(`${lang}: OAuth 2 refresh token → access token`, e.events?.[0] === "e", JSON.stringify(e));
    const no = await post(P, "/api/connect", { connection: "nope", endpoint: "x" });
    check(`${lang}: unknown request → 404 (no open proxy)`, no.status === 404);
    const bad = await fetch(`${B}/api/connect`, { method: "POST", body: "not json" });
    check(`${lang}: bad JSON → 400`, bad.status === 400);
  });
}

await step("browser: contact form posts to the server", async () => {
  const c = await browser.newContext({ viewport: { width: 1440, height: 900 } }); await stub(c);
  const p = await c.newPage(); p.on("pageerror", (e) => errors.push(`site: ${e.message}`));
  await p.goto(`http://127.0.0.1:${PORTS.python}/contact/`); await p.waitForTimeout(1200);
  const f = p.locator(".b-contact__form");
  await f.locator("input[name=name]").fill("Ravi"); await f.locator("input[name=email]").fill("ravi@example.com"); await f.locator("textarea[name=message]").fill("Hello from the browser");
  await f.locator("button[type=submit]").click(); await p.waitForTimeout(1000);
  const lines = readFileSync(join(base, "python", "data/submissions.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
  check("form without an endpoint goes to /api/forms", lines.at(-1).values?.email === "ravi@example.com", JSON.stringify(lines.at(-1)));
  check("thanks shown", (await p.locator(".b-contact__ok").count()) === 1);
  await p.screenshot({ path: `${shots}/contact.png` });
  await c.close();
});

await step("studio: language picks the server export", async () => {
  await studio.evaluate(() => window.__nbStudio.getState().commit((p) => ({ ...p, targets: { ...p.targets, language: "go" } })));
  await studio.waitForTimeout(300);
  const dl = studio.waitForEvent("download", { timeout: 8000 });
  await studio.click(".topbar button:has-text('Export')");
  check("Go project exports -go.zip", (await dl).suggestedFilename().endsWith("-go.zip"));
  const list = await studio.evaluate(() => window.__lastExport);
  check("zip layout: server at the top, site/ inside", list.includes("main.go") && list.includes("site/index.html") && list.includes("go.mod"), list.slice(0, 6).join(" "));
});

check("no page errors", errors.length === 0, errors.slice(0, 3).join(" | "));
for (const p of procs) p.kill();
await browser.close(); studioSrv.close(); mock.close();
const failed = results.filter((x) => !x).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
