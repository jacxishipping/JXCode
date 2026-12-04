// v1.1h: file upload + signature in React Native forms (through the RN → DOM shim): limits, picker types, multipart post.
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import { compileReactNative } from "../packages/compiler-rn/src/index.ts";
import { nativeFormsProject } from "./fixtures/v11h-forms.ts";
import { writeApp } from "./rn-shim/write-app.ts";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const r = compileReactNative(nativeFormsProject());
const dir = "/tmp/wren-rn-forms"; writeApp(r.files, dir);
const b = spawnSync(process.execPath, [new URL("./rn-shim/bundle.mjs", import.meta.url).pathname, dir, `${dir}.html`], { encoding: "utf8" });
if (b.status) { console.log(b.stderr.slice(0, 2000)); process.exit(1); }
const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome" });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
const posts = [];
await ctx.route("https://hooks.test/**", async (rt) => { posts.push({ ct: rt.request().headers()["content-type"] ?? "", body: rt.request().postData() ?? "" }); await rt.fulfill({ status: 200, body: "{}" }); });
await ctx.route(/^(?!file:|https:\/\/hooks)/, (rt) => rt.fulfill({ status: 200, body: "" }));
const pg = await ctx.newPage(); const errs = []; pg.on("pageerror", (e) => errs.push(e.message));
await pg.goto(`file://${dir}.html`); await pg.waitForTimeout(600);
await pg.locator("text=Send claim").click(); await pg.waitForTimeout(300);
const t1 = await pg.locator("body").innerText();
await pg.locator("input").first().fill("Ada");
await pg.evaluate(() => { window.__pick = [[{ uri: "file:///r1.jpg", name: "receipt-1.jpg", mimeType: "image/jpeg", size: 120000 }, { uri: "file:///big.pdf", name: "big.pdf", mimeType: "application/pdf", size: 9e6 }]]; });
await pg.locator("text=Choose files").click(); await pg.waitForTimeout(300);
const t2 = await pg.locator("body").innerText();
const pad = pg.locator("[aria-label='Sign to confirm']").first();
const bb = await pad.boundingBox();
await pg.mouse.move(bb.x + 30, bb.y + 40); await pg.mouse.down(); for (let i = 0; i < 12; i++) await pg.mouse.move(bb.x + 30 + i * 18, bb.y + 40 + (i % 3) * 20); await pg.mouse.up(); await pg.waitForTimeout(200);
await pg.locator("text=Send claim").click(); await pg.waitForTimeout(600);
const t3 = await pg.locator("body").innerText();
const opts = await pg.evaluate(() => window.__pickOpts);
const p0 = posts[0] ?? { ct: "", body: "" };
await browser.close();
const checks = [
  ["required fields block an empty submit", /is required/.test(t1)],
  ["picked file is listed", t2.includes("receipt-1.jpg")],
  ["files over the size limit are dropped with a message", !t2.includes("big.pdf") && /under 5 MB/.test(t2)],
  ["picker gets the allowed types (image/*, PDF)", JSON.stringify(opts?.[0]?.type) === JSON.stringify(["image/*", "application/pdf"])],
  ["one post, multipart (files attached)", posts.length === 1 && p0.ct.startsWith("multipart/form-data")],
  ["post carries the form name, the text field, the file field", p0.body.includes("Claim") && p0.body.includes("Ada") && p0.body.includes("docs")],
  ["signature goes as a PNG data URL", p0.body.includes("data:image/png;base64,")],
  ["success text shows", t3.includes("Claim received")],
  ["no app errors", errs.length === 0],
];
for (const [n, ok] of checks) console.log(`${ok ? "PASS" : "FAIL"} ${n}`);
const pass = checks.filter(([, ok]) => ok).length; console.log(`${pass}/${checks.length} passed`);
process.exit(pass === checks.length ? 0 : 1);
