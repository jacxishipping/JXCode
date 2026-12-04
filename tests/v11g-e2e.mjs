// v1.1g: native exports from the studio. Pick Kotlin → Export gives the Android Studio project + the website;
// pick Swift → the Xcode project + the website. The exported Kotlin passes the structure checker.
import { createRequire } from "node:module";
import http from "node:http";
import { readFileSync, mkdirSync } from "node:fs";
import { lintKotlin, signatures } from "./kotlin-lint.ts";
import { KOTLIN_RUNTIME } from "../packages/compiler-compose/src/runtime-sources.ts";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const html = readFileSync(process.argv[2]);
const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
const PORT = 4287;
const server = http.createServer((q, r) => { r.writeHead(200, { "content-type": "text/html" }); r.end(html); }).listen(PORT);
const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome" });
const results = []; const check = (n, ok, d = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${n}${d ? " :: " + d : ""}`); };
const step = async (name, fn) => { try { await fn(); } catch (e) { check(`${name} (step crashed)`, false, String(e.message).split("\n").slice(0, 3).join(" / ")); } };
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
const page = await ctx.newPage(); page.setDefaultTimeout(8000);
const errors = []; page.on("pageerror", (e) => errors.push(e.message));
await ctx.route(/picsum|wren\.osian\.tech\/starter|fonts\.googleapis|fonts\.gstatic|unsplash/, (r) => r.fulfill({ status: 200, contentType: "text/css", body: "/* stub */" }));
const wait = (ms = 300) => page.waitForTimeout(ms);
const pickLang = async (label) => { await page.evaluate(() => window.__nbStudio.getState().setSheet("settings")); await wait(400); await page.locator(".lang-row", { hasText: label }).first().click(); await wait(500); };

await step("open Meridian", async () => {
  await page.goto(`http://localhost:${PORT}/`); await wait(500);
  const mer = page.locator(".tpl--meridian, .tpl:has-text('Meridian')").first();
  if (await mer.count()) await mer.click(); else await page.click(".tpl--blank");
  await wait(1500);
});
await step("Android export", async () => {
  await pickLang("Kotlin");
  check("project is Kotlin now", (await page.evaluate(() => window.__nbStudio.getState().project.targets.language)) === "kotlin");
  const btn = page.locator("button:has-text('Export Android app + website (.zip)')");
  check("Settings export button is on for Kotlin", await btn.isEnabled());
  await page.screenshot({ path: `${shots}/android-settings.png` });
  const dl = page.waitForEvent("download"); await btn.click(); const d = await dl;
  check("download is <slug>-android.zip", /-android\.zip$/.test(d.suggestedFilename()), d.suggestedFilename());
  const files = await page.evaluate(() => window.__lastExport);
  const must = ["settings.gradle.kts", "app/build.gradle.kts", "app/src/main/AndroidManifest.xml", "app/src/main/assets/wren-logic.js", "app/src/main/assets/wren-bundle.json", "README.md", "MOBILE.md"];
  check("zip has the Android Studio project", must.every((f) => files.includes(f)), must.filter((f) => !files.includes(f)).join(", "));
  check("zip has MainActivity, router + screens", files.some((f) => /MainActivity\.kt$/.test(f)) && files.some((f) => /Router\.kt$/.test(f)) && files.some((f) => /screens\/HomeScreen\.kt$/.test(f)));
  check("zip has the website in web/", files.includes("web/src/App.tsx") && files.includes("web/package.json"));
  const kt = await page.evaluate(() => window.__lastAppFiles);
  const issues = lintKotlin(kt, signatures(KOTLIN_RUNTIME));
  check("exported Kotlin passes the structure checks", issues.length === 0, issues.slice(0, 3).map((i) => `${i.file.split("/").pop()}:${i.line} ${i.message}`).join(" | "));
  const top = page.locator(".topbar button:has-text('Export'), header button:has-text('Export')").first();
  if (await top.count()) check("top-bar Export is on for Kotlin", await top.isEnabled());
});
await step("iOS export", async () => {
  await pickLang("Swift");
  const btn = page.locator("button:has-text('Export iOS app + website (.zip)')");
  check("Settings export button is on for Swift", await btn.isEnabled());
  const dl = page.waitForEvent("download"); await btn.click(); const d = await dl;
  check("download is <slug>-ios.zip", /-ios\.zip$/.test(d.suggestedFilename()), d.suggestedFilename());
  const files = await page.evaluate(() => window.__lastExport);
  check("zip has the Xcode project + engine", files.some((f) => /\.xcodeproj\/project\.pbxproj$/.test(f)) && files.includes("App/wren-logic.js") && files.includes("web/src/App.tsx"));
});
await step("every language exports", async () => {
  // Since v1.1s every language has an exporter (JavaScript was the last one).
  await pickLang("JavaScript");
  check("JavaScript export is on too", await page.locator(".pad button:has-text('Export')").first().isEnabled());
});
check("no studio errors", errors.length === 0, errors.slice(0, 3).join(" | "));
await browser.close(); server.close();
const pass = results.filter(Boolean).length;
console.log(`${pass}/${results.length} passed`);
process.exit(pass === results.length ? 0 : 1);
