// v0.9a Board (infinite canvas): every page × breakpoint as live frames; pan, zoom, pinch-free wheel zoom,
// hand tool, frame activation + pick-under-pointer, in-place editing, reveal, focus/fit, minimap, new page,
// culling, vh freezing, Preview + component editing fall back to the single canvas.
import { createRequire } from "node:module";
import http from "node:http";
import { readFileSync, mkdirSync } from "node:fs";
import { openFixture } from "./helpers/fixtures.mjs";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const html = readFileSync(process.argv[2]);
const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
const server = http.createServer((q, r) => { r.writeHead(200, { "content-type": "text/html" }); r.end(html); }).listen(4198);
const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome" });
const results = []; const check = (n, ok, d = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${n}${d ? " :: " + d : ""}`); };
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage(); page.setDefaultTimeout(6000);
const errors = []; page.on("pageerror", (e) => errors.push(e.message));
const pal = ["#C9A27E", "#8E7CF0", "#5B6B8C", "#7FB7A4"]; let k = 0;
await ctx.route(/picsum|wren\.osian\.tech\/starter|fonts\.googleapis|fonts\.gstatic/, (r) => r.fulfill({ status: 200, contentType: r.request().url().includes("picsum") ? "image/svg+xml" : "text/css", body: r.request().url().includes("picsum") ? `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="100%" height="100%" fill="${pal[k++ % pal.length]}"/></svg>` : "/* font css */" }));
const step = async (name, fn) => { try { await fn(); } catch (e) { check(`${name} (step crashed)`, false, String(e.message).split("\n").slice(0, 3).join(" / ")); } };
const wait = (ms = 300) => page.waitForTimeout(ms);
const cam = () => page.evaluate(() => { const t = document.querySelector(".board__plane")?.style.transform ?? ""; const m = /translate\(([-\d.e]+)px, ([-\d.e]+)px\) scale\(([-\d.e]+)\)/.exec(t); return m ? { x: +m[1], y: +m[2], z: +m[3] } : null; });
const active = () => page.getAttribute(".bframe.is-active", "data-frame");
const frames = () => page.$$eval(".bframe", (els) => els.map((e) => ({ key: e.dataset.frame, page: e.dataset.page, device: e.dataset.device, live: !e.classList.contains("is-ph"), w: parseFloat(e.style.width), h: parseFloat(e.style.height) })));
const fl = (key) => page.frameLocator(`.bframe[data-frame="${key}"] iframe`);
/** Screen point of an element inside a board frame (the frame is scaled by the camera). */
const pointIn = (key, sel) => page.evaluate(([key, sel]) => {
  const fr = document.querySelector(`.bframe[data-frame="${key}"] iframe`);
  const el = fr?.contentDocument?.querySelector(sel);
  if (!fr || !el) return null;
  const r = fr.getBoundingClientRect(), k = r.width / fr.offsetWidth, e = el.getBoundingClientRect();
  return { x: r.left + (e.left + e.width / 2) * k, y: r.top + (e.top + Math.min(e.height / 2, 12)) * k, k };
}, [key, sel]);
const stageBox = () => page.locator(".board").boundingBox();
const selectedName = () => page.evaluate(() => document.querySelector(".sidebar--right .insp-head__title, .sidebar--right h2, .sidebar--right .insp__title")?.textContent ?? "");

await page.goto("http://localhost:4198/"); await wait(400);
await openFixture(page, "blog"); await wait(1200);

let F = [];
let home = "", about = "", post = "";
await step("enter board", async () => {
  check("single canvas before the board", (await page.locator("iframe[title=Canvas]").count()) === 1);
  // At 1440 the board toggle lives in the top bar's More menu (polish pass: power tools fold first).
  await page.click("[data-more]"); await page.click("[data-more-item='board']"); await wait(1400);
  await page.click("[data-more]");
  check("board toggle pressed", (await page.getAttribute("[data-more-item='board']", "class"))?.includes("is-on"));
  await page.keyboard.press("Escape");
  F = await frames();
  const pages = [...new Set(F.map((f) => f.page))];
  [home, about, post] = pages;
  check("3 pages × 3 breakpoints = 9 frames", F.length === 9, `${F.length}`);
  check("rows follow the page order, columns the breakpoints", F[0].device === "desktop" && F[1].device === "tablet" && F[2].device === "phone" && F[3].page === about);
  check("frame being edited = current page + device", (await active()) === `${home}@desktop`);
  check("labels: page name, breakpoint + width", /Home/.test(await page.locator(`.bframe[data-frame="${home}@desktop"] .bframe__label`).textContent()) && /Desktop · \d+/.test(await page.locator(`.bframe[data-frame="${home}@desktop"] .bframe__label`).textContent()));
  check("CMS row is tagged", (await page.locator(`.bframe[data-frame="${post}@desktop"] .bframe__label i:has-text('CMS')`).count()) === 1);
  check("zoom pill swapped for the board pill", (await page.locator(".board-pill").count()) === 1 && (await page.locator(".zoom-pill:not(.board-pill)").count()) === 0);
  const c = await cam();
  check("first view: current page lined up under the top", c && c.z > 0.1 && c.z <= 1 && Math.abs(c.y - 72) < 2, JSON.stringify(c));
  await page.screenshot({ path: `${shots}/1-board.png` });
});

await step("frames render their own pages at full height", async () => {
  check("About frame renders About", await fl(`${about}@desktop`).locator("h1:has-text('About')").first().isVisible());
  check("Home phone frame renders Home", await fl(`${home}@phone`).locator("h2:has-text('Latest posts')").first().isVisible());
  F = await frames();
  const hd = F.find((f) => f.key === `${home}@desktop`), hp = F.find((f) => f.key === `${home}@phone`);
  const doc = await fl(`${home}@desktop`).locator("#nb-root").evaluate((el) => ({ root: Math.ceil(el.getBoundingClientRect().height), vh: innerHeight }));
  check("desktop frame = page height (no inner scroll)", Math.abs(hd.h - doc.root) <= 2 && Math.abs(doc.vh - hd.h) <= 2, `${hd.h} vs ${doc.root}/${doc.vh}`);
  check("phone frame taller than desktop (stacked layout)", hp.h > hd.h, `${hp.h} vs ${hd.h}`);
  check("short pages keep the design viewport height", F.filter((f) => f.page === about).every((f) => f.h >= 800));
  const css = await fl(`${home}@desktop`).locator("#nb-css").evaluate((el) => el.textContent ?? "");
  check("vh units pinned to the desktop design viewport (1440 × 900)", !/\d(vh|svh|dvh)\b/.test(css) && css.includes("calc(900px - 40px)"));
  check("no rulers inside board frames", (await fl(`${home}@desktop`).locator("#nb-ruler-x:visible").count()) === 0);
  check("rows don't overlap", F.filter((f) => f.page === about).every((f) => f.h > 0) && (await page.$eval(`.bframe[data-frame="${about}@desktop"]`, (e) => parseFloat(e.style.top))) >= Math.max(...F.filter((f) => f.page === home).map((f) => f.h)) + 100);
});

await step("wheel pans, ctrl+wheel zooms around the pointer", async () => {
  const b = await stageBox();
  const before = await cam();
  await page.mouse.move(b.x + b.width - 60, b.y + 200);
  await page.mouse.wheel(0, 400); await wait(200);
  const after = await cam();
  check("wheel over the board pans down", Math.abs(after.y - (before.y - 400)) < 1 && after.z === before.z, `${before.y} → ${after.y}`);
  await page.mouse.wheel(300, 0); await wait(150);
  check("horizontal wheel pans sideways", Math.abs((await cam()).x - (after.x - 300)) < 1);
  const px = b.x + b.width - 60, py = b.y + 200;
  const c0 = await cam(); const wx = (px - b.x - c0.x) / c0.z, wy = (py - b.y - c0.y) / c0.z;
  await page.keyboard.down("Control"); await page.mouse.wheel(0, 100); await page.keyboard.up("Control"); await wait(200);
  const c1 = await cam();
  check("ctrl+wheel zooms out", c1.z < c0.z, `${c0.z} → ${c1.z}`);
  check("…keeping the point under the pointer", Math.abs((px - b.x - c1.x) / c1.z - wx) < 1 && Math.abs((py - b.y - c1.y) / c1.z - wy) < 1);
  check("zoom label follows", (await page.textContent(".board-pill .zoom-pill__level")).trim() === `${Math.round(c1.z * 100)}%`);
  // wheel inside the frame being edited goes to the board too
  await page.keyboard.press("Shift+Digit2"); await wait(800);
  const p = await pointIn(`${home}@desktop`, "h2");
  check("heading of the edited frame is on screen", p && p.x > b.x && p.x < b.x + b.width && p.y > b.y && p.y < b.y + b.height, p && `${p.x},${p.y}`);
  const c2 = await cam();
  await page.mouse.move(p.x, p.y); await page.mouse.wheel(0, 120); await wait(200);
  check("wheel inside the edited frame pans the board", Math.abs((await cam()).y - (c2.y - 120)) < 1);
  await page.keyboard.press("Shift+Digit2"); await wait(700);
});

await step("drag empty space to pan, click it to deselect", async () => {
  await page.keyboard.press("Shift+Digit1"); await wait(800);
  const b = await stageBox();
  const c0 = await cam();
  // a spot right of the frames (fit centers the plane; the right edge band is empty board)
  const x = b.x + b.width - 30, y = b.y + 40;
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x - 80, y + 60, { steps: 6 }); await page.mouse.up(); await wait(300);
  const c1 = await cam();
  check("background drag pans", Math.abs(c1.x - (c0.x - 80)) < 1.5 && Math.abs(c1.y - (c0.y + 60)) < 1.5, `${JSON.stringify(c0)} → ${JSON.stringify(c1)}`);
});

await step("click a frame to edit it + pick what's under the pointer", async () => {
  await page.keyboard.press("Shift+Digit1"); await wait(800);
  const p = await pointIn(`${about}@tablet`, "h1");
  check("About tablet heading reachable", !!p);
  await page.mouse.click(p.x, p.y); await wait(500);
  check("clicked frame becomes the one being edited", (await active()) === `${about}@tablet`);
  check("page pill follows", (await page.textContent(".topbar .page-pill__label")).includes("About"));
  check("device picker follows", (await page.getAttribute(".topbar .device-pick .seg__opt[title='Tablet']", "aria-checked")) === "true" || (await page.locator(".topbar .device-pick .seg__opt[title='Tablet'].is-on, .topbar .device-pick .seg__opt[title='Tablet'][aria-selected=true]").count()) === 1);
  check("the heading under the pointer is selected", await fl(`${about}@tablet`).locator("h1.nb-selected, .nb-selected h1, [data-nid].nb-selected:has(h1)").first().isVisible().catch(() => false));
  check("outline also on the page's other breakpoints, handles only here", (await fl(`${about}@desktop`).locator(".nb-selected").count()) === 1 && (await fl(`${about}@desktop`).locator("#nb-handles:visible").count()) === 0 && (await fl(`${about}@tablet`).locator("#nb-handles:visible").count()) === 1);
  await page.screenshot({ path: `${shots}/2-activate.png` });
});

await step("edit in place: inspector edits show on every breakpoint", async () => {
  await page.keyboard.press("Shift+Digit2"); await wait(700);
  const sel = await fl(`${about}@tablet`).locator(".nb-selected").first();
  const tag = await sel.evaluate((el) => el.tagName);
  // inline edit by double-click inside the edited frame
  const p = await pointIn(`${about}@tablet`, ".nb-selected");
  await page.mouse.dblclick(p.x, p.y); await wait(300);
  const editable = await fl(`${about}@tablet`).locator(".nb-editing").count();
  check("double-click edits text in place inside a board frame", editable === 1, tag);
  if (editable) {
    await page.keyboard.press("Control+A"); await page.keyboard.type("About Wren"); await page.keyboard.press("Enter"); await wait(500);
    check("text saved", await fl(`${about}@tablet`).locator("text=About Wren").first().isVisible());
    check("…and every breakpoint of the page shows it live", await fl(`${about}@desktop`).locator("text=About Wren").first().isVisible() && await fl(`${about}@phone`).locator("text=About Wren").first().isVisible());
  }
  await page.keyboard.press("Control+z"); await wait(400);
  check("undo works on the board", await fl(`${about}@desktop`).locator("h1:has-text('About')").first().isVisible() && (await fl(`${about}@desktop`).locator("text=About Wren").count()) === 0);
});

await step("hand tool: Space + drag pans even over the edited frame", async () => {
  await page.keyboard.press("Escape"); await wait(100);
  const p = await pointIn(`${about}@tablet`, "h1");
  await page.mouse.move(p.x, p.y);
  const c0 = await cam();
  await page.keyboard.down("Space"); await wait(150);
  check("Space shows the hand overlay", (await page.locator(".board.is-hand .board__hand").count()) === 1);
  await page.mouse.down(); await page.mouse.move(p.x + 70, p.y + 40, { steps: 5 }); await page.mouse.up();
  await page.keyboard.up("Space"); await wait(250);
  const c1 = await cam();
  check("Space-drag pans", Math.abs(c1.x - (c0.x + 70)) < 1.5 && Math.abs(c1.y - (c0.y + 40)) < 1.5, `${c0.x},${c0.y} → ${c1.x},${c1.y}`);
  check("hand released", (await page.locator(".board__hand").count()) === 0);
  check("Space-drag didn't change the selection target frame", (await active()) === `${about}@tablet`);
});

await step("middle-drag inside the edited frame pans", async () => {
  const p = await pointIn(`${about}@tablet`, "h1");
  const c0 = await cam();
  await page.mouse.move(p.x, p.y); await page.mouse.down({ button: "middle" }); await page.mouse.move(p.x - 50, p.y - 30, { steps: 5 }); await page.mouse.up({ button: "middle" }); await wait(250);
  const c1 = await cam();
  check("middle-drag pans", Math.abs(c1.x - (c0.x - 50)) < 2 && Math.abs(c1.y - (c0.y - 30)) < 2, `${c0.x},${c0.y} → ${c1.x},${c1.y}`);
});

await step("focus, fit, 100%, zoom buttons", async () => {
  await page.click(".board-pill button[aria-label='Fit everything']"); await wait(800);
  const fit = await cam();
  const b = await stageBox();
  const bw = await page.evaluate(() => Math.max(...[...document.querySelectorAll(".bframe, .bghost")].map((e) => parseFloat(e.style.left) + parseFloat(e.style.width))));
  check("fit shows the whole board width", fit.x >= -1 && fit.x + bw * fit.z <= b.width + 1, `${fit.x} + ${bw}×${fit.z} vs ${b.width}`);
  await page.click(".board-pill button[aria-label=\"Focus the frame you're editing\"]"); await wait(800);
  const fc = await cam();
  const top = await page.$eval(`.bframe[data-frame="${about}@tablet"]`, (e) => parseFloat(e.style.top));
  check("focus lines the edited frame up under the top", Math.abs(fc.y + top * fc.z - 72) < 2 && fc.z <= 1, JSON.stringify(fc));
  await page.click(".board-pill button[aria-label='Zoom out']"); await wait(600);
  check("zoom out button", Math.abs((await cam()).z - fc.z * 0.8) < 0.002);
  await page.click(".board-pill .zoom-pill__level"); await wait(600);
  check("100% button", Math.abs((await cam()).z - 1) < 0.001);
  await page.keyboard.press("Control+Minus"); await wait(600);
  check("Ctrl − drives the board", Math.abs((await cam()).z - 0.8) < 0.002);
  await page.keyboard.press("Control+Digit0"); await wait(600);
  check("Ctrl 0 = 100%", Math.abs((await cam()).z - 1) < 0.001);
});

await step("reveal: picking an offscreen layer pans to it", async () => {
  await page.keyboard.press("Shift+Digit1"); await wait(800);
  await page.click(`.bframe[data-frame="${home}@desktop"] .bframe__label`); await wait(800);
  check("label click edits + focuses that frame", (await active()) === `${home}@desktop`);
  await page.keyboard.press("Control+Digit0"); await wait(600);
  await page.click(".sidebar--left .sidebar__tabs .seg__opt:has-text('Layers')"); await wait(300);
  const footer = page.locator(".sidebar--left .layer__name", { hasText: /^Footer/ }).first();
  const fy0 = await pointIn(`${home}@desktop`, "footer, .b-footer");
  const b = await stageBox();
  check("footer starts off screen", fy0 && fy0.y > b.y + b.height, fy0 && `${fy0.y}`);
  await footer.click(); await wait(800);
  const fy1 = await pointIn(`${home}@desktop`, "footer, .b-footer");
  check("board pans the footer into view", fy1 && fy1.y > b.y && fy1.y < b.y + b.height, fy1 && `${fy1.y}`);
  await page.click(".sidebar--left .sidebar__tabs .seg__opt:has-text('Add')"); await wait(200);
});

await step("device picker + page pill drive the board", async () => {
  await page.click(".topbar .device-pick .seg__opt[title='Phone']"); await wait(900);
  check("board stays on when picking a device", (await page.locator(".board").count()) === 1);
  check("phone frame of the page is now edited", (await active()) === `${home}@phone`);
  await page.locator(".topbar .page-pill select").selectOption(post); await wait(900);
  const f = (await frames()).find((x) => x.key === `${post}@phone`);
  const c = await cam(); const b = await stageBox();
  const top = await page.$eval(`.bframe[data-frame="${post}@phone"]`, (e) => parseFloat(e.style.top));
  const left = await page.$eval(`.bframe[data-frame="${post}@phone"]`, (e) => parseFloat(e.style.left));
  check("picking another page brings its frame on screen", (await active()) === `${post}@phone` && c.y + top * c.z < b.height && c.y + (top + f.h) * c.z > 0 && c.x + left * c.z < b.width && c.x + (left + f.w) * c.z > 0, `${await active()} vs ${post}@phone · cam ${JSON.stringify(c)} · frame ${left},${top} ${f?.w}×${f?.h}`);
});

await step("minimap jumps", async () => {
  check("minimap shows every frame", (await page.locator(".board-map rect:not(.board-map__view)").count()) === 9);
  const mb = await page.locator(".board-map svg").boundingBox();
  await page.mouse.click(mb.x + 4, mb.y + 4); await wait(300);
  const c = await cam(); const b = await stageBox();
  const s = await page.evaluate(() => { const svg = document.querySelector(".board-map svg"); return +svg.getAttribute("width"); });
  const bw = await page.evaluate(() => Math.max(...[...document.querySelectorAll(".bframe, .bghost")].map((e) => parseFloat(e.style.left) + parseFloat(e.style.width))));
  const wx = 4 / (s / bw);
  check("minimap click centers the view there", Math.abs((b.width / 2 - c.x) / c.z - wx) < 30, `${(b.width / 2 - c.x) / c.z} vs ${wx}`);
  await page.click(".board-pill button[aria-label='Overview map']"); await wait(200);
  check("minimap toggles off", (await page.locator(".board-map").count()) === 0);
  await page.click(".board-pill button[aria-label='Overview map']"); await wait(200);
});

await step("new page from the board", async () => {
  await page.keyboard.press("Shift+Digit1"); await wait(800);
  await page.click(".bghost button"); await wait(1200);
  const F2 = await frames();
  check("new page row added", F2.length === 12, `${F2.length}`);
  const np = F2.at(-1).page;
  check("…and it's the one being edited, on screen", (await active()) === `${np}@phone` || (await active()) === `${np}@desktop`);
  check("page pill shows it", /Page 4/.test(await page.textContent(".topbar .page-pill__label")));
  await page.screenshot({ path: `${shots}/3-newpage.png` });
});

await step("culling: far frames are placeholders, live count is capped", async () => {
  for (let i = 0; i < 6; i++) { await page.keyboard.press("Shift+Digit1"); await wait(700); await page.click(".bghost button"); await wait(500); }
  await page.keyboard.press("Shift+Digit2"); await wait(900);
  await page.keyboard.press("Control+Digit0"); await wait(900);
  const F3 = await frames();
  const live = F3.filter((f) => f.live).length;
  check("10 pages × 3 = 30 frames", F3.length === 30, `${F3.length}`);
  check("only frames near the view are live", live >= 1 && live <= 11 && live < F3.length, `${live} live`);
  check("iframes mounted = live frames", (await page.locator("iframe[title=Canvas]").count()) === live);
  check("placeholders show the page name", (await page.locator(".bframe.is-ph .bframe__ph b").count()) === F3.length - live);
  await page.keyboard.press("Shift+Digit1"); await wait(1200);
  const live2 = (await frames()).filter((f) => f.live).length;
  check("zoomed all the way out the cap still holds", live2 <= 11, `${live2}`);
  await page.screenshot({ path: `${shots}/4-fit30.png` });
});

await step("preview + component editing use the single canvas", async () => {
  const before = await cam();
  await page.keyboard.press("p"); await wait(700);
  check("Preview leaves the board", (await page.locator(".board").count()) === 0 && (await page.locator("iframe[title=Canvas]").count()) === 1);
  await page.keyboard.press("p"); await wait(900);
  const after = await cam();
  check("back to Edit: board returns where you left it", (await page.locator(".board").count()) === 1 && after && Math.abs(after.x - before.x) < 1 && Math.abs(after.z - before.z) < 0.001);
  await page.locator(".topbar .page-pill select").selectOption(home); await wait(900);
  await page.keyboard.press("Shift+Digit2"); await wait(800);
  // open a component master from the page pill
  const cmp = await page.locator(".topbar .page-pill select optgroup[label=Components] option").first().getAttribute("value");
  await page.locator(".topbar .page-pill select").selectOption(cmp); await wait(900);
  check("editing a component: single canvas + component bar", (await page.locator(".board").count()) === 0 && (await page.locator(".stage-bar").count()) >= 1);
  await page.click(".stage-bar__done"); await wait(900);
  check("Done: back on the board", (await page.locator(".board").count()) === 1);
});

await step("Shift+B + side by side leave the board", async () => {
  await page.keyboard.press("Escape"); await page.mouse.click(5, 450); await wait(100);
  await page.keyboard.press("Shift+B"); await wait(700);
  check("Shift+B leaves the board", (await page.locator(".board").count()) === 0 && !(await page.evaluate(() => window.__nbStudio.getState().board)));
  await page.keyboard.press("Shift+B"); await wait(900);
  check("Shift+B comes back", (await page.locator(".board").count()) === 1);
  await page.click(".topbar .device-pick .seg__opt[title='All breakpoints side by side']"); await wait(800);
  check("side by side turns the board off", (await page.locator(".board").count()) === 0 && (await page.locator(".canvas-row").count()) === 1);
  await page.click("[data-more]"); await page.click("[data-more-item='board']"); await wait(900);
  check("board turns side by side off", (await page.locator(".board").count()) === 1 && (await page.locator(".canvas-row").count()) === 0);
});

await step("top bar still fits", async () => {
  for (const w of [1254, 1440]) {
    await page.setViewportSize({ width: w, height: 860 }); await wait(500);
    const o = await page.evaluate(() => {
      const r = (s) => document.querySelector(s)?.getBoundingClientRect();
      const c = r(".topbar__center"), rt = r(".topbar__right"), l = r(".topbar__left");
      return { overlapR: c && rt ? c.right - rt.left : 0, overlapL: c && l ? l.right - c.left : 0 };
    });
    check(`no top bar overlap at ${w}px`, o.overlapR <= 0.5 && o.overlapL <= 0.5, JSON.stringify(o));
  }
  await page.setViewportSize({ width: 1440, height: 900 }); await wait(400);
});

check("no page errors", errors.length === 0, errors.slice(0, 3).join(" | "));
console.log(`\n${results.filter(Boolean).length}/${results.length} board checks passed`);
await browser.close(); server.close();
process.exit(results.every(Boolean) ? 0 : 1);
