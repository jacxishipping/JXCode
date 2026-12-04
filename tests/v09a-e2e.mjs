// v0.9a studio flow: top bar fit at laptop width, Motion sheet (library, keyframe timeline, easing, page transitions, cursor),
// layer motion (appear animation + split text, loop, scroll effect, scene, tilt, drag, 3D), Play animation step, Preview runtime.
import { createRequire } from "node:module";
import http from "node:http";
import { readFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { openFixture } from "./helpers/fixtures.mjs";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const html = readFileSync(process.argv[2]);
const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
const server = http.createServer((q, r) => { r.writeHead(200, { "content-type": "text/html" }); r.end(html); }).listen(4197);
const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome" });
const results = []; const check = (n, ok, d = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${n}${d ? " :: " + d : ""}`); };
const ctx = await browser.newContext({ viewport: { width: 1920, height: 860 } });
const page = await ctx.newPage(); page.setDefaultTimeout(6000);
const errors = []; page.on("pageerror", (e) => errors.push(e.message));
const pal = ["#C9A27E", "#8E7CF0", "#5B6B8C", "#7FB7A4"]; let k = 0;
await ctx.route(/picsum|wren\.osian\.tech\/starter|fonts\.googleapis|fonts\.gstatic/, (r) => r.fulfill({ status: 200, contentType: r.request().url().includes("picsum") ? "image/svg+xml" : "text/css", body: r.request().url().includes("picsum") ? `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="100%" height="100%" fill="${pal[k++ % pal.length]}"/></svg>` : "/* font css */" }));
const step = async (name, fn) => { try { await fn(); } catch (e) { check(`${name} (step crashed)`, false, String(e.message).split("\n").slice(0, 3).join(" / ")); } };
const wait = (ms = 300) => page.waitForTimeout(ms);
const f = page.frameLocator("iframe[title=Canvas]");
const left = async (tab) => { await page.click(`.sidebar--left .sidebar__tabs .seg__opt:has-text('${tab}')`); await wait(); };
const tab = async (t) => { await page.click(`.insp-tabs .seg__opt:has-text('${t}')`); await wait(200); };
const device = async (title) => { await page.click(`.topbar .device-pick .seg__opt[title='${title}']`); await wait(600); };
const settings = async (t) => { if (!(await page.isVisible(".settings__tabs"))) { await page.click("button[title='Project settings']"); await wait(400); } await page.click(`.settings__tabs .seg__opt:has-text('${t}')`); await wait(300); };
const closeSheet = async () => { await page.click(".sheet__close"); await page.waitForSelector(".sheet-dim", { state: "detached" }).catch(() => {}); await wait(200); };
const add = async (type) => { await left("Add"); if (await page.isVisible(".sidebar--left .seg__opt:has-text('Elements')")) { await page.click(".sidebar--left .seg__opt:has-text('Elements')"); await wait(200); } await page.click(`.lib-tile[data-type='${type}']`); await wait(600); };
const css = (loc, prop) => loc.evaluate((el, p) => getComputedStyle(el)[p], prop);
const setRange = (sel, v) => page.locator(sel).evaluate((el, val) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, String(val)); el.dispatchEvent(new Event("input", { bubbles: true })); }, v);
const preview = async (on) => { await page.click(`.topbar__right .seg__opt[title^=${on ? "Preview" : "Edit"}]`); await wait(500); };
const nodeCss = () => f.locator("#nb-node-css").evaluate((el) => el.textContent ?? "");
const motionBtn = "button[title^='Motion']";
const layer = (name, n = 0) => page.locator(".sidebar--left .layer__name", { hasText: new RegExp(`^${name}$`) }).nth(n);
const pick = (label, value) => page.locator(`select[aria-label='${label}']`).selectOption(value);
const pickText = async (label, text) => { const v = await page.locator(`select[aria-label='${label}'] option`, { hasText: text }).first().getAttribute("value"); await pick(label, v); await wait(300); };

await page.goto("http://localhost:4197/"); await wait(400);
await openFixture(page, "blog"); await wait(1200);
const h1 = f.locator("h2:has-text('Latest posts')").first();
const h2b = f.locator("h2:has-text(\"Editor's pick\")").first();

// ---------- Top bar fits at laptop width ----------
await step("topbar", async () => {
  const m = await page.locator(".topbar .seg__opt[title='Design']").evaluate((b) => [b.getBoundingClientRect().width, b.querySelector(".seg__label").getBoundingClientRect().width]);
  check("Design pill wraps its label at 1254px", m[0] >= m[1] + 8, `${Math.round(m[0])} vs ${Math.round(m[1])}`);
});

// ---------- Motion sheet ----------
await step("motion library", async () => {
  await page.click(motionBtn); await wait(500);
  check("Motion sheet opens on Animations", await page.isVisible(".motion .mo"));
  check("empty library shows templates", (await page.locator(".mo-tpl").count()) >= 7);
  await page.click(".mo-tpl:has-text('Pop in')"); await wait(400);
  check("Pop in created + opened", (await page.locator("input[aria-label='Animation name']").inputValue()) === "Pop in");
  check("timeline shows 2 keyframes", (await page.locator(".tl__key").count()) === 2);
  check("value lanes for opacity + scale", (await page.locator(".tl__lname").allTextContents()).join(",").includes("Opacity") && (await page.locator(".tl__lname").allTextContents()).join(",").includes("Scale"));
  await page.click(".anim__tlbar button:has-text('Keyframe')"); await wait(300);
  check("+ Keyframe adds a third", (await page.locator(".tl__key").count()) === 3);
  await pick("Add a value", "rotate"); await wait(300);
  check("rotate value added to the keyframe", await page.isVisible("input[aria-label='Keyframe Rotate (2D)'], input[aria-label='Keyframe Rotate']"));
  await page.fill("input[aria-label='Keyframe Rotate']", "15"); await wait(300);
  const key = page.locator(".tl__key").nth(1);
  const before = await key.getAttribute("aria-label");
  const b = await key.boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2 + 60, b.y + b.height / 2, { steps: 6 }); await page.mouse.up(); await wait(300);
  const after = await page.locator(".tl__key").nth(1).getAttribute("aria-label");
  check("dragging a keyframe retimes it", before !== after, `${before} → ${after}`);
  await pickText("Animation easing", "Spring · Wobbly");
  check("spring easing shows its settle time", ((await page.locator(".anim .ease .hint").first().textContent()) ?? "").includes("settle"));
  await page.click(".anim__head button:has-text('Play')"); await wait(150);
  check("Play runs the preview box", (await page.locator(".anim__box").evaluate((el) => el.getAnimations().length)) >= 1);
  const r = await page.locator(".tl__ruler").boundingBox();
  await page.mouse.move(r.x + r.width * 0.5, r.y + 8); await page.mouse.down(); await page.mouse.move(r.x + r.width * 0.7, r.y + 8, { steps: 3 }); await page.mouse.up(); await wait(150);
  check("scrubbing shows the playhead", await page.isVisible(".tl__head"));
  await page.screenshot({ path: join(shots, "v09a-01-timeline.png") });
  await page.click(".motion__tabs .seg__opt:has-text('Page transitions')"); await wait(300);
  await pick("Page transition", "fade"); await wait(300);
  check("page transition settings appear", await page.isVisible("input[aria-label='Page transition duration']"));
  await page.click(".motion__tabs .seg__opt:has-text('Cursor')"); await wait(300);
  await pick("Cursor style", "dotRing"); await wait(300);
  check("cursor settings appear", await page.isVisible("input[aria-label='Cursor size']"));
  await page.screenshot({ path: join(shots, "v09a-02-cursor.png") });
  await closeSheet();
});

// ---------- Layer motion ----------
await step("appear + split", async () => {
  await h1.click(); await wait(300); await tab("Effects");
  await pickText("Appear animation", "✦ Pop in");
  const c = await nodeCss();
  check("library animation compiles to keyframes", /@keyframes nb-a-anim_[^{]+\{0%\{opacity:0;scale:0\.6\}/.test(c) && c.includes("animation:nb-a-"));
  await page.click(".inspector .seg__opt:has-text('Words')"); await wait(300);
  check("split words: stagger appears", await page.isVisible("input[aria-label='Reveal stagger']"));
  check("split rules target the words", (await nodeCss()).includes("[data-appear] .nb-w{animation:nb-a-"));
  await page.click(".inspector button:has-text('Play animation')"); await wait(120);
  check("replay splits the heading into words", (await h1.locator(".nb-w").count()) === 2);
  await wait(1600);
  check("replay puts the text back", (await h1.locator(".nb-w").count()) === 0 && ((await h1.textContent()) ?? "").trim() === "Latest posts");
  await setRange("input[aria-label='Rotate Y']", 30); await wait(300);
  check("3D turn gives a 3D transform", (await css(h1, "transform")).startsWith("matrix3d"), await css(h1, "transform"));
});
await step("loop + scroll + tilt + scene + drag", async () => {
  await h2b.click(); await wait(300); await tab("Effects");
  await pick("Loop", "float"); await wait(300);
  check("loop shows speed", await page.isVisible("input[aria-label='Loop duration']"));
  await h1.click(); await wait(200); await left("Layers");
  await layer("Container").click(); await wait(300); await tab("Effects");
  await page.click(".inspector .seg__opt:has-text('Tilt')"); await wait(300);
  await page.click("button[role=switch][aria-label='Light glare']"); await wait(200);
  check("tilt + glare set", (await page.locator("button[role=switch][aria-label='Light glare']").getAttribute("aria-checked")) === "true");
  await f.locator(".l-collection").first().click({ position: { x: 4, y: 4 } }).catch(() => {}); await wait(200);
  await layer("Collection list").click().catch(async () => { await layer("Collection list", 0).click(); }); await wait(300); await tab("Effects");
  await pick("Scroll effect", "rise"); await wait(300);
  check("scroll effect shows from/to values", await page.isVisible("input[aria-label='Opacity from']") && await page.isVisible("input[aria-label='Move Y to']"));
  await h2b.click(); await wait(200); await left("Layers");
  await layer("Section", 1).click(); await wait(300); await tab("Effects");
  await page.click("button[role=switch][aria-label='Pin while scrolling']"); await wait(300);
  check("scene length appears", await page.isVisible("input[aria-label='Scene length']"));
  await layer("Container", 1).click(); await wait(300); await tab("Effects");
  await pick("Scroll effect", "zoomIn"); await wait(300);
  await page.click(".inspector .seg__opt:has-text('The scene')"); await wait(300);
  check("child can follow the scene", (await page.locator("input[aria-label='Scroll start']").inputValue()) === "0");
  await add("element.button"); await wait(300); await tab("Effects");
  await page.click("button[role=switch][aria-label='Can be dragged']"); await wait(300);
  await page.click("button[role=switch][aria-label='Stay inside its parent']"); await wait(200);
  check("drag options", await page.isVisible("button[role=switch][aria-label='Snap back on release']"));
  const cramped = await page.evaluate(() => [...document.querySelectorAll(".inspector .seg, .motion .seg")].filter((x) => x.offsetParent).filter((x) => {
    const r = x.getBoundingClientRect(), p = x.parentElement.getBoundingClientRect();
    return r.right > p.right + 1 || r.left < p.left - 1 || [...x.querySelectorAll(".seg__opt")].some((o) => o.querySelector(".seg__label").getBoundingClientRect().width > o.getBoundingClientRect().width + 1);
  }).map((x) => x.textContent.slice(0, 30)));
  check("no segmented control overflows the inspector", cramped.length === 0, cramped.join(" | "));
  await page.screenshot({ path: join(shots, "v09a-03-effects.png") });
});

// ---------- Logic: Play animation ----------
await step("play animation step", async () => {
  await page.click(".topbar__center .seg__opt[title=Logic]"); await wait(400);
  await page.fill("input[aria-label='New action name']", "Celebrate");
  await page.click(".wpage__list .add-row button:has-text('Add')"); await wait(300);
  await page.click(".flow__add"); await wait(300);
  check("palette offers Play animation", await page.isEnabled(".step-pick:has-text('Play animation')"));
  await page.click(".step-pick:has-text('Play animation')"); await wait(300);
  await pickText("Layer to animate", "Heading: Editor's pick");
  await pickText("Animation", "Pop in");
  check("step editor shows the pick", ((await page.locator("select[aria-label='Animation']").inputValue()) ?? "").startsWith("anim_"));
  await page.click(".topbar__center .seg__opt[title=Design]"); await wait(500);
  await tab("Content");
  await pickText("On click", "Celebrate");
  const wired = (await page.locator("select[aria-label='On click']").inputValue()) ?? "";
  check("button runs Celebrate", !!wired && !wired.startsWith("__"), wired);
});

// ---------- Preview: the runtime ----------
await step("preview runtime", async () => {
  await preview(true); await wait(900);
  check("split heading renders words in Preview", (await h1.locator(".nb-w").count()) === 2);
  check("loop plays in Preview", (await css(h2b, "animationName")) === "nb-loop-float");
  check("scroll effect is wired", (await f.locator("[data-scroll]").count()) === 2);
  check("scene pins its children", (await f.locator("[data-scene] > .nb-pin").count()) === 1);
  const sceneH = await f.locator("[data-scene]").evaluate((el) => el.getBoundingClientRect().height / innerHeight);
  check("scene is 3 screens tall", sceneH > 2.8 && sceneH < 3.2, sceneH.toFixed(2));
  check("glare overlay compiled for Preview", (await nodeCss()).includes("[data-pointer]::after{content:"));
  const follower = f.locator("[data-scroll$='~']").first();
  const s0 = await follower.evaluate((el) => el.style.getPropertyValue("--fx-s"));
  await f.locator("[data-scene]").evaluate((el) => { const r = el.getBoundingClientRect(); window.scrollBy(0, r.top + (r.height - innerHeight) * 0.5); }); await wait(400);
  const s1 = await follower.evaluate((el) => el.style.getPropertyValue("--fx-s"));
  check("scrolling through the scene scrubs its child", s0 === "0.8" && Number(s1) > 0.85 && Number(s1) < 0.95, `${s0} → ${s1}`);
  await f.locator("html").evaluate(() => window.scrollTo(0, 0)); await wait(300);
  const tilt = f.locator("[data-pointer^='tilt']").first();
  const tb = await tilt.boundingBox();
  const frameBox = await page.locator("iframe[title=Canvas]").boundingBox();
  await page.mouse.move(frameBox.x + 40, frameBox.y + 40);
  await tilt.hover({ position: { x: Math.round(tb.width * 0.85), y: 20 } }); await wait(400);
  const ry = await tilt.evaluate((el) => el.style.getPropertyValue("--fx-ry"));
  check("tilt follows the pointer", ry !== "" && ry !== "0deg", ry);
  check("custom cursor shows up", (await f.locator(".nb-cursor").count()) === 1);
  check("cursor follows the mouse", ((await f.locator(".nb-cursor__dot").getAttribute("style")) ?? "").includes("translate3d"));
  const btn = f.locator("[data-drag]").first();
  await btn.scrollIntoViewIfNeeded(); await wait(300);
  const bb = await btn.boundingBox();
  await page.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2); await page.mouse.down();
  await page.mouse.move(bb.x + bb.width / 2 + 70, bb.y + bb.height / 2 + 5, { steps: 8 }); await page.mouse.up(); await wait(300);
  const dx = await btn.evaluate((el) => el.style.getPropertyValue("--fx-dx"));
  check("drag moves it", parseFloat(dx) > 30, dx);
  await btn.click(); await wait(80);
  check("Play animation runs on click", (await h2b.evaluate((el) => el.getAnimations().filter((a) => a instanceof Animation && !(a instanceof CSSAnimation)).length)) >= 1);
  await f.locator("html").evaluate(() => { const d = document; d.__vt = 0; const o = d.startViewTransition?.bind(d); if (o) d.startViewTransition = (cb) => { d.__vt++; return o(cb); }; });
  await f.locator("a.l-card").first().click(); await wait(700);
  const vt = await f.locator("html").evaluate(() => document.__vt ?? 0);
  const fallback = await f.locator("#nb-root").evaluate((el) => el.classList.contains("nb-page-enter"));
  check("page transition runs on navigation", vt >= 1 || fallback, `vt=${vt}`);
  await page.screenshot({ path: join(shots, "v09a-04-preview.png") });
  await preview(false);
});

// ---------- Lottie + Rive ----------
await step("players", async () => {
  await add("element.lottie");
  check("Lottie lands on the canvas", (await f.locator(".el-lottie").count()) === 1);
  await add("element.rive");
  check("Rive lands on the canvas", (await f.locator(".el-rive").count()) === 1);
});

// ---------- Component variant transitions ----------
await step("variant transitions", async () => {
  const cmp = await page.locator(".topbar .page-pill select optgroup[label=Components] option").first().getAttribute("value");
  await page.locator(".topbar .page-pill select").selectOption(cmp); await wait(900);
  const grp = page.locator(".sidebar--right .group", { has: page.locator(".group__title", { hasText: /^Transitions$/ }) });
  check("Transitions group in the component inspector", await grp.isVisible());
  check("animates variant changes by default", (await grp.locator("button[role=switch][aria-label='Animate variant changes']").getAttribute("aria-checked")) === "true");
  await grp.locator(".stepper button[aria-label=Increase]").first().click(); await wait(200);
  await grp.locator("button[role=switch][aria-label='Glide layers']").click(); await wait(200);
  await page.locator("select[aria-label='Variant easing']").selectOption({ label: "Spring · Bouncy" }).catch(async () => { const o = await page.locator("select[aria-label='Variant easing'] option", { hasText: "Spring" }).first().getAttribute("value"); await page.locator("select[aria-label='Variant easing']").selectOption(o); });
  await wait(300);
  const def = () => page.evaluate((id) => window.__nbStudio.getState().project.components.find((c) => `cmp:${c.id}` === id), cmp);
  let d = await def();
  check("duration, glide + spring easing saved", d.transition === 250 && d.layoutMotion === true && d.easing?.type === "spring", JSON.stringify({ t: d.transition, g: d.layoutMotion, e: d.easing }));
  check("Match the spring offered", await grp.locator("button:has-text('Match the spring')").isVisible());
  await grp.locator("button:has-text('Match the spring')").click(); await wait(200);
  d = await def();
  check("Match the spring sets the duration from the physics", d.transition !== 250 && d.transition > 100, `${d.transition}`);
  // a variant with its own transition
  await page.click(".sidebar--right button:has-text('Add variant')"); await wait(400);
  check("variant picked → its own transition option", await grp.locator(".seg__opt:has-text('Own')").isVisible());
  await grp.locator(".seg__opt:has-text('Own')").click(); await wait(300);
  d = await def();
  const vid = await page.evaluate(() => window.__nbStudio.getState().variantId);
  const v = d.variants.find((x) => x.id === vid);
  check("variant keeps its own transition", !!v?.transition && v.transition.duration === d.transition, JSON.stringify(v?.transition ?? null));
  await grp.locator("button[role=switch][aria-label='Animate variant changes']").click(); await wait(200);
  d = await def();
  check("snap: animation off", d.variantMotion === "off" && !(await grp.locator(".stepper").isVisible()));
  await grp.locator("button[role=switch][aria-label='Animate variant changes']").click(); await wait(200);
  await page.click(".stage-bar__done").catch(() => {}); await wait(500);
});

check("no runtime errors", errors.length === 0, errors.slice(0, 3).join(" | "));
console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
await browser.close(); server.close();
process.exit(results.every(Boolean) ? 0 : 1);
