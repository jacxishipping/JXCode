// v2.4e phone UI: the avatar photo sits on its circle, the page picker is never cut off, the More sheet is a list
// that fits the screen (every workspace reachable), sheets don't scroll sideways (tab strips may), Logic opens.
import { createRequire } from "node:module";
import http from "node:http";
import { readFileSync } from "node:fs";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium, devices } = require("playwright");
const html = readFileSync(process.argv[2]);
const results = []; const check = (n, ok, d = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${n}${d ? " :: " + String(d).slice(0, 300) : ""}`); };
const PIC = "data:image/svg+xml;base64," + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="#2f7d6d"/></svg>').toString("base64");
const srv = http.createServer((q, r) => { r.writeHead(200, { "Content-Type": "text/html" }); r.end(html); }).listen(4631);
const b = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome", args: ["--no-sandbox"] });
const errors = [];
for (const [name, dev] of [["360", devices["Galaxy S8"]], ["390", devices["iPhone 13"]], ["320", devices["iPhone SE"]]]) {
  const ctx = await b.newContext({ ...dev, deviceScaleFactor: 1 });
  const page = await ctx.newPage(); page.setDefaultTimeout(5000); page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("http://localhost:4631/"); await page.waitForTimeout(700);
  await page.evaluate((pic) => localStorage.setItem("nb.account", JSON.stringify({ base: "http://localhost:9", session: "s", user: { id: "u1", email: "d@x.in", name: "Dhyanam Shah", picture: pic } })), PIC);
  await page.reload(); await page.waitForTimeout(1000);
  const av = await page.evaluate(() => { const c = document.querySelector(".acct__chip").getBoundingClientRect(), i = document.querySelector(".acct__chip img").getBoundingClientRect(); return { dx: Math.abs(c.left - i.left), dy: Math.abs(c.top - i.top), dw: Math.abs(c.width - i.width), right: c.right, W: innerWidth }; });
  check(`${name}: avatar photo covers its circle`, av.dx < 1 && av.dy < 1 && av.dw < 1, JSON.stringify(av));
  check(`${name}: avatar on screen`, av.right <= av.W - 4, JSON.stringify(av));
  await page.click(".tpl--meridian"); await page.waitForTimeout(1800);
  const pill = await page.evaluate(() => { const p = document.querySelector(".topbar .page-pill"), l = p.querySelector(".page-pill__label"), r = p.getBoundingClientRect(), bar = document.querySelector(".topbar__left").getBoundingClientRect(); return { full: l.scrollWidth <= l.clientWidth + 1, inBar: r.right <= bar.right + 1, w: Math.round(r.width) }; });
  check(`${name}: page picker shows the page name in full`, pill.full && pill.inBar && pill.w >= 60, JSON.stringify(pill));
  await page.locator("nav button, .tabbar button").filter({ hasText: /^More$/ }).first().click(); await page.waitForTimeout(700);
  const more = await page.evaluate(() => { const m = document.querySelector(".sheet__body > .more"); const rows = [...m.querySelectorAll(".nav-row")]; return { w: Math.round(m.getBoundingClientRect().width), W: innerWidth, rows: rows.length, right: Math.max(...rows.map((r) => r.getBoundingClientRect().right)), names: rows.map((r) => r.textContent) }; });
  check(`${name}: More sheet is a list that fits`, more.w <= more.W && more.right <= more.W, JSON.stringify({ w: more.w, right: more.right }));
  check(`${name}: every workspace is in More`, ["Data", "Logic", "Users", "Store", "Integrations"].every((n) => more.names.some((x) => x.includes(n))), more.names.length);
  await page.locator(".sheet__body > .more .nav-row").filter({ hasText: "Logic" }).first().click(); await page.waitForTimeout(900);
  check(`${name}: Logic opens`, await page.locator("text=Actions").first().isVisible().catch(() => false));
  await ctx.close();
}
check("no page errors", errors.length === 0, errors.join(" | "));
await b.close(); srv.close();
console.log(`${results.filter(Boolean).length}/${results.length} passed`);
process.exit(results.every(Boolean) ? 0 : 1);
