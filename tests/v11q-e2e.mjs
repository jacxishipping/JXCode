// v1.1q the site + its own server in Ruby, C#, Rust, C and C++. C and C++ build with make and run here for real:
// clean addresses, 404s, path safety, HEAD, form sends kept (valid JSONL) + forwarded with curl, bad JSON / too big,
// /api/connect answering 501. Ruby, C# and Rust (no toolchains here) are checked for their files, project files,
// Docker + CI. Plus the studio export buttons for every new language.
import { createRequire } from "node:module";
import http from "node:http";
import { spawn, execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const html = readFileSync(process.argv[2]);
const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
const STUDIO = 4341, MOCK = 4342, PORTS = { c: 4351, cpp: 4352 };
const M = `http://127.0.0.1:${MOCK}`;
const results = []; const check = (n, ok, d = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${n}${d ? " :: " + String(d).slice(0, 300) : ""}`); };
const step = async (name, fn) => { try { await fn(); } catch (e) { check(`${name} (step crashed)`, false, String(e.message).split("\n").slice(0, 3).join(" / ")); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const seen = [];
const mock = http.createServer((q, r) => { let b = ""; q.on("data", (c) => (b += c)); q.on("end", () => { seen.push({ method: q.method, url: q.url, headers: q.headers, body: b }); r.writeHead(200, { "content-type": "application/json" }); r.end("{}"); }); }).listen(MOCK, "127.0.0.1");
const studioSrv = http.createServer((q, r) => { r.writeHead(200, { "content-type": "text/html" }); r.end(html); }).listen(STUDIO);
const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome" });
const errors = [];
const stub = (c) => c.route(/picsum|wren\.osian\.tech\/starter|fonts\.googleapis|fonts\.gstatic|unsplash/, (r) => r.fulfill({ status: 200, contentType: "text/css", body: "/* stub */" }));
const sctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true }); await stub(sctx);
const studio = await sctx.newPage(); studio.setDefaultTimeout(6000); studio.on("pageerror", (e) => errors.push(`studio: ${e.message}`));
await studio.goto(`http://localhost:${STUDIO}/`); await studio.waitForTimeout(400);
await studio.evaluate(() => localStorage.removeItem("nb.prefs.v1"));
await studio.click(".tpl--meridian"); await studio.waitForTimeout(1400);
await studio.evaluate((M) => window.__nbStudio.getState().commit((p) => ({ ...p, name: 'Meridian "Studio" {x} $y #{z} %s */', integrations: [...p.integrations,
  { id: "weather", provider: "rest", name: "Weather API", config: {}, api: { baseUrl: M, auth: "bearer", endpoints: [{ id: "forecast", name: "Forecast", method: "GET", path: "/forecast/{city}", params: [{ key: "city", type: "string", required: true }] }] } },
  { id: "crm", provider: "rest", name: "CRM", config: {}, api: { baseUrl: M, auth: "header", keyName: "X-Key", endpoints: [{ id: "create", name: "Create contact", method: "POST", path: "/contacts", body: '{"name": "{name}"}', params: [{ key: "name", type: "string" }] }] } },
] })), M);

const base = "/tmp/wren-v11q"; rmSync(base, { recursive: true, force: true });
const write = (dir, files) => { for (const [k, v] of Object.entries(files)) { mkdirSync(dirname(join(dir, k)), { recursive: true }); writeFileSync(join(dir, k), v); } };
const all = {};
const MAIN = { ruby: "server.rb", csharp: "Program.cs", rust: "src/main.rs", c: "server.c", cpp: "server.cpp" };
for (const lang of Object.keys(MAIN)) {
  await step(`${lang} files`, async () => {
    const files = await studio.evaluate((l) => window.__wrenServerSite(window.__nbStudio.getState().project, l), lang);
    all[lang] = files; write(join(base, lang), files);
    const keys = Object.keys(files);
    const extra = { ruby: [], csharp: ["Site.csproj"], rust: ["Cargo.toml"], c: ["Makefile"], cpp: ["Makefile"] }[lang];
    check(`${lang}: server + site + spec + Dockerfile + CI`, [MAIN[lang], ...extra, "wren-server.json", "site/index.html", "site/work/index.html", "site/styles.css", "site/wren.js", "Dockerfile", "README.md", ".env.example", ".github/workflows/check.yml"].every((k) => keys.includes(k)), keys.filter((k) => !k.startsWith("site/")).join(" "));
    check(`${lang}: no secrets in the spec`, Object.keys(JSON.parse(files["wren-server.json"]).connections).sort().join() === "crm,weather");
    const src = files[MAIN[lang]];
    check(`${lang}: project name made safe for string literals`, src.includes("Meridian Studio x y z s") && !/Meridian "Studio"|\{x\}|\$y|#\{z\}|%s \*\//.test(src));
    const ci = files[".github/workflows/check.yml"];
    check(`${lang}: CI builds it with the real toolchain`, { ruby: /setup-ruby[\s\S]*ruby -c server\.rb/, csharp: /setup-dotnet[\s\S]*dotnet build Site\.csproj/, rust: /cargo build --release/, c: /make CFLAGS/, cpp: /make CXXFLAGS/ }[lang].test(ci), ci);
    const ignore = files[".gitignore"];
    check(`${lang}: build output git-ignored`, ignore.includes(".env") && ignore.includes(".env") && ({ ruby: true, csharp: ignore.includes("bin/") && ignore.includes("obj/"), rust: ignore.includes("target/"), c: ignore.includes("server"), cpp: ignore.includes("server") })[lang]);
    const readme = files["README.md"];
    if (lang === "c" || lang === "cpp") check(`${lang}: README is honest about the experimental bits`, /answers 501/.test(readme) && /Weather API, CRM/.test(readme) && /curl/.test(readme));
    else check(`${lang}: README lists the saved requests it runs`, /POST \/api\/connect`: runs the saved API requests that need a key \(Weather API, CRM\)/.test(readme));
    if (lang === "ruby") check("ruby: standard library only (no gems, no base64 gem)", !/require "(sinatra|rack|base64|puma)"/.test(src) && /require "socket"/.test(src) && files.Dockerfile.includes("ruby:3.3"));
    if (lang === "csharp") check("csharp: ASP.NET Core minimal API, no NuGet", files["Site.csproj"].includes('Sdk="Microsoft.NET.Sdk.Web"') && files["Site.csproj"].includes("net8.0") && !files["Site.csproj"].includes("PackageReference") && /WebApplication\.CreateBuilder/.test(src) && /bin\/Site\.dll/.test(files.Dockerfile));
    if (lang === "rust") check("rust: crate list + one binary", /tiny_http = "0\.12"/.test(files["Cargo.toml"]) && /ureq = "2/.test(files["Cargo.toml"]) && /fn main\(\)/.test(src) && /target\/release\/wren-site/.test(files.Dockerfile));
    if (lang === "rust") check("rust: same fill rules (typed JSON, url quoting, refresh, vault)", ["fn fill_json", "fn fill_url", "fn refresh", "fn vault_token", "/vault/token", "MAX_REPLY"].every((k) => src.includes(k)));
    if (lang === "csharp" || lang === "ruby") check(`${lang}: whole contract present`, ["/api/forms", "/api/connect", "/api/health", "vault/token", "refresh_token", "submissions.jsonl", "FORMS_WEBHOOK_URL", "404.html"].every((k) => src.includes(k)));
  });
}

const procs = [];
const ENV = { PATH: process.env.PATH, HOME: process.env.HOME ?? "/tmp", QUIET: "1", FORMS_WEBHOOK_URL: `${M}/hook` };
for (const lang of ["c", "cpp"]) {
  await step(`${lang} build`, async () => {
    const dir = join(base, lang);
    execFileSync("make", [lang === "c" ? "CFLAGS=-O2 -Wall -Wextra -Werror" : "CXXFLAGS=-std=c++17 -O2 -Wall -Wextra -Werror"], { cwd: dir, stdio: "pipe" });
    check(`${lang}: make builds with -Werror`, existsSync(join(dir, "server")));
  });
  await step(`${lang} server`, async () => {
    const dir = join(base, lang), P = PORTS[lang], B = `http://127.0.0.1:${P}`;
    const p = spawn("./server", [], { cwd: dir, env: { ...ENV, PORT: String(P) }, stdio: ["ignore", "ignore", "pipe"] }); procs.push(p);
    for (let i = 0; i < 100; i++) { try { if ((await fetch(`${B}/api/health`)).ok) break; } catch { /* booting */ } await sleep(100); }
    const home = await fetch(`${B}/`);
    check(`${lang}: home page`, home.ok && /text\/html/.test(home.headers.get("content-type")) && (await home.text()).includes("Brands that"));
    const red = await fetch(`${B}/work`, { redirect: "manual" });
    check(`${lang}: /work → /work/ (query kept)`, red.status === 301 && red.headers.get("location") === "/work/" && (await fetch(`${B}/work?a=1`, { redirect: "manual" })).headers.get("location") === "/work/?a=1");
    check(`${lang}: /work/ page`, (await (await fetch(`${B}/work/`)).text()).includes("<title>Work"));
    const css = await fetch(`${B}/styles.css`);
    check(`${lang}: stylesheet with its type + cache`, css.ok && /text\/css/.test(css.headers.get("content-type")) && /max-age/.test(css.headers.get("cache-control")));
    const head = await fetch(`${B}/`, { method: "HEAD" });
    check(`${lang}: HEAD works`, head.ok && Number(head.headers.get("content-length")) > 100);
    const nf = await fetch(`${B}/nope`);
    check(`${lang}: 404 page`, nf.status === 404 && (await nf.text()).includes("<html"));
    check(`${lang}: can't read files outside site/`, (await fetch(`${B}/%2e%2e/wren-server.json`)).status === 404 && (await fetch(`${B}/..%2fMakefile`)).status === 404);
    const before = seen.filter((s) => s.url === "/hook").length;
    const f = await fetch(`${B}/api/forms`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ form: "Contact", values: { email: "a@b.co", msg: "Hi ✓\nline two" }, page: "/contact/" }, null, 2) });
    check(`${lang}: form send accepted`, f.ok && (await f.json()).ok === true);
    await sleep(800);
    const lines = readFileSync(join(dir, "data/submissions.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
    check(`${lang}: kept as one JSON line`, lines.length === 1 && lines[0].values.msg === "Hi ✓\nline two" && lines[0].form === "Contact" && /^\d{4}-\d\d-\d\dT/.test(lines[0].received) && lines[0].ip === "127.0.0.1");
    const hook = seen.filter((s) => s.url === "/hook");
    check(`${lang}: forwarded to FORMS_WEBHOOK_URL`, hook.length === before + 1 && JSON.parse(hook.at(-1).body).values.email === "a@b.co");
    const bad = await fetch(`${B}/api/forms`, { method: "POST", body: '{"a": [1, }' });
    const arr = await fetch(`${B}/api/forms`, { method: "POST", body: "[1,2]" });
    check(`${lang}: bad JSON / not an object → 400`, bad.status === 400 && arr.status === 400);
    const big = await fetch(`${B}/api/forms`, { method: "POST", body: JSON.stringify({ x: "a".repeat(1_100_000) }) });
    check(`${lang}: more than 1 MB → 413`, big.status === 413);
    const c = await fetch(`${B}/api/connect`, { method: "POST", body: JSON.stringify({ connection: "weather", endpoint: "forecast", inputs: { city: "x" } }) });
    check(`${lang}: /api/connect says 501 + what to use`, c.status === 501 && /other Wren servers/.test((await c.json()).error));
    const many = await Promise.all(Array.from({ length: 30 }, () => fetch(`${B}/styles.css`).then((r) => r.status)));
    check(`${lang}: 30 requests at once`, many.every((s) => s === 200));
  });
}

await step("browser: contact form posts to the C server", async () => {
  const c = await browser.newContext({ viewport: { width: 1440, height: 900 } }); await stub(c);
  const p = await c.newPage(); p.on("pageerror", (e) => errors.push(`site: ${e.message}`));
  await p.goto(`http://127.0.0.1:${PORTS.c}/contact/`); await p.waitForTimeout(1200);
  const f = p.locator(".b-contact__form");
  await f.locator("input[name=name]").fill("Ravi"); await f.locator("input[name=email]").fill("ravi@example.com"); await f.locator("textarea[name=message]").fill("Hello from the browser");
  await f.locator("button[type=submit]").click(); await p.waitForTimeout(1000);
  const lines = readFileSync(join(base, "c", "data/submissions.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
  check("form reaches the C server", lines.at(-1).values?.email === "ravi@example.com", JSON.stringify(lines.at(-1)));
  check("thanks shown", (await p.locator(".b-contact__ok").count()) === 1);
  await p.screenshot({ path: `${shots}/contact-c.png` });
  await c.close();
});

await step("studio: every new language exports its server", async () => {
  for (const [lang, file] of [["ruby", "server.rb"], ["csharp", "Program.cs"], ["rust", "src/main.rs"], ["c", "server.c"], ["cpp", "server.cpp"]]) {
    await studio.evaluate((l) => window.__nbStudio.getState().commit((p) => ({ ...p, targets: { ...p.targets, language: l } })), lang);
    await studio.waitForTimeout(250);
    const btn = studio.locator(".topbar button:has-text('Export')");
    const dl = studio.waitForEvent("download", { timeout: 8000 });
    await btn.click();
    const name = (await dl).suggestedFilename();
    const list = await studio.evaluate(() => window.__lastExport);
    check(`${lang}: Export → -${lang}.zip with ${file}`, name.endsWith(`-${lang}.zip`) && list.includes(file) && list.includes("site/index.html"), `${name} ${list.slice(0, 5).join(" ")}`);
  }
  const title = await studio.locator(".topbar button:has-text('Export')").getAttribute("title");
  check("C++ button says experimental", /experimental/.test(title ?? ""), title);
});

check("no page errors", errors.length === 0, errors.slice(0, 3).join(" | "));
for (const p of procs) p.kill();
await browser.close(); studioSrv.close(); mock.close();
const failed = results.filter((x) => !x).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
