// v2.4g Data → collection → Wren Database: switch it live, set the rules, set up the database (records copied in),
// counts show, rule changes are sent by themselves; the list says it's live; no page errors.
import { createRequire } from "node:module";
import http from "node:http";
import { readFileSync, mkdirSync } from "node:fs";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const html = readFileSync(process.argv[2]);
const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
const PORT = 4711, API = 4712;
const results = []; const check = (n, ok, d = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${n}${d ? " :: " + String(d).slice(0, 300) : ""}`); };
const step = async (name, fn) => { try { await fn(); } catch (e) { check(`${name} (step crashed)`, false, String(e.message).split("\n").slice(0, 3).join(" / ")); } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const configs = [], imports = []; let rows = 0;
const api = http.createServer(async (q, r) => {
  const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS" };
  if (q.method === "OPTIONS") { r.writeHead(204, cors); return r.end(); }
  const send = (s, j) => { r.writeHead(s, { ...cors, "Content-Type": "application/json" }); r.end(JSON.stringify(j)); };
  let raw = ""; for await (const c of q) raw += c; const body = raw ? JSON.parse(raw) : null;
  if (q.headers.authorization !== "Bearer s") return send(401, { message: "Sign in to Wren to use Wren Database" });
  if (q.url === "/db/create" && q.method === "POST") return send(200, { id: "db_test", created: true });
  if (q.url === "/db/db_test/config" && q.method === "PUT") { configs.push(body); return send(200, { config: body }); }
  if (q.url === "/db/db_test/info") { const slug = configs.at(-1)?.collections?.[0]?.slug ?? "x"; return send(200, { id: "db_test", name: "Meridian Studio", counts: { [slug]: rows } }); }
  const m = /^\/db\/db_test\/admin\/([^/]+)\/import$/.exec(q.url);
  if (m && q.method === "POST") { imports.push({ slug: m[1], ...body }); rows = body.replace ? body.rows.length : rows + body.rows.length; return send(200, { imported: body.rows.length }); }
  send(404, { message: "nope " + q.url });
}).listen(API);
const srv = http.createServer((q, r) => { r.writeHead(200, { "content-type": "text/html" }); r.end(html); }).listen(PORT);
const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome", args: ["--no-sandbox"] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage(); page.setDefaultTimeout(8000);
const errors = []; page.on("pageerror", (e) => errors.push(e.message));
const S = () => page.evaluate(() => window.__nbStudio.getState().project);
await page.goto(`http://localhost:${PORT}/`); await wait(400);
await page.evaluate((base) => localStorage.setItem("nb.account", JSON.stringify({ base, session: "s", user: { id: "u1", email: "d@x.in", name: "Dhyanam", picture: "" } })), `http://127.0.0.1:${API}`);
await page.reload(); await wait(800);
await page.click(".tpl--meridian"); await wait(1500);
await page.evaluate(() => window.__nbStudio.getState().setWorkspace("data")); await wait(500);
let colId = "";
await step("make a collection with a record", async () => {
  await page.locator("input[aria-label='New collection name']").fill("Comments");
  await page.locator(".add-row").filter({ has: page.locator("input[aria-label='New collection name']") }).getByRole("button", { name: "Add" }).click(); await wait(400);
  const p = await S(); const c = p.data.collections.find((x) => x.name === "Comments"); colId = c.id;
  await page.evaluate(([id, key]) => window.__nbStudio.getState().commit((p) => ({ ...p, data: { ...p.data, collections: p.data.collections.map((c) => (c.id === id ? { ...c, seed: [{ id: "r1", [key]: "Hello" }] } : c)) } })), [c.id, c.fields[0].key]); await wait(300);
  check("collection made", !!c && c.fields.length > 0);
});
await step("switch it live: the rules show", async () => {
  await page.getByRole("switch", { name: "Live in Wren Database" }).click(); await wait(300);
  check("collection is live", (await S()).data.collections.find((x) => x.id === colId).storage === "wren");
  check("four rule pickers", (await page.locator("[data-wdb-rule] select").count()) === 4);
  check("defaults: everyone sees, signed-in add", (await page.locator("select[aria-label='Who can see records']").inputValue()) === "everyone" && (await page.locator("select[aria-label='Who can add']").inputValue()) === "signedIn");
  check("tells you sign-in is needed", await page.locator(".wdb__warn").isVisible());
});
await step("set up the database: records copied in, counts shown", async () => {
  await page.getByRole("button", { name: "Set up database" }).click();
  await page.locator("[data-wdb-status]", { hasText: "1 record in the database" }).waitFor({ timeout: 8000 });
  check("project remembers its database", (await S()).data.database?.id === "db_test");
  check("rules + fields sent", configs.length >= 1 && configs.at(-1).collections.some((c) => c.id === colId && c.rules.read.who === "everyone"));
  check("the record was copied in", imports.length === 1 && imports[0].rows.length === 1 && Object.values(imports[0].rows[0]).includes("Hello"));
});
await step("a rule change is sent by itself", async () => {
  const n = configs.length;
  await page.locator("select[aria-label='Who can add']").selectOption("everyone");
  await page.waitForFunction(() => document.querySelector("[data-wdb-status]")?.textContent?.includes("rules sent"), null, { timeout: 6000 });
  check("new config sent", configs.length > n && configs.at(-1).collections.find((c) => c.id === colId).rules.create.who === "everyone");
  await page.locator("select[aria-label='Who can change']").selectOption("roles"); await wait(300);
  check("roles: chips to pick", (await page.locator(".wdb__roles .chip").count()) >= 1);
});
await step("list + checks", async () => {
  check("the list says it's live", await page.locator(".nav-row", { hasText: "Comments" }).filter({ hasText: "Live in Wren Database" }).isVisible());
  const issues = await page.evaluate(() => window.__nbStudio.getState().project.data.database?.id);
  check("database set", issues === "db_test");
  await page.screenshot({ path: `${shots}/wdb.png` });
});
check("no page errors", errors.length === 0, errors.join(" | "));
await browser.close(); srv.close(); api.close();
console.log(`${results.filter(Boolean).length}/${results.length} passed`);
process.exit(results.every(Boolean) ? 0 : 1);
