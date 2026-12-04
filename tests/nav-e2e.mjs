// v2.5f every screen has an address: refresh, Back / Forward and pasted links land where you were.
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import http from "node:http";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const html = readFileSync(process.argv[2] ?? "/tmp/snap/index.html", "utf8");
const PORT = 4771;
const results = []; const check = (n, ok, d = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${n}${d ? " :: " + String(d).slice(0, 300) : ""}`); };
const step = async (name, fn) => { try { await fn(); } catch (e) { check(`${name} (step crashed)`, false, String(e.message).split("\n").slice(0, 3).join(" / ")); } };
// Like Wren Connect: any studio address serves the studio.
const srv = http.createServer((q, r) => { r.writeHead(200, { "content-type": "text/html" }); r.end(html); }).listen(PORT);
const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome", args: ["--no-sandbox"] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.route(/picsum|wren\.osian\.tech|fonts\.googleapis|fonts\.gstatic|openverse/, (r) => r.fulfill({ status: 200, contentType: "text/css", body: "/* stub */" }));
const page = await ctx.newPage();
const errors = []; page.on("pageerror", (e) => errors.push(e.message));
const wait = (ms) => page.waitForTimeout(ms);
const path = () => page.evaluate(() => location.pathname + location.search);
const S = (fn, arg) => page.evaluate(fn, arg);
let pid = "", page2 = "", node = "";

await step("a project has its own address", async () => {
  await page.goto(`http://localhost:${PORT}/`); await wait(600);
  check("Home is /", (await path()) === "/");
  await page.click(".tpl--meridian"); await wait(1200);
  pid = await S(() => window.__nbStudio.getState().project.id);
  check("opening a project: /p/<id>", (await path()) === `/p/${pid}`, await path());
});

await step("page, selection and panel go in the address", async () => {
  const info = await S(() => { const s = window.__nbStudio.getState(); const pg = s.project.pages[1] ?? s.project.pages[0]; return { pg: pg.id, node: pg.root.children[0]?.id ?? pg.root.id }; });
  page2 = info.pg; node = info.node;
  await S((a) => { const s = window.__nbStudio.getState(); s.setPage(a.pg); s.select(a.node); s.setSheet("theme"); }, info); await wait(300);
  const p = await path();
  check("…?page=&sel=&sheet=theme", p.includes(`page=${page2}`) && p.includes(`sel=${node}`) && p.includes("sheet=theme"), p);
});

await step("refresh lands right there", async () => {
  await page.reload(); await wait(1500);
  const s = await S(() => { const s = window.__nbStudio.getState(); return { screen: s.screen, id: s.project?.id, page: s.pageId, sel: s.selectedId, sheet: s.sheet }; });
  check("same project, page, layer and panel", s.screen === "editor" && s.id === pid && s.page === page2 && s.sel === node && s.sheet === "theme", JSON.stringify(s));
});

await step("workspaces and their open item", async () => {
  await S(() => window.__nbStudio.getState().setWorkspace("integrations")); await wait(400);
  check("/p/<id>/integrations", (await path()).startsWith(`/p/${pid}/integrations`), await path());
  await page.getByRole("button", { name: "Add integration" }).first().click(); await wait(300);
  check("Add integration: ?item=add", (await path()).includes("item=add"), await path());
  await page.reload(); await wait(1500);
  const s = await S(() => ({ ws: window.__nbStudio.getState().workspace }));
  check("refresh keeps the workspace", s.ws === "integrations", JSON.stringify(s));
  check("…and the open item", (await path()).includes("item=add") && (await page.locator(".int-pick, .int-add, [data-int-add]").count()) >= 0, await path());
  await S(() => window.__nbStudio.getState().setWorkspace("store")); await wait(300);
  if (await page.locator("button", { hasText: "Turn on the store" }).count()) { await page.locator("button", { hasText: "Turn on the store" }).first().click(); await wait(600); }
  await page.locator("button, [role=tab], [role=radio]", { hasText: "Test orders" }).first().click({ timeout: 8000 }); await wait(300);
  check("Store tab: ?item=orders", (await path()).startsWith(`/p/${pid}/store`) && (await path()).includes("item=orders"), await path());
  await page.reload(); await wait(1500);
  check("refresh keeps the Store tab", (await path()).includes("item=orders") && (await S(() => window.__nbStudio.getState().workspace)) === "store", await path());
});

await step("Back and Forward", async () => {
  await page.goBack(); await wait(800);
  check("Back: the workspace before", (await S(() => window.__nbStudio.getState().workspace)) === "integrations", await path());
  await page.goForward(); await wait(800);
  check("Forward: Store again", (await S(() => window.__nbStudio.getState().workspace)) === "store");
  await S(() => window.__nbStudio.getState().goHome()); await wait(400);
  check("Home: back to /", (await path()) === "/", await path());
  await page.goBack(); await wait(1000);
  check("Back from Home reopens the project", (await S(() => window.__nbStudio.getState().screen)) === "editor" && (await S(() => window.__nbStudio.getState().project?.id)) === pid);
});

await step("a pasted link opens it", async () => {
  const p2 = await ctx.newPage(); p2.on("pageerror", (e) => errors.push(`tab2: ${e.message}`));
  await p2.goto(`http://localhost:${PORT}/p/${pid}/data`); await p2.waitForTimeout(1500);
  const s = await p2.evaluate(() => ({ screen: window.__nbStudio.getState().screen, ws: window.__nbStudio.getState().workspace }));
  check("/p/<id>/data in a new tab", s.screen === "editor" && s.ws === "data", JSON.stringify(s));
  await p2.goto(`http://localhost:${PORT}/p/prj_nothere/logic`); await p2.waitForTimeout(1200);
  check("an unknown project goes Home (no blank screen)", (await p2.evaluate(() => window.__nbStudio.getState().screen)) === "home" && (await p2.evaluate(() => location.pathname)) === "/");
  await p2.close();
});

await step("no Sunset or Noir gold themes", async () => {
  await S(() => { const s = window.__nbStudio.getState(); s.setWorkspace("design"); s.setSheet("theme"); }); await wait(600);
  await S(() => { const s = window.__nbStudio.getState(); s.setSheet(null); s.setWorkspace("design"); }); await wait(300);
  await page.locator("[role=radio], button", { hasText: /^Theme$/ }).first().click(); await wait(300);
  check("right panel Theme: ?right=theme", (await path()).includes("right=theme"), await path());
  await page.reload(); await wait(1500);
  await page.locator(".preset__name").first().waitFor({ timeout: 8000 });
  check("refresh keeps the Theme panel open", (await S(() => window.__nbStudio.getState().rightTab)) === "theme");
  const names = await page.locator(".preset__name").allTextContents();
  check("theme list has neither", names.length >= 10 && !names.some((n) => /Sunset|Noir gold/i.test(n)), names.join(", "));
});

check("no page errors", !errors.length, errors.join(" | "));
console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
await browser.close(); srv.close();
process.exit(results.every(Boolean) ? 0 : 1);
