// Exported v0.9b app "Parity": HTML + SVG layers, CSS rules + site stylesheet, list + object variables, repeaters,
// list steps with the tapped row, formula bindings, style formulas, change triggers, Run action, Control a layer, remembered variables, code components.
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
  define: { "process.env.NODE_ENV": '"production"' }, logLevel: "error" });
writeFileSync(join(dist, "index.html"), readFileSync(join(appDir, "index.html"), "utf8").replace('<script type="module" src="/src/main.tsx"></script>', '<link rel="stylesheet" href="/main.css"><script type="module" src="/main.js"></script>'));
const types = { ".js": "text/javascript", ".css": "text/css", ".html": "text/html" };
const server = http.createServer((req, res) => { const f = join(dist, req.url.split("?")[0]); if (extname(f) && existsSync(f)) { res.writeHead(200, { "content-type": types[extname(f)] ?? "application/octet-stream" }); res.end(readFileSync(f)); } else if (extname(f)) { res.writeHead(404); res.end(); } else { res.writeHead(200, { "content-type": "text/html" }); res.end(readFileSync(join(dist, "index.html"))); } }).listen(4178);
const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome" });
const results = []; const check = (n, ok, d = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${n}${d ? " :: " + d : ""}`); };
const step = async (name, fn) => { try { await fn(); } catch (e) { check(`${name} (step crashed)`, false, String(e.message).split("\n").slice(0, 2).join(" / ")); } };
const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
const page = await ctx.newPage(); const errors = []; page.on("pageerror", (e) => errors.push(e.message));
await page.goto("http://localhost:4178/"); await page.waitForTimeout(700);
const css = (loc, p, pseudo) => loc.evaluate((el, [x, ps]) => getComputedStyle(el, ps || null).getPropertyValue(x), [p, pseudo]);
const texts = (sel) => page.locator(sel).allTextContents();

await step("html + svg layers", async () => {
  check("section keeps its id, class + data attribute", (await page.locator("section#top.hero[data-kind=promo]").count()) === 1);
  check("text with braces kept exactly", (await page.locator("section#top h1").textContent()) === "Hello {world}");
  check("<style> element applies", (await css(page.locator("section#top h1"), "letter-spacing")) === "2px");
  check("mixed text runs", (await page.locator("section#top p.site-note").textContent()) === "Mixed bold text");
  check("details opens by default", await page.locator("section#top details").evaluate((d) => d.open));
  check("onclick never shipped", (await page.locator("section#top button").getAttribute("onclick")) === null);
  check("custom element rendered as written", (await page.locator("model-viewer[src='a.glb']").count()) === 1);
  check("table colSpan", (await page.locator("td").first().getAttribute("colspan")) === "2");
  check("inline svg is real SVG", (await page.locator("svg#logo circle").evaluate((el) => el.namespaceURI)) === "http://www.w3.org/2000/svg");
  check("input default value", (await page.locator("input[aria-label=Prefilled]").inputValue()) === "prefilled");
  check("CSS custom property via El", (await css(page.locator("#vars"), "color")) === "rgb(0, 0, 255)");
});

await step("code components", async () => {
  for (const n of ["Counter", "Greeting"]) {
    const f = join(appDir, `src/code/${n}.tsx`);
    check(`src/code/${n}.tsx shipped as plain React`, existsSync(f) && readFileSync(f, "utf8").startsWith("// @ts-nocheck") && readFileSync(f, "utf8").includes(`export default function ${n}`));
  }
  const btn = page.locator(".code-comp button.code-counter");
  check("counter renders with its prop", (await btn.textContent()) === "Taps: 0", await btn.textContent());
  await btn.click(); await btn.click(); await page.waitForTimeout(150);
  check("counter keeps its own state", (await btn.textContent()) === "Taps: 2", await btn.textContent());
  check("bound prop + boolean prop", (await page.locator(".code-comp p.greet").textContent()) === "HELLO, ADA", await page.locator(".code-comp p.greet").textContent());
});

await step("css rules + site stylesheet", async () => {
  check("& > li rule", (await css(page.locator("#rules > li").first(), "letter-spacing")) === "3px");
  check("::before rule", (await css(page.locator("#rules"), "content", "::before")) === '"★"');
  check("@media rule off on desktop", (await css(page.locator("#rules"), "background-color")) !== "rgb(255, 0, 0)");
  check("site stylesheet loads", (await css(page.locator("p.site-note"), "color")) === "rgb(0, 128, 0)");
  const px = (sel, prop) => css(page.locator(sel), prop).then(parseFloat);
  const near = (a, b) => Math.abs(a - b) < 0.6;
  check("fluid padding: full size on desktop", near(await px(".n-fluid_box", "padding-top"), 40), String(await px(".n-fluid_box", "padding-top")));
  check("50vw width", near(await px(".n-fluid_box", "width"), 640), String(await px(".n-fluid_box", "width")));
  check("calc(100px + 10vh) height", near(await px(".n-fluid_box", "height"), 186), String(await px(".n-fluid_box", "height")));
  check("fluid spacing token: full size on desktop", near(await px(".n-token_box", "padding-top"), 128), String(await px(".n-token_box", "padding-top")));
  check("screen height = the viewport", near(await px(".n-screen_box", "min-height"), 860), String(await px(".n-screen_box", "min-height")));
  const nodesCss = readFileSync(join(appDir, "src/styles/nodes.css"), "utf8");
  check("screen ships 100vh then 100svh", /min-height:100vh;min-height:100svh/.test(nodesCss));
  check("theme ships fluid tokens", /--space-10: clamp\(80px, /.test(readFileSync(join(appDir, "src/styles/theme.css"), "utf8")));
  await page.setViewportSize({ width: 420, height: 800 }); await page.waitForTimeout(200);
  check("@media rule on at phone width", (await css(page.locator("#rules"), "background-color")) === "rgb(255, 0, 0)");
  check("fluid padding shrinks on phones", near(await px(".n-fluid_box", "padding-top"), 10 + 30 * 30 / 890), String(await px(".n-fluid_box", "padding-top")));
  check("fluid spacing token shrinks on phones", near(await px(".n-token_box", "padding-top"), 80 + 48 * 30 / 890), String(await px(".n-token_box", "padding-top")));
  const h1 = await px("h1, .el-h1", "font-size").catch(() => 0);
  await page.setViewportSize({ width: 1280, height: 860 }); await page.waitForTimeout(200);
  check("fluid type: headings grow on desktop", (await px("h1, .el-h1", "font-size").catch(() => 0)) >= h1, String(h1));
});

const rows = ".l-repeat:first-of-type > p:not(.l-repeat__empty)";
await step("repeater + list steps", async () => {
  const list = page.locator(".l-repeat").first();
  check("two starting rows (title + row number)", (await list.locator("> p").allTextContents()).join("|") === "Buy milk|0|Ship Wren|1");
  check("style formulas per row", (await css(list.locator("> p").nth(2), "text-decoration-line")) === "line-through" && (await css(list.locator("> p").nth(2), "opacity")) === "0.45" && (await css(list.locator("> p").first(), "opacity")) === "1");
  check("HTML button shows item.done", (await list.locator("> button.toggle").allTextContents()).join("|") === "false|true");
  await list.locator("> button.toggle").first().click(); await page.waitForTimeout(200);
  check("Change item flips the tapped row", (await list.locator("> button.toggle").allTextContents()).join("|") === "true|true");
  check("…and its style formula follows", (await css(list.locator("> p").first(), "opacity")) === "0.45");
  await list.locator("> button.btn").nth(1).click(); await page.waitForTimeout(200);
  check("Remove item drops the tapped row", (await list.locator("> p").allTextContents()).join("|") === "Buy milk|0");
  await page.locator("button.btn", { hasText: "Add todo" }).click(); await page.waitForTimeout(200);
  check("Add item from formulas", (await list.locator("> p").allTextContents()).join("|") === "Buy milk|0|Task 2|1");
  check("Set field on the object", (await page.locator("p", { hasText: /^Grace$/ }).count()) === 1);
  const tags = page.locator(".l-repeat").nth(1);
  check("plain list repeater (item itself)", (await tags.locator(".el-badge").allTextContents()).join("|") === "react");
  await page.locator("button.btn", { hasText: "Add tag" }).click(); await page.waitForTimeout(200);
  check("Add item at the top of a plain list", (await tags.locator(".el-badge").allTextContents()).join("|") === "tag2|react");
  check("toast reads the updated list", (await texts(".toast")).some((t) => t === "Tags: tag2/react"), (await texts(".toast")).join("|"));
});

await step("code component follows its variable", async () => {
  check("Greeting re-rendered when profile.name changed", (await page.locator(".code-comp p.greet").textContent()) === "HELLO, GRACE", await page.locator(".code-comp p.greet").textContent());
});

await step("formulas, triggers, reusable logic, memory", async () => {
  check("formula binding", (await page.locator("p", { hasText: /^Count: / }).textContent()) === "Count: 0");
  await page.locator("button.btn", { hasText: "Bump twice" }).click(); await page.waitForTimeout(300);
  check("Run action ran Bump twice", (await page.locator("p", { hasText: /^Count: / }).textContent()) === "Count: 2");
  check("change trigger fired", (await texts(".toast")).some((t) => t === "Count is 2"), (await texts(".toast")).join("|"));
  await page.locator("button.btn", { hasText: "Focus" }).click(); await page.waitForTimeout(200);
  check("Control a layer focused the field", await page.evaluate(() => document.activeElement?.tagName === "INPUT" && (document.activeElement).name === "q"));
  await page.screenshot({ path: join(shotDir, "parity-01.png"), fullPage: true });
  await page.reload(); await page.waitForTimeout(700);
  check("count remembered after a reload", (await page.locator("p", { hasText: /^Count: / }).textContent()) === "Count: 2");
  check("todos start fresh (not remembered)", (await page.locator(".l-repeat").first().locator("> p").allTextContents()).join("|") === "Buy milk|0|Ship Wren|1");
});

check("no runtime errors", errors.length === 0, errors.slice(0, 3).join(" | "));
console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
await browser.close(); server.close();
process.exit(results.every(Boolean) ? 0 : 1);
