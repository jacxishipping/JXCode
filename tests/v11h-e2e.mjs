// v1.1h: languages in the React Native app, rendered through the RN → DOM shim: phone language, translated CMS rows, the switcher, RTL.
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import { compileReactNative } from "../packages/compiler-rn/src/index.ts";
import { createNode, insertNode } from "../packages/core/src/index.ts";
import { atlasProject } from "./fixtures/v08b.ts";
import { writeApp } from "./rn-shim/write-app.ts";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
let p = atlasProject(); const home = p.pages.find((x) => x.route === "/");
p = insertNode(p, home.root.id, createNode("element.localeSwitcher", { id: "lang", props: { variant: "inline" } }));
const dir = "/tmp/wren-rn-i18n"; writeApp(compileReactNative(p).files, dir);
const b = spawnSync(process.execPath, [new URL("./rn-shim/bundle.mjs", import.meta.url).pathname, dir, `${dir}.html`], { encoding: "utf8" });
if (b.status) { console.log(b.stderr.slice(0, 1500)); process.exit(1); }
const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome" });
const res = [];
for (const locale of ["fr-FR", "en-US"]) {
  const ctx = await browser.newContext({ viewport: { width: 820, height: 1180 }, locale });
  await ctx.route(/^(?!file:)/, (r) => r.fulfill({ status: 200, contentType: "image/svg+xml", body: "<svg xmlns='http://www.w3.org/2000/svg'/>" }));
  const pg = await ctx.newPage(); const errs = []; pg.on("pageerror", (e) => errs.push(e.message));
  await pg.goto(`file://${dir}.html`); await pg.waitForTimeout(700);
  const txt = await pg.locator("body").innerText();
  res.push([locale, txt.includes("Le design sans limites"), txt.includes("Bonjour le monde"), txt.includes("Rejoindre la bêta"), errs.slice(0, 2).join(" | ")]);
  if (locale === "en-US") {
    await pg.locator("text=العربية").first().click(); await pg.waitForTimeout(500);
    const t2 = await pg.locator("body").innerText();
    const dirs = await pg.evaluate(() => [...document.querySelectorAll("*")].some((e) => getComputedStyle(e).direction === "rtl"));
    res.push(["tap Arabic", t2.includes("تصميم بلا حدود"), dirs]);
    
  }
  await ctx.close();
}
await browser.close();
const checks = [
  ["French phone opens in French", res[0][1] && res[0][3]], ["French CMS rows", res[0][2]], ["no errors (fr)", !res[0][4]],
  ["English phone stays English", !res[1][1] && !res[1][2] && !res[1][3]], ["no errors (en)", !res[1][4]],
  ["tapping Arabic switches the text", res[2][1]], ["Arabic flips the layout right-to-left", res[2][2]],
];
for (const [n, ok] of checks) console.log(`${ok ? "PASS" : "FAIL"} ${n}`);
const pass = checks.filter(([, ok]) => ok).length; console.log(`${pass}/${checks.length} passed`);
process.exit(pass === checks.length ? 0 : 1);
