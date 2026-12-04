// Polish pass: measure layout problems across widths instead of eyeballing them.
//  - page overflow (horizontal scroll), - overlapping controls in bars, - clipped labels, - small tap targets on phones
import { createRequire } from "node:module";
import http from "node:http";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const html = readFileSync(process.argv[2]);
const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
const PORT = 4430;
const srv = http.createServer((q, r) => { r.writeHead(200, { "content-type": "text/html" }); r.end(html); }).listen(PORT);
const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome" });
const WIDTHS = [[320, 740, "small-phone"], [390, 844, "phone"], [768, 1024, "tablet"], [1024, 768, "small-laptop"], [1280, 800, "laptop"], [1440, 900, "desktop"]];
const SCREENS = [
  ["home", async () => {}],
  ["editor", async (pg) => { await pg.click(".tpl--meridian"); await pg.waitForTimeout(1500); }],
  ["sheet-settings", async (pg) => { await pg.evaluate(() => window.__nbStudio.getState().setSheet("settings")); await pg.waitForTimeout(500); }],
  ["sheet-branches", async (pg) => { await pg.evaluate(() => window.__nbStudio.getState().setSheet("branches")); await pg.waitForTimeout(500); }],
  ["sheet-aipaste", async (pg) => { await pg.evaluate(() => window.__nbStudio.getState().setSheet("aipaste")); await pg.waitForTimeout(500); }],
  ["sheet-comments", async (pg) => { await pg.evaluate(() => window.__nbStudio.getState().setSheet("comments")); await pg.waitForTimeout(500); }],
  ["preview", async (pg) => { await pg.evaluate(() => { window.__nbStudio.getState().setSheet(null); window.__nbStudio.getState().setMode?.("preview"); }); await pg.waitForTimeout(600); }],
];
const report = [];
for (const [w, h, label] of WIDTHS) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: w < 800, isMobile: w < 500 });
  await ctx.route(/picsum|wren\.osian\.tech|fonts\.googleapis|fonts\.gstatic|unsplash/, (r) => r.fulfill({ status: 200, contentType: "text/css", body: "/* stub */" }));
  const pg = await ctx.newPage(); pg.setDefaultTimeout(8000);
  await pg.goto(`http://localhost:${PORT}/`); await pg.waitForTimeout(600);
  for (const [name, go] of SCREENS) {
    try { await go(pg); } catch (e) { report.push({ w: label, screen: name, kind: "step", detail: String(e.message).split("\n")[0] }); continue; }
    const found = await pg.evaluate(({ phone }) => {
      const out = [];
      const vis = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none" && +s.opacity > 0.05; };
       const label = (el) => (el.getAttribute("aria-label") || el.getAttribute("title") || el.textContent || el.className || el.tagName).toString().trim().replace(/\s+/g, " ").slice(0, 40);
       if (document.documentElement.scrollWidth > innerWidth + 1) out.push({ kind: "page-overflow", detail: `${document.documentElement.scrollWidth} > ${innerWidth}` });
       const home = document.querySelector(".home");
       if (home && home.clientWidth > 0 && home.scrollWidth > home.clientWidth + 1) out.push({ kind: "home-overflow", detail: `${home.scrollWidth} > ${home.clientWidth}` });
      // Controls overlapping each other inside bars / sheets headers
      const bars = [...document.querySelectorAll(".topbar, .sheet__head, .stagebar, .bottom-bar, .lib-tabs, [class*='toolbar']")];
      for (const bar of bars) {
        const ctl = [...bar.querySelectorAll("button, a, select, input, .seg, .pill")].filter(vis).filter((el) => !el.closest(".seg") || el.classList.contains("seg"));
        for (let i = 0; i < ctl.length; i++) for (let j = i + 1; j < ctl.length; j++) {
          const a = ctl[i].getBoundingClientRect(), b = ctl[j].getBoundingClientRect();
          if (ctl[i].contains(ctl[j]) || ctl[j].contains(ctl[i])) continue;
          const ix = Math.min(a.right, b.right) - Math.max(a.left, b.left), iy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
          if (ix > 3 && iy > 3) out.push({ kind: "overlap", detail: `${label(ctl[i])} × ${label(ctl[j])}` });
        }
        const br = bar.getBoundingClientRect();
        for (const el of ctl) { const r = el.getBoundingClientRect(); if (r.right > Math.min(br.right, innerWidth) + 2 || r.left < Math.max(br.left, 0) - 2) out.push({ kind: "off-bar", detail: label(el) }); }
      }
      // Clipped single-line labels
      for (const el of document.querySelectorAll("button, .pill, .seg__opt, label, h1, h2, h3, .lib-group__title")) {
        if (!vis(el)) continue;
        const s = getComputedStyle(el);
        if ((s.whiteSpace === "nowrap" || s.textOverflow === "ellipsis" || s.overflow === "hidden") && el.scrollWidth > el.clientWidth + 2 && el.textContent.trim().length > 2 && s.textOverflow !== "ellipsis") out.push({ kind: "clipped", detail: label(el) });
      }
      if (phone) for (const el of document.querySelectorAll("button, a[href], select, input[type=checkbox]")) {
        if (!vis(el) || el.closest("iframe")) continue;
        const r = el.getBoundingClientRect();
        if (r.width < 28 || r.height < 28) out.push({ kind: "small-target", detail: `${label(el)} ${Math.round(r.width)}×${Math.round(r.height)}` });
      }
      return out;
    }, { phone: w < 500 });
    const seen = new Set();
    for (const f of found) { const k = f.kind + f.detail; if (seen.has(k)) continue; seen.add(k); report.push({ w: label, screen: name, ...f }); }
    await pg.screenshot({ path: `${shots}/${label}-${name}.png` });
  }
  await ctx.close();
}
writeFileSync(`${shots}/report.json`, JSON.stringify(report, null, 2));
const by = {};
for (const r of report) { const k = `${r.w} ${r.screen} ${r.kind}`; by[k] = (by[k] ?? 0) + 1; }
console.log(Object.entries(by).map(([k, v]) => `${v}\t${k}`).join("\n"));
await browser.close(); srv.close();
