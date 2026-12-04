// v0.9b-5 studio flow: code components (write React in the browser): starter, live compile errors, preview,
// detect props, place on the canvas, per-copy props + formulas, hooks in Preview, crash containment, delete.
import { createRequire } from "node:module";
import http from "node:http";
import { readFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const html = readFileSync(process.argv[2]);
const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
const server = http.createServer((q, r) => { r.writeHead(200, { "content-type": "text/html" }); r.end(html); }).listen(4204);
const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome" });
const results = []; const check = (n, ok, d = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${n}${d ? " :: " + d : ""}`); };
const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 } });
const page = await ctx.newPage(); page.setDefaultTimeout(6000);
const errors = []; page.on("pageerror", (e) => errors.push(e.message));
await ctx.route(/picsum|wren\.osian\.tech\/starter|fonts\.googleapis|fonts\.gstatic/, (r) => r.fulfill({ status: 200, contentType: "text/css", body: "/* stub */" }));
const step = async (name, fn) => { try { await fn(); } catch (e) { check(`${name} (step crashed)`, false, String(e.message).split("\n").slice(0, 3).join(" / ")); } };
const wait = (ms = 300) => page.waitForTimeout(ms);
const f = page.frameLocator("iframe[title=Canvas]");
const left = async (t) => { await page.click(`.sidebar--left .sidebar__tabs .seg__opt:has-text('${t}')`); await wait(); };
const elements = async () => { await left("Add"); if (await page.isVisible(".sidebar--left .seg__opt:has-text('Elements')")) { await page.click(".sidebar--left .seg__opt:has-text('Elements')"); await wait(200); } };
const preview = async (on) => { await page.click(`.topbar__right .seg__opt[title^=${on ? "Preview" : "Edit"}]`); await wait(700); };
const proj = () => page.evaluate(() => window.__nbStudio.getState().project);
const closeSheet = async () => { await page.click(".sheet__close"); await page.waitForSelector(".sheet-dim", { state: "detached" }).catch(() => {}); await wait(200); };
const src = () => page.locator("textarea[aria-label='Component source']");

await page.goto("http://localhost:4204/"); await wait(400);
await page.click(".tpl--blank"); await wait(1200);

await step("starter", async () => {
  await elements();
  await page.click(".lib-tile[data-type='code.new']"); await wait(500);
  check("New code component opens the editor", await src().isVisible());
  check("starter is named Counter", (await page.inputValue("input[aria-label='Code component name']")) === "Counter");
  check("starter compiles", await page.isVisible(".code-status--ok"));
  const btn = page.locator(".code-preview button");
  check("preview renders the component", (await btn.textContent()) === "Clicks: 0");
  await btn.click(); await wait(150);
  check("hooks work in the preview", (await btn.textContent()) === "Clicks: 1");
  check("starter props declared", (await page.locator(".code-prop").count()) === 2);
});

await step("errors + detect props", async () => {
  const good = await src().inputValue();
  await src().fill(good.replace("return (", "return ((")); await wait(300);
  const err = (await page.locator(".code-status--err").textContent()) ?? "";
  check("syntax errors show with a line number", /Line \d+/.test(err), err);
  await src().fill(good.replace('import { useState } from "react";', 'import { useState } from "react";\nimport _ from "lodash";')); await wait(300);
  check("only react can be imported (for now)", ((await page.locator(".code-status--err").textContent()) ?? "").includes("lodash"));
  await src().fill(good.replace('{ label = "Clicks", start = 0 }', '{ label = "Clicks", start = 0, color = "#0A84FF", big = false }').replace('<button className="code-counter"', '<button className="code-counter" style={{ color, fontSize: big ? 24 : 14 }}')); await wait(350);
  check("fixed code compiles again", await page.isVisible(".code-status--ok"));
  const detect = page.locator("button:has-text('Detect 2 from code')");
  check("detect sees the 2 new props", await detect.isVisible());
  await detect.click(); await wait(300);
  const props = (await proj()).codeComponents[0].props;
  check("detected props have types + defaults", JSON.stringify(props.slice(2)) === JSON.stringify([{ key: "color", type: "string", default: "#0A84FF" }, { key: "big", type: "boolean", default: false }]), JSON.stringify(props));
  await page.screenshot({ path: join(shots, "v09b5-01-editor.png") });
  await closeSheet();
});

await step("place + props", async () => {
  await elements();
  await page.click(".lib-tile[data-type^='code.component:']"); await wait(600);
  const btn = f.locator(".code-comp button");
  check("code component renders on the canvas", (await btn.textContent()) === "Clicks: 0");
  check("Inspector shows its props", await page.isVisible("input[aria-label='Code prop label']"));
  await page.fill("input[aria-label='Code prop label']", "Taps"); await wait(350);
  check("per-copy prop value", (await btn.textContent()) === "Taps: 0");
  await page.locator(".inspector button[role=switch][aria-label='Code prop big']").click(); await wait(300);
  check("boolean prop reaches the component", (await btn.evaluate((el) => getComputedStyle(el).fontSize)) === "24px");
  await left("Layers");
  check("layer named after the component", await page.locator(".sidebar--left .layer__name", { hasText: /^<\/> Counter$/ }).isVisible());
  await page.evaluate(() => window.__nbStudio.getState().select(null)); await wait(150);
  await f.locator(".code-comp").click(); await wait(250);
  const selType = await page.evaluate(() => { const s = window.__nbStudio.getState(); const find = (n) => (n.id === s.selectedId ? n : (n.children ?? []).map(find).find(Boolean)); return find(s.project.pages[0].root)?.type; });
  check("one click selects the whole component", selType === "code.component", selType);
  await page.screenshot({ path: join(shots, "v09b5-02-canvas.png") });
});

await step("preview + formula", async () => {
  await preview(true);
  const btn = f.locator(".code-comp button");
  await btn.click(); await btn.click(); await wait(200);
  check("the component is live in Preview", (await btn.textContent()) === "Taps: 2");
  await preview(false);
  const codeId = (await proj()).pages[0].root.children.find((c) => c.type === "code.component").id;
  await page.evaluate((id) => window.__nbStudio.getState().select(id), codeId); await wait(300);
  const row = page.locator(".inspector .row", { has: page.locator("input[aria-label='Code prop label']") });
  await row.locator(".link-btn:has-text('Formula')").click(); await wait(250);
  await page.fill("input[aria-label='label formula']", "concat('Hi ', 1 + 1)"); await wait(350);
  check("formula prop", (await f.locator(".code-comp button").textContent()) === "Hi 2: 0", JSON.stringify([await f.locator(".code-comp button").textContent(), (await proj()).pages[0].root.children.find((c) => c.type === "code.component")?.bind]));
});

await step("crash containment + delete", async () => {
  await page.click(".inspector button:has-text('Edit code')"); await wait(400);
  const good = await src().inputValue();
  await src().fill(good.replace("const [count, setCount] = useState(start);", "const [count, setCount] = useState(start);\n  if (label) throw new Error(\"boom\");")); await wait(400);
  await closeSheet();
  const err = f.locator(".code-err");
  check("a crash stays inside the component", (await err.count()) === 1 && ((await err.textContent()) ?? "").includes("boom"));
  check("the rest of the studio keeps working", await page.isVisible(".inspector"));
  await page.click(".inspector button:has-text('Edit code')"); await wait(400);
  await page.click("button[title='Delete code component']"); await wait(200);
  await page.click("button:has-text('Delete + remove copies')"); await wait(400);
  const p = await proj();
  check("deleting removes the component + its copies", !(p.codeComponents ?? []).length && !p.pages[0].root.children.some((c) => c.type === "code.component"));
  await closeSheet();
});

check("no runtime errors", errors.length === 0, errors.slice(0, 3).join(" | "));
console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
await browser.close(); server.close();
process.exit(results.every(Boolean) ? 0 : 1);
