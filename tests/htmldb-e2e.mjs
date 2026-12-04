// v2.5b plain HTML export: collection lists on a live Wren Database collection show the starting records in the
// markup, then the database's own records once wren.js loads them; a non-live list stays as drawn.
import { createRequire } from "node:module";
import http from "node:http";
import { readFileSync, mkdirSync } from "node:fs";
import { extname } from "node:path";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const html = readFileSync(process.argv[2]);
const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
const PORT = 4741, API = 4742, SITE = 4743;
const results = []; const check = (n, ok, d = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${n}${d ? " :: " + String(d).slice(0, 300) : ""}`); };
const step = async (name, fn) => { try { await fn(); } catch (e) { check(`${name} (step crashed)`, false, String(e.message).split("\n").slice(0, 3).join(" / ")); } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const loads = [];
let field = "title";
const api = http.createServer((q, r) => {
  const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS" };
  if (q.method === "OPTIONS") { r.writeHead(204, cors); return r.end(); }
  loads.push(q.url);
  r.writeHead(200, { ...cors, "Content-Type": "application/json" });
  r.end(JSON.stringify({ items: [{ id: "r1", [field]: "From the database one" }, { id: "r2", [field]: "From the database two" }] }));
}).listen(API);
const srv = http.createServer((q, r) => { r.writeHead(200, { "content-type": "text/html" }); r.end(html); }).listen(PORT);
let files = {};
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".json": "application/json" };
const site = http.createServer((q, r) => {
  let p = decodeURIComponent(q.url.split("?")[0]).replace(/^\/+/, "");
  if (!p || p.endsWith("/")) p += "index.html";
  if (!(p in files) && `${p}/index.html` in files) p = `${p}/index.html`;
  if (!(p in files)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { "content-type": TYPES[extname(p)] ?? "application/octet-stream" }); r.end(files[p]);
}).listen(SITE);
const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome", args: ["--no-sandbox"] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
await ctx.route(/picsum|wren\.osian\.tech\/starter|fonts\.googleapis|fonts\.gstatic|unsplash/, (r) => r.fulfill({ status: 200, contentType: "text/css", body: "/* stub */" }));
const page = await ctx.newPage(); page.setDefaultTimeout(8000);
const errors = []; page.on("pageerror", (e) => errors.push(e.message));
await page.goto(`http://localhost:${PORT}/`); await wait(400);
await page.click(".tpl--meridian"); await wait(1500);
let route = "/", liveId = "";
await step("make the project's collection live and export plain HTML", async () => {
  const out = await page.evaluate((base) => {
    const p = structuredClone(window.__nbStudio.getState().project);
    const walk = (n, f, parent) => { f(n, parent); for (const c of n.children ?? []) walk(c, f, n); };
    let hit = null;
    for (const pg of p.pages) walk(pg.root, (n) => {
      if (hit || n.type !== "layout.collectionList" || !n.props.collection) return;
      let key = ""; walk(n, (x) => { for (const b of Object.values(x.bind ?? {})) { const m = /^item\.(\w+)$/.exec(String(b)); if (!key && m && (x.type === "element.heading" || x.type === "element.text")) key = m[1]; } });
      if (key) hit = { page: pg, node: n, key };
    });
    if (!hit) {
      // No list in the template: add a collection + a list on the home page.
      const col = { id: "c_notes", name: "Notes", slug: "notes", fields: [{ key: "title", label: "Title", type: "text" }], seed: [{ id: "n1", title: "Starting record" }] };
      p.data.collections.push(col);
      const home = p.pages.find((x) => x.route === "/");
      const node = { id: "n_list", type: "layout.collectionList", props: { collection: "c_notes" }, children: [{ id: "n_title", type: "element.heading", props: { text: "x", level: 3 }, bind: { text: "item.title" } }] };
      home.root.children.unshift(node);
      hit = { page: home, node, key: "title" };
    }
    const col = p.data.collections.find((c) => c.id === hit.node.props.collection);
    col.storage = "wren";
    p.data.database = { id: "db_t", base };
    hit.node.props.perPage = 0; hit.node.props.search = false;
    const files = window.__wrenHtmlSite(p);
    return { files, route: hit.page.route, id: hit.node.id, key: hit.key, collection: col.name };
  }, `http://127.0.0.1:${API}`);
  files = out.files; route = out.route; liveId = out.id; field = out.key;
  console.log("list", out.collection, "on", route, "field", field);
  const file = route === "/" ? "index.html" : `${route.replace(/^\//, "")}/index.html`;
  check("the list is drawn as a live loop", files[file]?.includes(`data-each="${liveId}"`), Object.keys(files).slice(0, 8).join(","));
  check("wren.js carries the live list", files[file]?.includes(`list_${liveId.replace(/\W/g, "_")}`) || Object.values(files).some((v) => typeof v === "string" && v.includes(`list_${liveId.replace(/\W/g, "_")}`)));
});
await step("the site shows the database's records", async () => {
  const sp = await ctx.newPage(); sp.on("pageerror", (e) => errors.push(`site: ${e.message}`));
  await sp.goto(`http://localhost:${SITE}${route}`); await wait(1500);
  const text = await sp.evaluate((id) => document.querySelector(`[data-each="${id}"]`)?.textContent ?? "", liveId);
  check("database rows replace the starting ones", text.includes("From the database one") && text.includes("From the database two"), text.slice(0, 200));
  const rows = await sp.evaluate((id) => document.querySelectorAll(`[data-each="${id}"] > wren-row:not([hidden])`).length, liveId);
  check("one row per record", rows === 2, String(rows));
  check("asked the right collection", loads.some((u) => /^\/db\/db_t\//.test(u)), loads.join(" "));
  await sp.screenshot({ path: `${shots}/htmldb.png` });
});
check("no page errors", !errors.length, errors.join(" | "));
await browser.close(); srv.close(); api.close(); site.close();
const pass = results.filter(Boolean).length;
console.log(`${pass}/${results.length} passed`);
process.exit(pass === results.length ? 0 : 1);
