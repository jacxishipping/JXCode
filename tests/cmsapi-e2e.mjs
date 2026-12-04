// v2.3a Data → collection: Export CSV downloads the records, the CMS API switch shows the address.
import { createRequire } from "node:module";
import http from "node:http";
import { readFileSync, mkdirSync } from "node:fs";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const html = readFileSync(process.argv[2]);
const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
const PORT = 4471;
const results = []; const check = (n, ok, d = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${n}${d ? " :: " + String(d).slice(0, 300) : ""}`); };
const srv = http.createServer((q, r) => { r.writeHead(200, { "content-type": "text/html" }); r.end(html); }).listen(PORT);
const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome" });
const errors = [];
for (const [w, h] of [[1440, 900], [390, 844]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, acceptDownloads: true });
  await ctx.route(/picsum|wren\.osian\.tech|fonts\.googleapis|fonts\.gstatic/, (r) => r.fulfill({ status: 200, contentType: "text/css", body: "/* stub */" }));
  const page = await ctx.newPage(); page.setDefaultTimeout(8000); page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`http://localhost:${PORT}/`); await page.waitForTimeout(500);
  await page.click(".tpl--meridian"); await page.waitForTimeout(1500);
  const id = await page.evaluate(() => {
    const st = window.__nbStudio.getState();
    st.commit((p) => ({ ...p, version: p.version + 1, data: { ...p.data, collections: [...p.data.collections, { id: "posts", name: "Blog Posts", fields: [{ key: "name", label: "Name", type: "text" }, { key: "views", label: "Views", type: "number" }], seed: [{ name: "Hello, world", views: 3 }, { name: "Second", views: 9 }] }] } }));
    st.setWorkspace("data"); st.setDataSel({ kind: "collection", id: "posts" }); return "posts";
  });
  await page.waitForTimeout(600);
  const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 5000 }).catch(() => null), page.getByRole("button", { name: "Export CSV" }).click()]);
  const text = dl ? readFileSync(await dl.path(), "utf8") : "";
  check(`${w}: Export CSV downloads the records`, dl?.suggestedFilename() === "blog-posts.csv" && text.startsWith("Name,Views\r\n") && text.includes('"Hello, world",3'), dl?.suggestedFilename() + " " + JSON.stringify(text));
  await page.getByRole("switch", { name: "Public API" }).click(); await page.waitForTimeout(300);
  const on = await page.evaluate(() => window.__nbStudio.getState().project.data.collections.find((c) => c.id === "posts").api);
  check(`${w}: switch turns the API on`, on === true);
  check(`${w}: shows the address`, (await page.locator("[data-cms-url]").innerText()).endsWith("/api/cms/blog-posts"));
  const sw = await page.evaluate(() => document.documentElement.scrollWidth);
  check(`${w}: no sideways scroll`, sw <= w + 1, String(sw));
  await page.screenshot({ path: `${shots}/cms-${w}.png` });
  await ctx.close();
}
check("no page errors", errors.length === 0, errors.join(" | "));
console.log(`${results.filter(Boolean).length}/${results.length} passed`);
await browser.close(); srv.close();
process.exit(results.every(Boolean) ? 0 : 1);
