// Exported v0.9a app "Kinetic": split text + appear, loops, 3D, tilt + glare, magnetic, drag, scroll effects, parallax,
// scroll scene, custom cursor, Play animation steps, page transitions, reduced motion, Lottie + Rive players.
import { createRequire } from "node:module";
import http from "node:http";
import { readFileSync, mkdirSync, writeFileSync, existsSync } from "node:fs";
import { join, extname } from "node:path";
const require = createRequire("/opt/sd-artifact/node_modules/");
const esbuild = require("esbuild");
const { chromium } = require("playwright");
const appDir = process.argv[2], shotDir = process.argv[3];
mkdirSync(shotDir, { recursive: true });
const dist = join(appDir, ".e2e"); mkdirSync(dist, { recursive: true });
await esbuild.build({ entryPoints: [join(appDir, "src/main.tsx")], bundle: true, outdir: dist, format: "esm", splitting: true, jsx: "automatic", nodePaths: ["/opt/sd-artifact/node_modules"], loader: { ".css": "css" },
  define: { "process.env.NODE_ENV": '"production"' }, external: ["@lottiefiles/dotlottie-web", "@rive-app/canvas"], logLevel: "error" });
writeFileSync(join(dist, "index.html"), readFileSync(join(appDir, "index.html"), "utf8").replace('<script type="module" src="/src/main.tsx"></script>', '<link rel="stylesheet" href="/main.css"><script type="module" src="/main.js"></script>'));
const types = { ".js": "text/javascript", ".css": "text/css", ".html": "text/html" };
const server = http.createServer((req, res) => { const f = join(dist, req.url.split("?")[0]); if (extname(f) && existsSync(f)) { res.writeHead(200, { "content-type": types[extname(f)] ?? "application/octet-stream" }); res.end(readFileSync(f)); } else if (extname(f)) { res.writeHead(404); res.end(); } else { res.writeHead(200, { "content-type": "text/html" }); res.end(readFileSync(join(dist, "index.html"))); } }).listen(4177);
const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome" });
const results = []; const check = (n, ok, d = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${n}${d ? " :: " + d : ""}`); };
const pal = ["#C9A27E", "#8E7CF0", "#5B6B8C", "#7FB7A4"]; let k = 0;
async function open(path, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, reducedMotion: opts.reduce ? "reduce" : "no-preference" });
  const page = await ctx.newPage(); page.errors = []; page.on("pageerror", (e) => page.errors.push(e.message));
  await page.route(/picsum|wren\.osian\.tech\/starter|lottie\.host|cdn\.rive\.app/, (r) => r.request().url().includes("picsum") ? r.fulfill({ contentType: "image/svg+xml", body: `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="100%" height="100%" fill="${pal[k++ % pal.length]}"/></svg>` }) : r.abort());
  await page.goto(`http://localhost:4177${path}`); await page.waitForTimeout(500);
  return { page, ctx };
}
const css = (loc, p) => loc.evaluate((el, x) => getComputedStyle(el).getPropertyValue(x), p);
const prop = (loc, p) => loc.evaluate((el, x) => el.style.getPropertyValue(x), p);
const step = async (name, fn) => { try { await fn(); } catch (e) { check(`${name} (step crashed)`, false, String(e.message).split("\n").slice(0, 2).join(" / ")); } };

let { page, ctx } = await open("/");
const h1 = page.locator("h1.n-title");
await step("text + appear", async () => {
  check("heading split into 4 words", (await h1.locator(".nb-w").count()) === 4);
  check("screen readers get the sentence", ((await h1.locator(".nb-sr").textContent()) ?? "") === "Motion that feels alive");
  check("letters split (Scroll, hover, drag.)", (await page.locator("p.n-sub .nb-wd .nb-w").count()) === 18);
  check("words stagger by --i", (await h1.locator(".nb-w").nth(3).evaluate((el) => el.style.getPropertyValue("--i"))) === "3");
  check("words use the library animation", (await css(h1.locator(".nb-w").first(), "animation-name")).startsWith("nb-a-anim_"));
  await page.waitForTimeout(1600);
  check("appear hands the heading back when done", (await h1.getAttribute("data-appear")) === null);
});
await step("loops + 3D", async () => {
  const cta = page.locator("button.n-cta");
  check("button pulses (preset loop)", (await css(cta, "animation-name")) === "nb-loop-pulse");
  check("badge loops a library animation", (await css(page.locator(".n-badge"), "animation-name")).endsWith("-lp"));
  check("loop moves through the composed transform", (await css(cta, "transform")) !== "none");
  const flip = page.locator(".n-flip");
  check("static 3D turn", (await css(flip, "transform")).startsWith("matrix3d"));
  check("keeps children in 3D", (await css(flip, "transform-style")) === "preserve-3d" && (await css(flip, "backface-visibility")) === "hidden");
  check("tilt card keeps its own 3D turn under the tilt", (await css(page.locator(".n-tilt"), "transform")).startsWith("matrix3d"));
});
await step("pointer", async () => {
  const tilt = page.locator(".n-tilt"); const b = await tilt.boundingBox();
  await page.mouse.move(b.x + b.width * 0.9, b.y + b.height * 0.2, { steps: 4 }); await page.waitForTimeout(350);
  check("tilt follows the pointer", parseFloat(await prop(tilt, "--fx-ry")) > 3, await prop(tilt, "--fx-ry"));
  check("glare lights up", Number(await prop(tilt, "--fx-ga")) > 0.5);
  await page.mouse.move(5, 5); await page.waitForTimeout(300);
  check("tilt settles when the pointer leaves", (await prop(tilt, "--fx-ry")) === "0deg");
  const cta = page.locator("button.n-cta"); const c = await cta.boundingBox();
  await page.mouse.move(c.x + c.width + 10, c.y + c.height / 2, { steps: 4 }); await page.waitForTimeout(300);
  check("magnetic button pulls toward the pointer", parseFloat(await prop(cta, "--fx-px")) > 1, await prop(cta, "--fx-px"));
  await page.mouse.move(c.x + c.width / 2, c.y + c.height / 2); await page.waitForTimeout(300);
  check("cursor shows the layer's label", (await page.locator(".nb-cursor.is-label .nb-cursor__label").textContent()) === "Tap me");
});
await step("drag", async () => {
  const st = page.locator(".n-sticker"); const s = await st.boundingBox();
  await page.mouse.move(s.x + 20, s.y + s.height / 2); await page.mouse.down();
  await page.mouse.move(s.x + 90, s.y + s.height / 2 + 4, { steps: 8 });
  check("dragging moves the sticker", parseFloat(await prop(st, "--fx-dx")) > 40, await prop(st, "--fx-dx"));
  await page.mouse.up(); await page.waitForTimeout(700);
  check("it snaps back on release", (await prop(st, "--fx-dx")) === "0px");
});
await step("scroll", async () => {
  const rise = page.locator("img.n-rise"), par = page.locator("img.n-par");
  const o0 = await prop(rise, "--fx-o"), p0 = await prop(par, "--nb-py");
  await rise.evaluate((el) => { const r = el.getBoundingClientRect(); window.scrollBy(0, r.top + r.height / 2 - innerHeight * 0.4); }); await page.waitForTimeout(400);
  const o1 = await prop(rise, "--fx-o");
  check("rise fades in as it scrolls up", Number(o0) < Number(o1) && Number(o1) > 0.9, `${o0} → ${o1}`);
  check("parallax shifts with the scroll", (await prop(par, "--nb-py")) !== p0);
  const scene = page.locator("[data-scene]");
  const ratio = await scene.evaluate((el) => el.getBoundingClientRect().height / innerHeight);
  check("scene is 3 screens tall", ratio > 2.9 && ratio < 3.1, ratio.toFixed(2));
  check("scene content is pinned (sticky)", (await css(page.locator("[data-scene] > .nb-pin"), "position")) === "sticky");
  await scene.evaluate((el) => window.scrollBy(0, el.getBoundingClientRect().top + (el.getBoundingClientRect().height - innerHeight) * 0.5)); await page.waitForTimeout(400);
  const sh = page.locator("h2.n-scene_h");
  check("scene heading scales with the scene", Math.abs(Number(await prop(sh, "--fx-s")) - 0.9) < 0.06, await prop(sh, "--fx-s"));
  check("pinned heading stays on screen", await sh.evaluate((el) => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }));
  await page.screenshot({ path: join(shotDir, "kinetic-01-scene.png") });
  await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(300);
});
await step("play animation", async () => {
  const badge = page.locator(".n-badge");
  // It pulses forever (never "stable"), so click it directly.
  await page.locator("button.n-cta").click({ force: true }); await page.waitForTimeout(150);
  check("Play animation runs on the badge", (await badge.evaluate((el) => el.getAnimations().filter((a) => !(a instanceof CSSAnimation)).length)) === 1);
  await page.waitForTimeout(1900);
  check("steps run in order (then Done!)", (await page.locator(".toast", { hasText: "Done!" }).count()) === 1);
  check("Stop resets the badge", (await badge.evaluate((el) => el.getAnimations().filter((a) => !(a instanceof CSSAnimation)).length)) === 0);
});
await step("variants animate", async () => {
  const root = page.locator(".n-pill").first(), knob = page.locator(".n-knob").first();
  await root.scrollIntoViewIfNeeded();
  check("switch animates variant changes with its spring", (await css(root, "transition-duration")).split(",")[0].trim() === "0.32s" && (await css(root, "transition-timing-function")).startsWith("linear("));
  const x0 = await knob.evaluate((el) => el.getBoundingClientRect().left);
  await page.click("button:has-text('Switch on')");
  await page.waitForTimeout(40);
  const mid = await knob.evaluate((el) => ({ glides: el.getAnimations().filter((a) => a.id === "nb-flip").length, x: el.getBoundingClientRect().left }));
  await page.waitForTimeout(900);
  const x1 = await knob.evaluate((el) => el.getBoundingClientRect().left);
  check("knob glides to its new spot (no jump)", mid.glides === 1 && mid.x < x1 - 8 && x1 > x0 + 40, `${x0} → ${mid.x} → ${x1}`);
  check("glide finished + cleaned up", (await knob.evaluate((el) => el.getAnimations().filter((a) => a.id === "nb-flip").length)) === 0);
  check("switch shows On (green)", (await css(root, "background-color")) === "rgb(52, 199, 89)");
});

await step("page transition", async () => {
  await page.evaluate(() => { window.__vt = 0; const o = document.startViewTransition?.bind(document); if (o) document.startViewTransition = (cb) => { window.__vt++; return o(cb); }; });
  await page.locator("a", { hasText: "About" }).first().click(); await page.waitForTimeout(700);
  check("navigating runs a view transition", (await page.evaluate(() => window.__vt)) === 1);
  check("lands on About", (await page.locator("h2", { hasText: "About us" }).count()) === 1 && new URL(page.url()).pathname === "/about");
  check("transition styles are in the stylesheet", await page.evaluate(() => [...document.styleSheets].some((s) => { try { return [...s.cssRules].some((r) => r.cssText.includes("view-transition-new(root)")); } catch { return false; } })));
});
await step("players", async () => {
  await page.goBack(); await page.waitForTimeout(800);
  check("Lottie + Rive players render", (await page.locator(".el-lottie canvas").count()) === 1 && (await page.locator(".el-rive canvas").count()) === 1);
  await page.waitForTimeout(800);
  check("players fail softly when the library can't load", (await page.locator(".el-player__fail").count()) === 2);
  check("Lottie has its description", (await page.locator(".el-lottie").getAttribute("aria-label")) === "Confetti");
});
check("no runtime errors", page.errors.length === 0, page.errors.slice(0, 3).join(" | "));
await ctx.close();

// ---- Reduce Motion ----
({ page, ctx } = await open("/", { reduce: true }));
await step("reduced motion", async () => {
  check("no loops", (await css(page.locator("button.n-cta"), "animation-name")) === "none");
  check("heading shows straight away", (await css(page.locator("h1.n-title .nb-w").first(), "opacity")) === "1");
  await page.mouse.move(300, 300); await page.mouse.move(320, 320); await page.waitForTimeout(200);
  check("no custom cursor", (await page.locator(".nb-cursor").count()) === 0);
  const tilt = page.locator(".n-tilt"); const b = await tilt.boundingBox();
  await page.mouse.move(b.x + b.width * 0.9, b.y + 10); await page.waitForTimeout(250);
  check("no tilt", ["", "0deg"].includes(await prop(tilt, "--fx-ry")));
});
check("no runtime errors (reduced motion)", page.errors.length === 0, page.errors.slice(0, 3).join(" | "));
await ctx.close();

console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
await browser.close(); server.close();
process.exit(results.every(Boolean) ? 0 : 1);
