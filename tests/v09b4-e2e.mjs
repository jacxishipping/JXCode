// v0.9b-4 studio flow: formula bindings on props, style formulas per repeater row, "Something changes" triggers,
// Run action (reusable logic), Control a layer (focus), remembered variables across Preview runs.
import { createRequire } from "node:module";
import http from "node:http";
import { readFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const html = readFileSync(process.argv[2]);
const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
const server = http.createServer((q, r) => { r.writeHead(200, { "content-type": "text/html" }); r.end(html); }).listen(4203);
const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome" });
const results = []; const check = (n, ok, d = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${n}${d ? " :: " + d : ""}`); };
const ctx = await browser.newContext({ viewport: { width: 1920, height: 900 } });
const page = await ctx.newPage(); page.setDefaultTimeout(6000);
const errors = []; page.on("pageerror", (e) => errors.push(e.message));
await ctx.route(/picsum|wren\.osian\.tech\/starter|fonts\.googleapis|fonts\.gstatic/, (r) => r.fulfill({ status: 200, contentType: "text/css", body: "/* stub */" }));
const step = async (name, fn) => { try { await fn(); } catch (e) { check(`${name} (step crashed)`, false, String(e.message).split("\n").slice(0, 3).join(" / ")); } };
const wait = (ms = 300) => page.waitForTimeout(ms);
const f = page.frameLocator("iframe[title=Canvas]");
const ws = async (t) => { await page.click(`.topbar__center .seg__opt[title=${t}]`); await wait(450); };
const left = async (t) => { await page.click(`.sidebar--left .sidebar__tabs .seg__opt:has-text('${t}')`); await wait(); };
const tab = async (t) => { await page.click(`.insp-tabs .seg__opt:has-text('${t}')`); await wait(200); };
const add = async (type) => { await left("Add"); if (await page.isVisible(".sidebar--left .seg__opt:has-text('Elements')")) { await page.click(".sidebar--left .seg__opt:has-text('Elements')"); await wait(200); } await page.click(`.lib-tile[data-type='${type}']`); await wait(600); };
const preview = async (on) => { await page.click(`.topbar__right .seg__opt[title^=${on ? "Preview" : "Edit"}]`); await wait(700); };
const proj = () => page.evaluate(() => window.__nbStudio.getState().project);
const deselect = () => page.evaluate(() => window.__nbStudio.getState().select(null));
const selectId = (id) => page.evaluate((x) => window.__nbStudio.getState().select(x), id);
const newVar = async (name, type) => { await page.fill("input[aria-label='New variable name']", name); await page.locator("select[aria-label='Variable type']").selectOption(type); await page.click(".add-row--wrap:has(input[aria-label='New variable name']) button:has-text('Add')"); await wait(300); };
const newField = async (name, type) => { await page.fill("input[aria-label='New variable field']", name); await page.locator("select[aria-label='New variable field type']").selectOption(type); await page.click("button:has-text('Add field')"); await wait(250); };
const newAction = async (name) => { await page.fill("input[aria-label='New action name']", name); await page.click(".wpage__list .add-row button:has-text('Add')"); await wait(300); };
const addStep = async (label) => { await page.click(".flow__add"); await wait(300); await page.click(`.step-pick:has-text('${label}')`); await wait(300); };
const actionId = async (name) => (await proj()).logic.actions.find((a) => a.name === name)?.id;

await page.goto("http://localhost:4203/"); await wait(400);
await page.click(".tpl--blank"); await wait(1200);

// ---------- Variables (count is remembered) ----------
await step("variables", async () => {
  await ws("Data");
  await newVar("Count", "number");
  await page.locator("select[aria-label='Remember value']").selectOption("local"); await wait(250);
  check("count remembers on this device", (await proj()).logic.state.find((s) => s.key === "count")?.persist === "local");
  await newVar("Todos", "list");
  await newField("Title", "string");
  await newField("Done", "boolean");
  await page.click("button:has-text('Add item')"); await wait(150);
  await page.click("button:has-text('Add item')"); await wait(150);
  await page.fill("input[aria-label='Item 1 title']", "Buy milk");
  await page.fill("input[aria-label='Item 2 title']", "Ship Wren");
  await page.click("button[role=switch][aria-label='Item 2 done']"); await wait(250);
});

// ---------- Layers: formula text, repeater with style formulas, a field ----------
await step("formula binding", async () => {
  await ws("Design");
  await add("element.text");
  await page.click(".inspector .link-btn:has-text('Formula')"); await wait(250);
  check("ƒ Formula switches the prop to a formula", await page.isVisible("input[aria-label='Text formula']"));
  await page.fill("input[aria-label='Text formula']", "concat('Count: ', count)"); await wait(350);
  const t = f.locator("#nb-root p", { hasText: /^Count: / });
  check("formula text renders on the canvas", (await t.textContent()) === "Count: 0", await t.textContent());
  await page.fill("input[aria-label='Text formula']", "concat('Count: ', count"); await wait(300);
  check("broken formula is flagged", (await page.locator(".inspector .formula-err, .inspector .rules__err, .inspector [role=alert]").count()) >= 1 || ((await page.locator(".inspector").textContent()) ?? "").includes("closing"));
  await page.fill("input[aria-label='Text formula']", "concat('Count: ', count)"); await wait(300);
  const b = (await proj()).pages[0].root.children[0].bind?.text;
  check("saved as a formula binding", b === "=concat('Count: ', count)", b);
});

await step("style formulas", async () => {
  await deselect(); await wait(150);
  await add("layout.repeat");
  const row2 = f.locator(".l-repeat > p").nth(1);
  check("repeater rows", (await f.locator(".l-repeat > p").allTextContents()).join("|") === "Buy milk|Ship Wren");
  const repId = (await proj()).pages[0].root.children.find((c) => c.type === "layout.repeat").id;
  const txt = (await proj()).pages[0].root.children.find((c) => c.id === repId).children[0].id;
  await selectId(txt); await wait(300);
  await tab("Style");
  const grp = page.locator(".group", { has: page.locator(".group__title", { hasText: /^Style formulas$/ }) });
  await grp.scrollIntoViewIfNeeded();
  await grp.locator("select[aria-label='Style formula property']").selectOption("textDecoration");
  await grp.locator("button:has-text('Add')").click(); await wait(300);
  await grp.locator("select[aria-label='Style formula property']").selectOption("opacity");
  await grp.locator("button:has-text('Add')").click(); await wait(400);
  check("formulas start from a useful sample", (await page.inputValue("input[aria-label='Formula textDecoration']")).includes("item.done"));
  const deco = await row2.evaluate((el) => getComputedStyle(el).textDecorationLine);
  check("done row is struck through", deco === "line-through", deco);
  check("done row is faded", (await row2.evaluate((el) => getComputedStyle(el).opacity)) === "0.45");
  check("open row is untouched", (await f.locator(".l-repeat > p").first().evaluate((el) => getComputedStyle(el).textDecorationLine)) === "none");
  await page.screenshot({ path: join(shots, "v09b4-01-style-formulas.png") });
  await tab("Content");
});

await step("field + buttons", async () => {
  await deselect(); await wait(150);
  await add("element.input");
  await deselect(); await wait(150);
  await add("element.button");
  await deselect(); await wait(150);
  await add("element.button");
  check("two buttons + an input", (await f.locator("#nb-root button.btn").count()) === 2 && (await f.locator("#nb-root input").count()) >= 1);
});

// ---------- Logic: reusable actions, layer control, change trigger ----------
await step("logic", async () => {
  const inputId = (await proj()).pages[0].root.children.find((c) => c.type === "element.input").id;
  await ws("Logic");
  await newAction("Bump");
  await addStep("Change number");
  await newAction("Bump twice");
  await addStep("Run action");
  await page.locator(".step select[aria-label='Action to run']").selectOption(await actionId("Bump")); await wait(200);
  await addStep("Run action");
  await page.locator(".step").nth(1).locator("select[aria-label='Action to run']").selectOption(await actionId("Bump")); await wait(200);
  check("Run action can't pick itself", !(await page.locator(".step select[aria-label='Action to run'] option").allTextContents()).includes("Bump twice"));
  await newAction("Focus field");
  await addStep("Control a layer");
  await page.locator(".step select[aria-label='Layer action']").selectOption("focus");
  await page.locator(".step select[aria-label='Layer']").selectOption(inputId); await wait(200);
  await newAction("Say count");
  await addStep("Show message");
  await page.locator(".step input").first().fill("Count is {count}"); await wait(200);
  await page.click("button:has-text('Add trigger')"); await wait(300);
  await page.locator("select[aria-label='Trigger kind']").selectOption("change"); await wait(200);
  await page.fill("input[aria-label='Watch']", "count"); await wait(300);
  const p = await proj();
  const twice = p.logic.actions.find((a) => a.name === "Bump twice");
  check("Bump twice runs Bump twice", twice?.steps.length === 2 && twice.steps.every((s) => s.kind === "runAction" && s.action === p.logic.actions.find((a) => a.name === "Bump").id));
  check("focus step points at the input", p.logic.actions.find((a) => a.name === "Focus field")?.steps[0]?.target === inputId);
  const trg = p.pages[0].triggers?.[0];
  check("change trigger watches count", trg?.kind === "change" && trg.watch === "count", JSON.stringify(trg));
  await page.screenshot({ path: join(shots, "v09b4-02-logic.png") });
});

// ---------- Wire the buttons + run in Preview ----------
await step("preview", async () => {
  await ws("Design");
  const btns = (await proj()).pages[0].root.children.filter((c) => c.type === "element.button");
  await selectId(btns[0].id); await wait(300);
  await page.locator(".inspector select[aria-label='On click']").selectOption(await actionId("Bump twice")); await wait(250);
  await selectId(btns[1].id); await wait(300);
  await page.locator(".inspector select[aria-label='On click']").selectOption(await actionId("Focus field")); await wait(250);
  await preview(true);
  await f.locator("#nb-root button.btn").nth(0).click(); await wait(500);
  check("Run action ran Bump twice → formula text follows", (await f.locator("#nb-root p", { hasText: /^Count: / }).textContent()) === "Count: 2");
  const toasts = await f.locator(".toast").allTextContents();
  check("change trigger fired with the new value", toasts.some((t) => t === "Count is 2"), toasts.join("|"));
  await f.locator("#nb-root button.btn").nth(1).click(); await wait(300);
  check("Control a layer focused the field", await f.locator("#nb-root input").first().evaluate((el) => el.ownerDocument.activeElement === el));
  await preview(false);
  check("Edit shows the starting value", (await f.locator("#nb-root p", { hasText: /^Count: / }).textContent()) === "Count: 0");
  await preview(true);
  check("Preview remembers count between runs", (await f.locator("#nb-root p", { hasText: /^Count: / }).textContent()) === "Count: 2");
  await page.screenshot({ path: join(shots, "v09b4-03-preview.png") });
  await preview(false);
});

check("no runtime errors", errors.length === 0, errors.slice(0, 3).join(" | "));
console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
await browser.close(); server.close();
process.exit(results.every(Boolean) ? 0 : 1);
