// v1.0j one-click data sources: Data → Add live data → Sheets / Airtable / Notion / Supabase / Firestore.
// Each: sign in once (mock OAuth through a real Connect), pick the table, see the first records, add it.
// Checks the list var (fields + source), the saved request (shape), and the load-on-open action.
import { createRequire } from "node:module";
import http from "node:http";
import { spawn } from "node:child_process";
import { readFileSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const html = readFileSync(process.argv[2]);
const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
const STUDIO = 4217, CONNECT = 7921, MOCK = 7922;
const BASE = `http://127.0.0.1:${CONNECT}`, M = `http://127.0.0.1:${MOCK}`;

const readBody = (req) => new Promise((r) => { let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => r(b)); });
const mock = http.createServer(async (req, res) => {
  const u = new URL(req.url ?? "/", M);
  const out = (s, j) => { res.writeHead(s, { "Content-Type": "application/json" }); res.end(JSON.stringify(j)); };
  if (u.pathname.endsWith("/authorize")) { const b = new URL(u.searchParams.get("redirect_uri")); b.searchParams.set("code", `${u.pathname.split("/")[1]}-code`); b.searchParams.set("state", u.searchParams.get("state")); res.writeHead(302, { Location: b.toString() }); return res.end(); }
  if (u.pathname.endsWith("/token")) { await readBody(req); const who = u.pathname.split("/")[1]; return out(200, { access_token: `${who}_T`, refresh_token: `${who}_R`, expires_in: 3600, token_type: "bearer", ...(who === "notion" ? { workspace_name: "Kiln HQ", bot_id: "b1" } : {}) }); }
  out(404, {});
}).listen(MOCK, "127.0.0.1");
const server = http.createServer((q, r) => { r.writeHead(200, { "content-type": "text/html" }); r.end(html); }).listen(STUDIO);
rmSync("/tmp/wren-v10j-e2e", { recursive: true, force: true });
const env = { PATH: process.env.PATH, PORT: String(CONNECT), HOST: "127.0.0.1", PUBLIC_URL: BASE, WREN_ENV_FILE: "/nonexistent/.env", AUTO_UPDATE: "0", DATA_DIR: "/tmp/wren-v10j-e2e" };
for (const p of ["google", "airtable", "notion", "supabase"]) Object.assign(env, { [`WREN_OAUTH_${p.toUpperCase()}_CLIENT_ID`]: `${p}-id`, [`WREN_OAUTH_${p.toUpperCase()}_CLIENT_SECRET`]: `${p}-secret`, [`WREN_OAUTH_${p.toUpperCase()}_AUTHORIZE_URL`]: `${M}/${p}/authorize`, [`WREN_OAUTH_${p.toUpperCase()}_TOKEN_URL`]: `${M}/${p}/token` });
env.WREN_OAUTH_GOOGLE_VERIFIED = "1";
const connect = spawn(process.execPath, [new URL("../apps/connect/dist/wren-connect.mjs", import.meta.url).pathname], { cwd: "/tmp", stdio: ["ignore", "ignore", "pipe"], env });
let connectErr = ""; connect.stderr.on("data", (d) => (connectErr += d));
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${BASE}/health`)).ok) break; } catch { /* booting */ } await new Promise((r) => setTimeout(r, 50)); }

const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome" });
const results = []; const check = (n, ok, d = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${n}${d ? " :: " + d : ""}`); };
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage(); page.setDefaultTimeout(10000);
const errors = []; page.on("pageerror", (e) => errors.push(e.message));
await ctx.route(/picsum|wren\.osian\.tech\/starter|fonts\.googleapis|fonts\.gstatic/, (r) => r.fulfill({ status: 200, contentType: "text/css", body: "/* stub */" }));

const SHEET = "1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789";
const calls = [];
const sql = [];
const fsDoc = (id, f) => ({ name: `projects/kiln-fb/databases/(default)/documents/posts/${id}`, fields: f });
const POSTS = { documents: [fsDoc("p1", { title: { stringValue: "Opening day" }, likes: { integerValue: "12" }, pinned: { booleanValue: true } }), fsDoc("p2", { title: { stringValue: "New beans" }, likes: { integerValue: "4" }, pinned: { booleanValue: false } })] };
await ctx.route(`${BASE}/vault/call`, async (route) => {
  const b = JSON.parse(route.request().postData() ?? "{}");
  const u = new URL(b.url); const p = u.pathname;
  const body = b.body ? JSON.parse(b.body) : undefined;
  calls.push({ m: b.method, url: b.url, body });
  const j = (x, s = 200) => route.fulfill({ status: s, contentType: "application/json", body: JSON.stringify(x) });
  if (u.host === "openidconnect.googleapis.com") return j({ email: "dhyanam@osian.tech" });
  if (u.host === "sheets.googleapis.com") {
    if (p === `/v4/spreadsheets/${SHEET}`) return j({ properties: { title: "Kiln menu" }, sheets: [{ properties: { title: "Menu", gridProperties: { rowCount: 4 } } }, { properties: { title: "Empty", gridProperties: { rowCount: 1 } } }] });
    if (p.startsWith(`/v4/spreadsheets/${SHEET}/values/`)) return decodeURIComponent(p).includes("'Empty'") ? j({ values: [] }) : j({ values: [["Name", "Price", "Vegan"], ["Latte", "4.5", "TRUE"], ["Mocha", "5", "FALSE"], ["", "", ""], ["Chai", "3.75", "TRUE"]] });
  }
  if (u.host === "api.airtable.com") {
    if (p === "/v0/meta/bases") return j({ bases: [{ id: "appKiln", name: "Kiln ops" }] });
    if (p === "/v0/meta/bases/appKiln/tables") return j({ tables: [{ id: "tblStaff", name: "Staff", fields: [{ name: "Full name", type: "singleLineText" }, { name: "Hours", type: "number" }, { name: "Active", type: "checkbox" }] }] });
    if (p === "/v0/appKiln/tblStaff") return j({ records: [{ id: "rec1", fields: { "Full name": "Asha", Hours: 32, Active: true } }, { id: "rec2", fields: { "Full name": "Ben", Hours: 12 } }] });
  }
  if (u.host === "api.notion.com") {
    if (p === "/v1/search") return j({ results: [{ object: "database", id: "db-events", title: [{ plain_text: "Events" }] }] });
    if (p === "/v1/databases/db-events") return j({ properties: { Name: { type: "title" }, Seats: { type: "number" }, Date: { type: "date" } } });
    if (p === "/v1/databases/db-events/query") return j({ results: [{ id: "pg1", properties: { Name: { type: "title", title: [{ plain_text: "Latte art" }] }, Seats: { type: "number", number: 8 }, Date: { type: "date", date: { start: "2026-12-01" } } } }] });
  }
  if (u.host === "api.supabase.com") {
    if (p === "/v1/projects") return j([{ id: "kilnabcdefghijkl", name: "Kiln", status: "ACTIVE_HEALTHY" }]);
    if (p.endsWith("/api-keys")) return j([{ name: "anon", api_key: "eyJ.anon" }, { name: "service_role", api_key: "eyJ.svc" }]);
    if (p.endsWith("/database/query")) {
      const q = String(body?.query ?? ""); sql.push(q);
      if (q.includes("information_schema.columns")) return j([{ t: "menu", col: "id", type: "bigint", rls: false, readable: false }, { t: "menu", col: "item", type: "text", rls: false, readable: false }, { t: "menu", col: "price", type: "numeric", rls: false, readable: false },
        { t: "notes", col: "id", type: "bigint", rls: true, readable: false }, { t: "notes", col: "body", type: "text", rls: true, readable: false }]);
      if (q.includes('from public."menu"')) return j([{ id: 1, item: "Latte", price: 4.5 }, { id: 2, item: "Scone", price: 3 }]);
      if (q.includes('from public."notes"')) return j([{ id: 1, body: "secret" }]);
      return j([]);
    }
    return j({});
  }
  if (u.host === "firebase.googleapis.com") {
    if (p === "/v1beta1/projects") return j({ results: [{ projectId: "kiln-fb", displayName: "Kiln FB" }] });
    if (p.endsWith("/webApps") && b.method === "GET") return j({ apps: [{ appId: "1:2:web:3", displayName: "Kiln" }] });
    if (p.endsWith("/config")) return j({ apiKey: "AIzaKiln", authDomain: "kiln-fb.firebaseapp.com", projectId: "kiln-fb", appId: "1:2:web:3" });
    return j({});
  }
  if (u.host === "identitytoolkit.googleapis.com") return j({});
  if (u.host === "firestore.googleapis.com") {
    if (p.endsWith(":listCollectionIds")) return j({ collectionIds: ["posts"] });
    if (p.endsWith("/documents/drafts")) return j({ documents: [fsDoc("d1", { title: { stringValue: "Hidden" } })] });
  }
  return j({ error: { message: `unexpected ${b.method} ${b.url}` } }, 404);
});
// Visitors' read (public web key): posts are open, drafts are blocked by the rules.
const publicReads = [];
await ctx.route(/^https:\/\/firestore\.googleapis\.com\//, (route) => {
  const u = new URL(route.request().url()); publicReads.push(u.pathname + u.search);
  if (u.pathname.endsWith("/documents/posts")) return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(POSTS) });
  return route.fulfill({ status: 403, contentType: "application/json", body: JSON.stringify({ error: { code: 403, message: "Missing or insufficient permissions." } }) });
});

const step = async (name, fn) => { try { await fn(); } catch (e) { check(`${name} (step crashed)`, false, String(e.message).split("\n").slice(0, 3).join(" / ")); } };
const wait = (ms = 300) => page.waitForTimeout(ms);
const proj = () => page.evaluate(() => window.__nbStudio.getState().project);
const until = async (fn, ms = 15000) => { for (let t = 0; t < ms; t += 150) { try { if (await fn()) return true; } catch { /* not yet */ } await wait(150); } return false; };
const P = ".live-data";
const openService = async (id) => {
  await page.click(".nav-row:has-text('Add live data')"); await wait(250);
  if (await page.locator(`${P} button.back`).count()) { await page.click(`${P} button.back`); await wait(200); }
  await page.click(`${P} [data-service='${id}']`); await wait(250);
};
const connectOne = async (label) => {
  await Promise.all([page.waitForEvent("popup"), page.click(`${P} button:has-text('Connect ${label}')`)]);
};
const pickProject = async (svc, name) => {
  await until(async () => (await page.locator(`${P} [data-backend-picker='${svc}']`).count()) === 1);
  await page.click(`${P} [data-backend-picker='${svc}'] button:has-text('Choose project')`);
  await until(async () => (await page.locator(`${P} [data-backend-picker='${svc}'] button:has-text('${name}')`).count()) === 1);
  await page.click(`${P} [data-backend-picker='${svc}'] button:has-text('${name}')`);
};
const preview = (name) => page.locator(`${P} [data-preview='${name}']`);
const addIt = async () => { await page.click(`${P} button:has-text('Add to my app')`); await wait(400); };
const added = async (service) => {
  const p = await proj();
  const v = p.logic.state.filter((s) => s.source?.service === service).pop();
  if (!v) return { v: null };
  const conn = p.integrations.find((c) => c.id === v.source.connection);
  const ep = conn?.api?.endpoints?.find((e) => e.id === v.source.endpoint) ?? conn?.endpoints?.find((e) => e.id === v.source.endpoint);
  const action = p.logic.actions.find((a) => JSON.stringify(a).includes(v.source.endpoint));
  const loads = !!action && JSON.stringify(p).includes(`"kind":"load","action":"${action.id}"`);
  return { v, conn, ep, action, loads, p };
};

await page.goto(`http://localhost:${STUDIO}/`); await wait(400);
await page.evaluate((url) => localStorage.setItem("nb.connectServer", JSON.stringify({ url, relayKey: "" })), BASE);
await page.click(".tpl--blank"); await wait(1000);
await page.evaluate(() => window.__nbStudio.getState().setWorkspace("data")); await wait(300);

await step("Data page: Add live data", async () => {
  await page.click(".nav-row:has-text('Add live data')"); await wait(300);
  check("five sources offered", (await page.locator(`${P} [data-service]`).count()) === 5);
  const logos = await page.evaluate(() => [...document.querySelectorAll(".live-data__service [data-logo]")].map((e) => e.getAttribute("data-logo")).join(","));
  check("each with its real brand logo", logos === "google-sheets,airtable,notion,supabase,firebase", logos);
  await page.screenshot({ path: join(shots, "v10j-services.png") });
});

await step("Google Sheets", async () => {
  await page.click(`${P} [data-service='google-sheets']`); await wait(250);
  await connectOne("Google Sheets");
  check("signed in to Sheets", await until(async () => (await page.locator(`${P} input[aria-label='Sheet link']`).count()) === 1));
  await page.fill(`${P} input[aria-label='Sheet link']`, "https://docs.google.com/spreadsheets/d/nope/edit");
  await page.click(`${P} button:has-text('Open')`);
  check("bad link explained", await until(async () => ((await page.locator(`${P} .int-err`).textContent()) ?? "").includes("/spreadsheets/d/")));
  await page.fill(`${P} input[aria-label='Sheet link']`, `https://docs.google.com/spreadsheets/d/${SHEET}/edit#gid=0`);
  await page.click(`${P} button:has-text('Open')`);
  check("tabs listed with row counts", await until(async () => (await page.locator(`${P} button:has-text('Menu')`).count()) === 1 && ((await page.locator(`${P} .live-data__pick`).textContent()) ?? "").includes("3 rows")));
  await page.click(`${P} button:has-text('Empty')`);
  check("empty tab explained", await until(async () => ((await page.locator(`${P} .int-err`).textContent()) ?? "").includes("row 1")));
  await page.click(`${P} button:has-text('Menu')`);
  check("preview shows the records", await until(async () => (await preview("Menu").count()) === 1 && (await preview("Menu").locator("tbody tr").count()) === 3));
  const head = (await preview("Menu").locator("thead").textContent()) ?? "";
  check("fields from row 1, typed", /name.*text/i.test(head) && /price.*number/i.test(head) && /vegan.*yes\/no/i.test(head), head);
  await page.screenshot({ path: join(shots, "v10j-sheets.png") });
  await addIt();
  const r = await added("google-sheets");
  check("list var added with fields", r.v?.type === "list" && r.v.fields.map((f) => `${f.key}:${f.type}`).join(",") === "name:string,price:number,vegan:boolean", JSON.stringify(r.v));
  check("source remembered", r.v?.source.label === "Kiln menu");
  check("request reads the tab, rows shape", r.ep?.shape === "rows" && r.ep?.path.includes(SHEET) && r.ep?.itemsPath === "values", JSON.stringify(r.ep));
  check("loads when the page opens", r.loads);
  check("listed under Live data", await until(async () => (await page.locator(`[data-live-source='${r.v?.key}']`).count()) === 1));
  check("…with the Sheets logo", (await page.locator(`[data-live-source='${r.v?.key}'] [data-logo='google-sheets']`).count()) === 1);
  check("its details say where it's from", await until(async () => ((await page.locator(`[data-source-note='${r.v?.key}']`).textContent()) ?? "").includes("Google Sheets · Kiln menu")));
});

await step("Airtable", async () => {
  await openService("airtable");
  await connectOne("Airtable");
  await until(async () => (await page.locator(`${P} button:has-text('Show my bases')`).count()) === 1);
  await page.click(`${P} button:has-text('Show my bases')`);
  await until(async () => (await page.locator(`${P} button:has-text('Kiln ops')`).count()) === 1);
  await page.click(`${P} button:has-text('Kiln ops')`);
  check("tables listed", await until(async () => (await page.locator(`${P} button:has-text('Staff')`).count()) === 1));
  await page.click(`${P} button:has-text('Staff')`);
  check("preview", await until(async () => (await preview("Staff").locator("tbody tr").count()) === 2));
  const txt = (await preview("Staff").textContent()) ?? "";
  check("Airtable names become keys", txt.includes("fullName") && txt.includes("Asha"), txt.slice(0, 200));
  await addIt();
  const r = await added("airtable");
  check("fields typed from the schema", JSON.stringify(r.v?.fields) === JSON.stringify([{ key: "id", type: "string" }, { key: "fullName", type: "string" }, { key: "hours", type: "number" }, { key: "active", type: "boolean" }]), JSON.stringify(r.v?.fields));
  check("airtable shape + 100 per page", r.ep?.shape === "airtable" && r.ep?.path === "/appKiln/tblStaff" && JSON.stringify(r.ep?.query).includes("100"));
  check("loads on open", r.loads);
});

await step("Notion", async () => {
  await openService("notion");
  await connectOne("Notion");
  await until(async () => (await page.locator(`${P} button:has-text('Show my databases')`).count()) === 1);
  // The button can re-render right as the connection lands: click again until the list shows.
  await until(async () => { if ((await page.locator(`${P} button:has-text('Events')`).count()) === 1) return true; await page.click(`${P} button:has-text('Show my databases')`, { timeout: 1500 }).catch(() => {}); await wait(600); return (await page.locator(`${P} button:has-text('Events')`).count()) === 1; });
  check("databases listed + share tip", await until(async () => (await page.locator(`${P} button:has-text('Events')`).count()) === 1) && ((await page.locator(`${P} .live-data__pick`).textContent()) ?? "").includes("Connections"));
  await page.click(`${P} button:has-text('Events')`);
  check("preview", await until(async () => ((await preview("Events").textContent()) ?? "").includes("Latte art")));
  await addIt();
  const r = await added("notion");
  check("fields", r.v?.fields.map((f) => `${f.key}:${f.type}`).join(",") === "id:string,name:string,seats:number,date:string", JSON.stringify(r.v?.fields));
  check("POST query, notion shape", r.ep?.method === "POST" && r.ep?.shape === "notion" && r.ep?.path === "/databases/db-events/query");
});

await step("Supabase", async () => {
  await openService("supabase");
  await connectOne("Supabase");
  await pickProject("supabase", "Kiln");
  await until(async () => (await page.locator(`${P} button:has-text('Show my tables')`).count()) === 1);
  await page.click(`${P} button:has-text('Show my tables')`);
  check("tables listed, private marked", await until(async () => (await page.locator(`${P} button:has-text('menu')`).count()) === 1 && ((await page.locator(`${P} button:has-text('notes')`).textContent()) ?? "").includes("private")));
  await page.click(`${P} button:has-text('notes')`);
  check("private table warned", await until(async () => ((await page.locator(`${P} .live-data__warn`).textContent()) ?? "").includes("private")));
  await page.click(`${P} button:has-text('Let everyone read it')`);
  check("read rule created", await until(async () => sql.some((q) => q.startsWith("create policy") && q.includes('public."notes"') && q.includes("to anon"))));
  check("warning cleared", await until(async () => (await page.locator(`${P} .live-data__warn`).count()) === 0));
  await page.click(`${P} button:has-text('menu')`);
  check("preview", await until(async () => (await preview("menu").locator("tbody tr").count()) === 2));
  await addIt();
  const r = await added("supabase");
  check("public REST connection with the anon key", r.conn?.api?.baseUrl === "https://kilnabcdefghijkl.supabase.co/rest/v1" && r.conn?.api?.auth === "none" && JSON.stringify(r.conn?.api?.headers).includes("eyJ.anon"), JSON.stringify(r.conn?.api));
  check("no service key in the project", !JSON.stringify(r.p).includes("eyJ.svc"));
  check("column types", r.v?.fields.map((f) => `${f.key}:${f.type}`).join(",") === "id:number,item:string,price:number");
  // A second table reuses the same connection.
  await openService("supabase");
  await until(async () => (await page.locator(`${P} button:has-text('Show my tables')`).count()) === 1);
  await page.click(`${P} button:has-text('Show my tables')`);
  await until(async () => (await page.locator(`${P} button:has-text('notes')`).count()) === 1);
  await page.click(`${P} button:has-text('notes')`);
  await until(async () => (await preview("notes").count()) === 1);
  await addIt();
  const p = await proj();
  check("one Supabase connection for both tables", p.integrations.filter((c) => c.api?.baseUrl === "https://kilnabcdefghijkl.supabase.co/rest/v1").length === 1);
});

await step("Firestore", async () => {
  await openService("firebase");
  await connectOne("Firebase");
  await pickProject("firebase", "Kiln FB");
  await until(async () => (await page.locator(`${P} button:has-text('Show my collections')`).count()) === 1);
  await page.click(`${P} button:has-text('Show my collections')`);
  check("collections listed", await until(async () => (await page.locator(`${P} button:has-text('posts')`).count()) === 1));
  await page.fill(`${P} input[aria-label='Collection name']`, "drafts");
  await page.click(`${P} button:has-text('Read')`);
  check("blocked by rules: warned, preview still shown", await until(async () => ((await page.locator(`${P} .live-data__warn`).textContent()) ?? "").includes("rules") && ((await preview("drafts").textContent()) ?? "").includes("Hidden")));
  await page.click(`${P} button:has-text('posts')`);
  check("preview, no warning", await until(async () => (await preview("posts").locator("tbody tr").count()) === 2 && (await page.locator(`${P} .live-data__warn`).count()) === 0));
  check("checked with the public key", publicReads.some((x) => x.includes("/documents/posts") && x.includes("key=AIzaKiln")));
  await page.screenshot({ path: join(shots, "v10j-firestore.png") });
  await addIt();
  const r = await added("firebase");
  check("fields from documents", r.v?.fields.map((f) => `${f.key}:${f.type}`).join(",") === "id:string,title:string,likes:number,pinned:boolean", JSON.stringify(r.v?.fields));
  check("firestore shape + web key", r.ep?.shape === "firestore" && JSON.stringify(r.ep?.query).includes("AIzaKiln") && r.conn?.api?.auth === "none");
});

await step("All five listed", async () => {
  check("five live sources on the Data page", (await page.locator("[data-live-source]").count()) === 6);
  await page.screenshot({ path: join(shots, "v10j-list.png") });
});

check("no page errors", errors.length === 0, errors.join(" | "));
const failed = results.filter((x) => !x).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
if (failed && connectErr) console.log("connect stderr:", connectErr.slice(-800));
await browser.close(); server.close(); mock.close(); connect.kill();
process.exit(failed ? 1 : 0);
