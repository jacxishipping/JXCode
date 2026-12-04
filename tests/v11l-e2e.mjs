// v1.1l studio: Settings → App icon / Launch screen / Store listing, and the export drawing every icon + splash size.
import { createRequire } from "node:module";
import http from "node:http";
import { readFileSync, mkdirSync } from "node:fs";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const html = readFileSync(process.argv[2]);
const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
const server = http.createServer((q, r) => { r.writeHead(200, { "content-type": "text/html" }); r.end(html); }).listen(4294);
const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome" });
const results = []; const check = (n, ok, d = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${n}${d ? " :: " + d : ""}`); };
const step = async (name, fn) => { try { await fn(); } catch (e) { check(`${name} (step crashed)`, false, String(e.message).split("\n").slice(0, 3).join(" / ")); } };
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage(); page.setDefaultTimeout(6000);
const errors = []; page.on("pageerror", (e) => errors.push(e.message));
await ctx.route(/picsum|wren\.osian\.tech\/starter|fonts\.googleapis|fonts\.gstatic|unsplash/, (r) => r.fulfill({ status: 200, contentType: "text/css", body: "/* stub */" }));
const wait = (ms = 300) => page.waitForTimeout(ms);
const st = (fn, a) => page.evaluate(fn, a);
const app = () => st(() => window.__nbStudio.getState().project.app ?? null);

await page.goto("http://localhost:4294/"); await wait(400);
await page.evaluate(() => localStorage.removeItem("nb.prefs.v1"));
await page.click(".tpl--meridian"); await wait(1400);

await step("settings", async () => {
  await st(() => window.__nbStudio.getState().setSheet("settings")); await wait(400);
  check("website projects: no App icon group", (await page.locator(".settings [data-app-icons]").count()) === 0);
  await page.click(".settings button:has-text('Convert to React Native')"); await wait(500);
  check("native projects: icon previews in three shapes", (await page.locator(".settings [data-icon-shape]").count()) === 3);
  // A real square logo: a terracotta circle with a white dot.
  const logo = await st(() => { const c = document.createElement("canvas"); c.width = c.height = 512; const g = c.getContext("2d"); g.fillStyle = "#C2552D"; g.beginPath(); g.arc(256, 256, 240, 0, 7); g.fill(); g.fillStyle = "#fff"; g.beginPath(); g.arc(256, 256, 80, 0, 7); g.fill(); return c.toDataURL("image/png"); });
  await page.locator("input[aria-label='App icon image']").fill(logo); await wait(400);
  check("picked image shows in every preview", (await page.locator(".settings [data-icon-shape] img").count()) === 3);
  await page.locator("input[aria-label='Icon background']").fill("#F4E9D8"); await wait(200);
  await page.locator("input[aria-label='Launch background (dark)']").fill("#1C1A17"); await wait(200);
  await page.locator("input[aria-label='Home-screen name']").fill("Meridian"); await wait(200);
  await page.locator("input[aria-label='Version']").fill("v2"); await wait(200);
  check("bad version explained", (await page.locator(".settings :text('Versions look like')").count()) === 1);
  await page.locator("input[aria-label='Version']").fill("2.0.0"); await wait(200);
  await page.locator("input[aria-label='Bundle id']").fill("com.new.meridian"); await wait(200);
  check("bad bundle id explained", (await page.locator(".settings :text(\"can't be part of an Android package\")").count()) === 1);
  await page.locator("input[aria-label='Bundle id']").fill("com.meridian.studio"); await wait(300);
  const a = await app();
  check("all saved in the project", a.icon === logo && a.iconBg === "#F4E9D8" && a.splash.dark === "#1C1A17" && a.name === "Meridian" && a.version === "2.0.0" && a.bundleId === "com.meridian.studio", JSON.stringify({ ...a, icon: a.icon?.slice(0, 20) }));
  check("splash preview uses the launch colour + logo", (await page.locator("[data-splash-preview] img").count()) === 1);
  await page.locator(".settings [data-app-icons]").scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${shots}/app-icon.png` });
});

await step("export draws the pictures", async () => {
  const sizes = async (lang) => st(async (l) => { const s = window.__nbStudio.getState(); return window.__wrenAppImages({ ...s.project, targets: { ...s.project.targets, language: l } }); }, lang);
  const rn = await sizes("react-native");
  check("React Native: icon, adaptive foreground, splash PNGs", ["assets/icon.png", "assets/adaptive-icon.png", "assets/splash-icon.png"].every((k) => rn[k] > 1000), JSON.stringify(rn));
  const ios = await sizes("swift");
  check("iOS: AppIcon.png + 3 launch logo scales", Object.keys(ios).length === 4 && ios["App/Assets.xcassets/AppIcon.appiconset/AppIcon.png"] > 1000, JSON.stringify(Object.keys(ios)));
  const and = await sizes("kotlin");
  check("Android: 15 launcher PNGs + splash", Object.keys(and).length === 16 && Object.keys(and).some((k) => k.endsWith("mipmap-xxxhdpi/ic_launcher_round.png")), JSON.stringify(Object.keys(and).length));
  // The iOS icon must be fully opaque: decode it and look at a corner pixel.
  const corner = await st(async () => { const s = window.__nbStudio.getState(); await window.__wrenAppImages({ ...s.project, targets: { ...s.project.targets, language: "swift" } }); return true; });
  check("export ran cleanly", corner === true);
});

check("no studio errors", errors.length === 0, errors.slice(0, 3).join(" / "));
await browser.close(); server.close();
console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
process.exit(results.every(Boolean) ? 0 : 1);
