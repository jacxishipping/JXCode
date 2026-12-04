// v1.1f sizing: realistic device frames (presets + custom w × h), aspect-true canvas, screen.* in formulas,
// and Meridian laid out for phone / tablet / desktop. Also writes per-device page strips for review.
import { createRequire } from "node:module";
import http from "node:http";
import { readFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const html = readFileSync(process.argv[2]);
const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
const server = http.createServer((q, r) => { r.writeHead(200, { "content-type": "text/html" }); r.end(html); }).listen(4231);
const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome" });
const results = []; const check = (n, ok, d = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${n}${d ? " :: " + d : ""}`); };
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage(); page.setDefaultTimeout(6000);
const errors = []; page.on("pageerror", (e) => errors.push(e.message));
await ctx.route(/picsum|wren\.osian\.tech\/starter|fonts\.googleapis|fonts\.gstatic|unsplash/, (r) => r.fulfill({ status: 200, contentType: "text/css", body: "/* stub */" }));
const step = async (name, fn) => { try { await fn(); } catch (e) { check(`${name} (step crashed)`, false, String(e.message).split("\n").slice(0, 3).join(" / ")); } };
const wait = (ms = 300) => page.waitForTimeout(ms);
const f = page.frameLocator("iframe[title=Canvas]");
const device = async (title) => { await page.click(`.topbar .device-pick .seg__opt[title='${title}']`); await wait(800); };
const st = (fn, arg) => page.evaluate(fn, arg);
const frame = () => page.locator(".canvas .device").first().boundingBox();
const screenBox = () => page.locator(".canvas .device__screen").first().boundingBox();
const inner = () => f.locator("body").evaluate((b) => ({ w: b.ownerDocument.defaultView.innerWidth, h: b.ownerDocument.defaultView.innerHeight }));

await page.goto("http://localhost:4231/"); await wait(400);
await page.evaluate(() => localStorage.removeItem("nb.prefs.v1"));
await page.click(".tpl--meridian"); await wait(1400);

await step("real-world scale", async () => {
  await page.evaluate(() => window.__nbStudio.getState().setZoom(0));
  const real = async (dev) => { await device(dev); const b = await screenBox(); const sc = Number(await page.locator(".canvas .device").first().getAttribute("data-scale")); return { b, sc }; };
  const ph = await real("Phone"), tb = await real("Tablet"), dk = await real("Desktop");
  // Inches on screen: CSS width / points-per-inch × scale. Phone (6.3") and iPad (10.9") must share one px-per-inch.
  const inchPx = (b, w, h, d) => b.width / (w / (Math.hypot(w, h) / d));
  const kp = inchPx(ph.b, 402, 874, 6.3), kt = inchPx(tb.b, 820, 1180, 10.9), kd = inchPx(dk.b, 1440, 900, 14);
  check("phone + tablet drawn at the same real-world scale", Math.abs(kp / kt - 1) < 0.04, `${kp.toFixed(1)} vs ${kt.toFixed(1)} px/in`);
  check("laptop at that scale too (within 4%) or smaller to fit", kd <= kt * 1.04, `${kd.toFixed(1)} px/in`);
  check("phone frame is clearly smaller than the iPad", ph.b.height < tb.b.height * 0.75, `${ph.b.height.toFixed(0)} vs ${tb.b.height.toFixed(0)}`);
  await device("Phone");
  await page.screenshot({ path: join(shots, "s00-phone-real.png") });
  await page.click(".size-pick__btn"); await wait(200);
  check("menu groups iPhone + Android with inches", (await page.locator(".size-pick__group:has-text('iPhone')").count()) === 1 && (await page.locator(".size-pick__group:has-text('Android')").count()) === 1 && /6\.3"/.test(await page.locator(".size-pick__item:has-text('iPhone 17 / 17 Pro')").textContent()));
  await page.screenshot({ path: join(shots, "s00-menu.png") });
  await page.locator("input[aria-label='Real-world scale']").uncheck(); await wait(500);
  await page.keyboard.press("Escape");
  const fill = await screenBox();
  check("switch off: the phone fills the canvas again", fill.height > ph.b.height * 1.2, `${fill.height.toFixed(0)} vs ${ph.b.height.toFixed(0)}`);
  check("choice is saved", JSON.parse(await st(() => localStorage.getItem("nb.prefs.v1"))).realScale === false);
  await st(() => window.__nbStudio.getState().setRealScale(true)); await wait(300);
  await st(() => window.__nbStudio.getState().setViewport("phone", { preset: "pixel-10" })); await wait(500);
  check("Pixel frame: punch-hole camera, Android status bar", (await page.locator(".device--android .device__punch").count()) === 1 && /12:30/.test(await page.locator(".device__status").first().textContent()));
  await page.screenshot({ path: join(shots, "s00-pixel.png") });
  await st(() => window.__nbStudio.getState().setViewport("phone", { preset: "iphone-se" })); await wait(500);
  check("iPhone SE frame: home button, square screen", (await page.locator(".device--home .device__home").count()) === 1);
  await page.screenshot({ path: join(shots, "s00-se.png") });
  await st(() => window.__nbStudio.getState().setViewport("phone", { preset: "iphone-17" })); await wait(300);
  await st(() => { const p = JSON.parse(localStorage.getItem("nb.prefs.v1")); p.viewports.phone = { preset: "iphone-15", w: 390, h: 844 }; localStorage.setItem("nb.prefs.v1", JSON.stringify(p)); });
});

await step("phone default is a real iPhone", async () => {
  await device("Phone");
  const s = await screenBox();
  const r = s.height / s.width;
  check("phone screen is iPhone 17 shaped (402 × 874)", Math.abs(r - 874 / 402) < 0.03, `${s.width.toFixed(0)}×${s.height.toFixed(0)} = ${r.toFixed(3)}`);
  check("phone fits the canvas height", s.y + s.height < 900, String(s.y + s.height));
  check("size pill shows 402 × 874", (await page.locator(".size-pick__dim").textContent()).replace(/\s/g, "") === "402×874");
  const i = await inner();
  check("canvas window is 402 wide", i.w === 402, JSON.stringify(i));
  check("canvas window height ≈ 874 minus the status bar", i.h > 780 && i.h <= 874, JSON.stringify(i));
  await page.screenshot({ path: join(shots, "s01-phone.png") });
});

await step("phone presets + custom", async () => {
  await page.click(".size-pick__btn"); await wait(200);
  check("phone menu lists iPhone SE + Pixel + Galaxy", (await page.locator(".size-pick__item:has-text('iPhone SE')").count()) === 1 && (await page.locator(".size-pick__item:has-text('Pixel 10')").count()) === 3 && (await page.locator(".size-pick__item:has-text('Galaxy S26')").count()) >= 1 && (await page.locator(".size-pick__item:has-text('iPhone Air')").count()) === 1);
  await page.screenshot({ path: join(shots, "s02-phone-menu.png") });
  await page.click(".size-pick__item:has-text('iPhone 17 Pro Max')"); await wait(600);
  check("Pro Max → 440 wide", (await inner()).w === 440);
  const s = await screenBox();
  check("Pro Max aspect 956/440", Math.abs(s.height / s.width - 956 / 440) < 0.03, (s.height / s.width).toFixed(3));
  await page.click(".size-pick__btn"); await wait(200);
  await page.fill("input[aria-label='Custom width']", "999"); await page.fill("input[aria-label='Custom height']", "700");
  await page.click(".size-pick__apply"); await wait(600);
  const vp = await st(() => window.__nbStudio.getState().viewports.phone);
  check("custom width clamps to the phone band (≤599)", vp.preset === "custom" && vp.w === 599 && vp.h === 700, JSON.stringify(vp));
  check("canvas follows the custom size", (await inner()).w === 599);
  await page.keyboard.press("Escape");
  check("size is saved as a studio preference", JSON.parse(await st(() => localStorage.getItem("nb.prefs.v1"))).viewports.phone.w === 599);
  await st(() => window.__nbStudio.getState().setViewport("phone", { preset: "iphone-17" })); await wait(300);
});

await step("tablet looks like an iPad", async () => {
  await device("Tablet");
  const s = await screenBox();
  check("tablet screen is 820 × 1180 shaped (≈1.44)", Math.abs(s.height / s.width - 1180 / 820) < 0.03, `${s.width.toFixed(0)}×${s.height.toFixed(0)}`);
  check("tablet window 820 wide", (await inner()).w === 820);
  await page.screenshot({ path: join(shots, "s03-tablet.png") });
  await page.click(".size-pick__btn"); await wait(200);
  await page.click(".size-pick__item:has-text('iPad mini')"); await wait(600);
  check("iPad mini → 744", (await inner()).w === 744);
  await st(() => window.__nbStudio.getState().setViewport("tablet", { preset: "ipad-air-11" })); await wait(300);
});

await step("desktop presets", async () => {
  await device("Desktop");
  check("desktop 1440 by default", (await inner()).w === 1440);
  await st(() => window.__nbStudio.getState().setViewport("desktop", { preset: "desktop-fhd" })); await wait(600);
  check("Full HD → 1920", (await inner()).w === 1920);
  const d = await frame();
  check("Full HD frame keeps 16:9-ish (screen ≤ 1080 tall scaled)", d.height <= d.width * 0.62 + 41, `${d.width.toFixed(0)}×${d.height.toFixed(0)}`);
  await st(() => window.__nbStudio.getState().setViewport("desktop", { preset: "laptop" })); await wait(300);
});

await step("screen.* in formulas", async () => {
  // A text bound to a formula + a layer shown only on phones (rule on screen.device).
  await st(() => {
    const s = window.__nbStudio.getState();
    const p = s.project; const pg = p.pages[0];
    const t = { id: "scrTxt", type: "element.text", props: { text: "x" }, bind: { text: "=concat(screen.device, ' ', screen.width)" } };
    const ph = { id: "scrPhone", type: "element.text", props: { text: "Phones only" }, visibleIf: [{ source: "screen.device", op: "is", value: "phone" }] };
    s.commit((q) => ({ ...q, pages: q.pages.map((x) => x.id === pg.id ? { ...x, root: { ...x.root, children: [t, ph, ...(x.root.children ?? [])] } } : x) }));
  });
  await wait(500);
  const txt = () => f.locator("[data-nid='scrTxt']").first().textContent();
  check("formula reads the desktop frame", ((await txt()) ?? "").includes("desktop 1440"), await txt());
  await device("Phone");
  check("formula follows the phone frame", ((await txt()) ?? "").includes("phone 402"), await txt());
  await page.click(".topbar__right .seg__opt[title^=Preview]"); await wait(900);
  check("phone-only layer shows on the phone", await f.locator("text=Phones only").first().isVisible());
  await device("Desktop");
  check("…and hides on desktop", (await f.locator("text=Phones only").count()) === 0);
  await page.click(".topbar__right .seg__opt[title^=Edit]").catch(() => {}); await wait(400);
  await st(() => { const s = window.__nbStudio.getState(); s.undo(); }); await wait(400);
});

await step("Meridian phone menu", async () => {
  await page.click(".topbar__right .seg__opt[title^=Preview]"); await wait(600);
  await device("Phone");
  check("phone: menu button shows", await f.locator(".b-navbar__toggle").first().isVisible());
  check("phone: links fold away (one-row navbar)", !(await f.locator(".b-navbar__links > .b-navbar__link").first().isVisible()));
  const hdr = await f.locator(".b-navbar").first().boundingBox();
  check("phone navbar is one row (< 80px)", hdr.height < 80, String(hdr.height));
  await f.locator(".b-navbar__toggle").first().click(); await wait(400);
  check("menu opens with the 3 pages", (await f.locator(".b-navbar__sheet-link:visible").count()) === 3);
  await page.screenshot({ path: join(shots, "s04-phone-menu.png") });
  await f.locator(".b-navbar__sheet-link:has-text('Studio')").first().click(); await wait(900);
  check("menu link navigates", (await f.locator("h1:has-text('Twelve')").count()) > 0 || (await f.locator("text=The studio").count()) > 0);
  await device("Tablet");
  check("tablet: links inline, no menu button", (await f.locator(".b-navbar__links > .b-navbar__link").first().isVisible()) && !(await f.locator(".b-navbar__toggle").first().isVisible()));
  await device("Desktop");
  await page.click(".topbar__right .seg__opt[title^=Edit]").catch(() => {}); await wait(400);
});

// Page strips for review: scroll the canvas window one screen at a time.
const strip = async (name, dev) => {
  await device(dev); await wait(600);
  const pages = await st(() => window.__nbStudio.getState().project.pages.filter((p) => !p.route.includes(":")).map((p) => ({ id: p.id, route: p.route })));
  for (const pg of pages) {
    await st((id) => window.__nbStudio.getState().setPage(id), pg.id); await wait(900);
    const H = await f.locator("body").evaluate((b) => b.ownerDocument.documentElement.scrollHeight);
    const vh = (await inner()).h;
    const n = Math.min(8, Math.ceil(H / vh));
    for (let k = 0; k < n; k++) {
      await f.locator("body").evaluate((b, y) => b.ownerDocument.defaultView.scrollTo(0, y), k * vh); await wait(250);
      await page.locator(".canvas .device__screen").first().screenshot({ path: join(shots, `strip-${name}-${pg.route.replace(/\W+/g, "_") || "home"}-${k}.png`) });
    }
  }
};
if (process.env.STRIPS) await step("strips", async () => {
  await page.click(".topbar__right .seg__opt[title^=Preview]"); await wait(800);
  await page.addStyleTag({ content: "*{transition:none!important}" });
  for (const [n, d] of [["phone", "Phone"], ["tablet", "Tablet"], ["desktop", "Desktop"]]) await strip(n, d);
});

check("no page errors", errors.length === 0, errors.slice(0, 3).join(" | "));
console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
await browser.close(); server.close();
process.exit(results.every(Boolean) ? 0 : 1);
