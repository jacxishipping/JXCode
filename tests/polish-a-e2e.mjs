// Polish pass A: the top bar fits at every width (folds into More instead of overlapping), More works,
// Escape closes the top sheet even while typing in it, and only the top one.
import { createRequire } from "node:module";
import http from "node:http";
import { readFileSync, mkdirSync } from "node:fs";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const html = readFileSync(process.argv[2]);
const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
const PORT = 4417;
const results = []; const check = (n, ok, d = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${n}${d ? " :: " + String(d).slice(0, 300) : ""}`); };
const step = async (name, fn) => { try { await fn(); } catch (e) { check(`${name} (step crashed)`, false, String(e.message).split("\n").slice(0, 3).join(" / ")); } };
const srv = http.createServer((q, r) => { r.writeHead(200, { "content-type": "text/html" }); r.end(html); }).listen(PORT);
const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome" });
const errors = [];
const ctx = await browser.newContext({ viewport: { width: 1920, height: 900 } });
await ctx.route(/picsum|wren\.osian\.tech|fonts\.googleapis|fonts\.gstatic/, (r) => r.fulfill({ status: 200, contentType: "text/css", body: "/* stub */" }));
const pg = await ctx.newPage(); pg.setDefaultTimeout(8000); pg.on("pageerror", (e) => errors.push(e.message));
await pg.goto(`http://localhost:${PORT}/`); await pg.waitForTimeout(500);
await pg.click(".tpl--meridian"); await pg.waitForTimeout(1500);
const bar = () => pg.evaluate(() => {
  const h = document.querySelector(".topbar");
  const g = [...h.children].filter((c) => c.offsetParent !== null).map((c) => c.getBoundingClientRect());
  const ctl = [...h.querySelectorAll("button, select")].filter((b) => b.getBoundingClientRect().width > 0).map((b) => b.getBoundingClientRect());
  let overlap = 0;
  for (let i = 0; i < ctl.length; i++) for (let j = i + 1; j < ctl.length; j++) { const a = ctl[i], b = ctl[j]; if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 3 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 3) overlap++; }
  const out = ctl.filter((r) => r.right > innerWidth + 1 || r.left < -1).length;
  const gaps = g.slice(1).map((r, i) => r.left - g[i].right);
  return { fit: Number(h.dataset.fit), overlap, out, minGap: Math.min(...gaps), more: !!h.querySelector("[data-more]") };
});

await step("fits at every width", async () => {
  const seen = [];
  for (const w of [1920, 1680, 1440, 1280, 1180, 1024, 900, 780]) {
    await pg.setViewportSize({ width: w, height: 900 }); await pg.waitForTimeout(600);
    const b = await bar(); seen.push(`${w}:${b.fit}`);
    check(`${w}px: nothing overlaps or falls off`, b.overlap === 0 && b.out === 0 && b.minGap >= 4, JSON.stringify(b));
  }
  const lv = seen.map((x) => Number(x.split(":")[1]));
  check("narrower never folds less", lv.every((v, i) => !i || v >= lv[i - 1]), seen.join(" "));
  check("a wide screen keeps (nearly) everything", lv[0] <= 3, seen.join(" "));
  await pg.setViewportSize({ width: 1920, height: 900 }); await pg.waitForTimeout(600);
  check("widening unfolds again", (await bar()).fit <= 3);
});

await step("More menu", async () => {
  await pg.setViewportSize({ width: 1024, height: 800 }); await pg.waitForTimeout(600);
  await pg.click("[data-more]");
  check("menu opens on top of everything", await pg.locator("[data-more-menu]").isVisible());
  const items = await pg.locator("[data-more-item]").evaluateAll((els) => els.map((e) => e.dataset.moreItem));
  check("holds what the bar folded", items.includes("board") && items.includes("code"), items.join(","));
  await pg.click("[data-more-item='code']"); await pg.waitForTimeout(400);
  check("an item works + menu closes", (await pg.evaluate(() => window.__nbStudio.getState().codeView)) === true && !(await pg.locator("[data-more-menu]").count()));
  await pg.evaluate(() => window.__nbStudio.getState().setCodeView(false));
  await pg.click("[data-more]"); await pg.keyboard.press("Escape"); await pg.waitForTimeout(200);
  check("Escape closes it", !(await pg.locator("[data-more-menu]").count()));
  await pg.click("[data-more]"); await pg.mouse.click(300, 500); await pg.waitForTimeout(200);
  check("tapping outside closes it", !(await pg.locator("[data-more-menu]").count()));
  await pg.evaluate(() => window.__nbStudio.getState().select(null));
});

await step("Escape and sheets", async () => {
  await pg.setViewportSize({ width: 1440, height: 900 }); await pg.waitForTimeout(500);
  await pg.evaluate(() => window.__nbStudio.getState().setSheet("aipaste"));
  await pg.locator("[data-ai-paste] textarea").first().click();
  await pg.keyboard.type("<div>");
  await pg.keyboard.press("Escape"); await pg.waitForTimeout(500);
  check("closes while typing in it", (await pg.evaluate(() => window.__nbStudio.getState().sheet)) === null);
  const sel = await pg.evaluate(() => { const s = window.__nbStudio.getState(); const id = s.project.pages[0].root.children[1].id; s.select(id); s.setSheet("branches"); return id; });
  await pg.waitForTimeout(300);
  await pg.keyboard.press("Escape"); await pg.waitForTimeout(400);
  const after = await pg.evaluate(() => ({ sheet: window.__nbStudio.getState().sheet, sel: window.__nbStudio.getState().selectedId }));
  check("only the sheet closes (selection stays)", after.sheet === null && after.sel === sel, JSON.stringify(after));
  await pg.keyboard.press("Escape"); await pg.waitForTimeout(200);
  check("next Escape goes back to the canvas as before", (await pg.evaluate(() => window.__nbStudio.getState().selectedId)) !== sel);
  await pg.screenshot({ path: `${shots}/bar-1440.png`, clip: { x: 0, y: 0, width: 1440, height: 60 } });
});

check("no page errors", !errors.length, errors.join(" | "));
console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
await browser.close(); srv.close();
process.exit(results.every(Boolean) ? 0 : 1);
