// Polish B audit: every workspace, the Inspector, Library, sheets on phones, light + dark. Measures instead of eyeballing:
// page overflow, clipped text, low contrast, small touch targets, overlapping controls.
import { createRequire } from "node:module";
import http from "node:http";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const html = readFileSync(process.argv[2]);
const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
const only = process.argv[4] ?? "";
const PORT = 4460;
const srv = http.createServer((q, r) => { r.writeHead(200, { "content-type": "text/html" }); r.end(html); }).listen(PORT);
const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome" });
const WIDTHS = [[390, 844, "phone"], [820, 1180, "tablet"], [1440, 900, "desktop"]];
const S = (fn) => async (pg) => { await pg.evaluate(fn); await pg.waitForTimeout(450); };
const SCREENS = [
  ["home", async () => {}],
  ["editor", async (pg) => { await pg.click(".tpl--meridian"); await pg.waitForTimeout(1500); }],
  ["inspector", S(() => { const s = window.__nbStudio.getState(); const pg = s.project.pages[0]; const h = JSON.stringify(pg.root).match(/"id":"(heading[^"]*|el[^"]*|text[^"]*)"/); const first = pg.root.children?.[0]?.children?.[0] ?? pg.root.children?.[0]; s.select((first ?? pg.root).id); if (innerWidth < 760) s.setSheet("inspect"); })],
  ["library", S(() => { const s = window.__nbStudio.getState(); s.select(null); s.setLeftTab("add"); if (innerWidth < 760) s.setSheet("add"); else s.setSheet(null); })],
  ["layers", S(() => { const s = window.__nbStudio.getState(); s.setLeftTab("layers"); if (innerWidth < 760) s.setSheet("layers"); else s.setSheet(null); })],
  ["theme", S(() => { const s = window.__nbStudio.getState(); s.setRightTab?.("theme"); s.setSheet(innerWidth < 760 ? "theme" : null); })],
  ["settings", S(() => window.__nbStudio.getState().setSheet("settings"))],
  ["motion", S(() => window.__nbStudio.getState().setSheet("motion"))],
  ["data", S(() => { const s = window.__nbStudio.getState(); s.setSheet(null); s.setWorkspace("data"); })],
  ["logic", S(() => window.__nbStudio.getState().setWorkspace("logic"))],
  ["users", S(() => window.__nbStudio.getState().setWorkspace("users"))],
  ["store", S(() => window.__nbStudio.getState().setWorkspace("store"))],
  ["integrations", S(() => window.__nbStudio.getState().setWorkspace("integrations"))],
  ["agents", S(() => window.__nbStudio.getState().setWorkspace("agents"))],
  ["analytics", S(() => window.__nbStudio.getState().setWorkspace("analytics"))],
  ["plugins", S(() => window.__nbStudio.getState().setWorkspace("plugins"))],
  ["more-menu", async (pg) => { await pg.evaluate(() => { const s = window.__nbStudio.getState(); s.setWorkspace("design"); s.setSheet(null); }); await pg.waitForTimeout(300); await pg.click("[data-more]"); await pg.waitForTimeout(400); }],
  ["palette", async (pg) => { await pg.keyboard.press("Escape"); await pg.evaluate(() => window.__nbStudio.getState().setPalette(true)); await pg.waitForTimeout(400); }],
  ["context-menu", async (pg) => { await pg.keyboard.press("Escape"); await pg.evaluate(() => { const s = window.__nbStudio.getState(); s.setPalette(false); const n = s.project.pages[0].root.children[0]; window.__nbStudio.setState({ ctxMenu: { x: 200, y: 200, nodeId: n.id } }); }); await pg.waitForTimeout(400); }],
  ["agent-pane", async (pg) => { await pg.keyboard.press("Escape"); await pg.evaluate(() => { window.__nbStudio.setState({ ctxMenu: null }); window.__nbStudio.getState().setWorkspace("design"); }); await pg.waitForTimeout(300); await pg.keyboard.press("Control+j"); await pg.waitForTimeout(500); }],
];
const report = [];
for (const theme of ["light", "dark"]) for (const [w, h, label] of WIDTHS) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: w < 900, isMobile: w < 500, colorScheme: theme });
  await ctx.route(/picsum|wren\.osian\.tech|fonts\.googleapis|fonts\.gstatic|unsplash/, (r) => r.fulfill({ status: 200, contentType: "text/css", body: "/* stub */" }));
  const pg = await ctx.newPage(); pg.setDefaultTimeout(8000);
  await pg.goto(`http://localhost:${PORT}/`); await pg.waitForTimeout(600);
  await pg.evaluate((t) => window.__nbStudio?.getState().setAppearance?.(t), theme);
  for (const [name, go] of SCREENS) {
    if (only && !only.split(",").includes(name)) { if (name === "editor") await go(pg); continue; }
    try { await go(pg); } catch (e) { report.push({ theme, w: label, screen: name, kind: "step", detail: String(e.message).split("\n")[0] }); continue; }
    const found = await pg.evaluate(({ touch }) => {
      const out = [];
      const vis = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none" && +s.opacity > 0.05 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth; };
      const inCanvas = (el) => !!el.closest("iframe, .canvas-frame, [data-canvas], .board, .site-preview");
      const name = (el) => { const c = (typeof el.className === "string" ? el.className : "").split(/\s+/).filter(Boolean).slice(0, 2).join("."); return `${el.tagName.toLowerCase()}${c ? "." + c : ""}`; };
      const label = (el) => (el.getAttribute("aria-label") || el.getAttribute("title") || el.textContent || "").trim().replace(/\s+/g, " ").slice(0, 36);
      if (document.documentElement.scrollWidth > innerWidth + 1) out.push({ kind: "page-overflow", sel: "html", detail: `${document.documentElement.scrollWidth} > ${innerWidth}` });
      const rgb = (c) => { const m = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?/.exec(c); return m ? [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : +m[4]] : null; };
      const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
      const bgOf = (el) => { let layers = []; for (let e = el; e; e = e.parentElement) { const s = getComputedStyle(e); if (s.backgroundImage !== "none") return null; const c = rgb(s.backgroundColor); if (c && c[3] > 0) { layers.push(c); if (c[3] >= 0.95) break; } } let base = [255, 255, 255]; if (layers.length && layers[layers.length - 1][3] < 0.95) base = document.documentElement.matches(".dark, [data-theme=dark]") || matchMedia("(prefers-color-scheme: dark)").matches ? [0, 0, 0] : [255, 255, 255]; for (const c of layers.reverse()) base = base.map((v, i) => v * (1 - c[3]) + c[i] * c[3]); return base; };
      const seen = new Set();
      for (const el of document.querySelectorAll("body *")) {
        if (!vis(el) || inCanvas(el) || el.closest("svg")) continue;
        const direct = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 1);
        const s = getComputedStyle(el);
        if (direct && !el.closest("[disabled], .is-disabled, [aria-disabled=true]") && el.tagName !== "OPTION") {
          const fg = rgb(s.color); const bg = bgOf(el);
          if (fg && bg) {
            const f = fg[3] < 1 ? fg.slice(0, 3).map((v, i) => v * fg[3] + bg[i] * (1 - fg[3])) : fg.slice(0, 3);
            const L1 = lum(f), L2 = lum(bg); const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
            const big = parseFloat(s.fontSize) >= 18 || (parseFloat(s.fontSize) >= 14 && +s.fontWeight >= 700);
            const need = big ? 3 : 4.5;
            const k = `contrast|${name(el)}`;
            if (ratio < need - 0.01 && !seen.has(k)) { seen.add(k); out.push({ kind: "contrast", sel: name(el), detail: `${ratio.toFixed(2)} < ${need} "${label(el)}" ${s.color} on rgb(${bg.map(Math.round)})` }); }
          }
          // clipped text: content wider than the box with no ellipsis
          if ((s.overflow === "hidden" || s.overflowX === "hidden" || s.overflowX === "clip") && el.scrollWidth > el.clientWidth + 2 && s.textOverflow !== "ellipsis") {
            const k = `clip|${name(el)}`; if (!seen.has(k)) { seen.add(k); out.push({ kind: "clipped", sel: name(el), detail: `"${label(el)}" ${el.scrollWidth}>${el.clientWidth}` }); }
          }
          // text spilling out of its box (visible overflow over neighbours)
          if (s.overflow === "visible" && el.scrollWidth > el.clientWidth + 6 && el.clientWidth > 0 && s.whiteSpace === "nowrap") {
            const k = `spill|${name(el)}`; if (!seen.has(k)) { seen.add(k); out.push({ kind: "spill", sel: name(el), detail: `"${label(el)}" ${el.scrollWidth}>${el.clientWidth}` }); }
          }
        }
        if (touch && el.matches("button, a[href], select, input:not([type=hidden]), [role=switch], [role=tab]") && !el.closest(".layer-tree, .layers, .code-view, .seg")) {
          const r = el.getBoundingClientRect();
          if ((r.height < 30 || r.width < 30) && !(el.tagName === "INPUT" && r.height >= 30)) { const k = `tap|${name(el)}`; if (!seen.has(k)) { seen.add(k); out.push({ kind: "small-target", sel: name(el), detail: `${Math.round(r.width)}×${Math.round(r.height)} "${label(el)}"` }); } }
        }
      }
      // Overlapping controls in the same container
      const onTop = (e) => { const r = e.getBoundingClientRect(); const t = document.elementFromPoint(Math.min(innerWidth - 1, Math.max(0, r.left + r.width / 2)), Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2))); return !!t && (t === e || e.contains(t) || t.contains(e)); };
      const ctls = [...document.querySelectorAll("button, select, input:not([type=hidden]), a[href]")].filter((e) => vis(e) && !inCanvas(e) && onTop(e));
      for (let i = 0; i < ctls.length; i++) for (let j = i + 1; j < ctls.length; j++) {
        const a = ctls[i], b = ctls[j]; if (a.contains(b) || b.contains(a)) continue;
        if (a.closest("[role=dialog], .sheet, .modal") !== b.closest("[role=dialog], .sheet, .modal")) continue;
        if (!!a.closest("[role=menu]") !== !!b.closest("[role=menu]")) continue;
        const A = a.getBoundingClientRect(), B = b.getBoundingClientRect();
        const ox = Math.min(A.right, B.right) - Math.max(A.left, B.left), oy = Math.min(A.bottom, B.bottom) - Math.max(A.top, B.top);
        if (ox > 4 && oy > 4) { const k = `ov|${name(a)}|${name(b)}`; if (!seen.has(k)) { seen.add(k); out.push({ kind: "overlap", sel: `${name(a)} × ${name(b)}`, detail: `"${label(a)}" / "${label(b)}"` }); } }
      }
      return out;
    }, { touch: w < 900 });
    for (const f of found) report.push({ theme, w: label, screen: name, ...f });
    await pg.screenshot({ path: `${shots}/${theme}-${label}-${name}.png` });
  }
  await ctx.close();
}
writeFileSync(`${shots}/report.json`, JSON.stringify(report, null, 1));
const by = {}; for (const r of report) by[r.kind] = (by[r.kind] ?? 0) + 1;
console.log(JSON.stringify(by));
await browser.close(); srv.close();
