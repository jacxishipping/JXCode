// v0.9b-3 studio flow: object + list variables (fields, starting items), the Repeater (item fields, row number),
// list steps (add / remove / change item, set field) running in Preview with the tapped row.
import { createRequire } from "node:module";
import http from "node:http";
import { readFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const html = readFileSync(process.argv[2]);
const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
const server = http.createServer((q, r) => { r.writeHead(200, { "content-type": "text/html" }); r.end(html); }).listen(4202);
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
const add = async (type) => { await left("Add"); if (await page.isVisible(".sidebar--left .seg__opt:has-text('Elements')")) { await page.click(".sidebar--left .seg__opt:has-text('Elements')"); await wait(200); } await page.click(`.lib-tile[data-type='${type}']`); await wait(600); };
const preview = async (on) => { await page.click(`.topbar__right .seg__opt[title^=${on ? "Preview" : "Edit"}]`); await wait(600); };
const proj = () => page.evaluate(() => window.__nbStudio.getState().project);
const deselect = () => page.evaluate(() => window.__nbStudio.getState().select(null));
const newVar = async (name, type) => {
  await page.fill("input[aria-label='New variable name']", name);
  await page.locator("select[aria-label='Variable type']").selectOption(type);
  await page.click(".add-row--wrap:has(input[aria-label='New variable name']) button:has-text('Add')"); await wait(300);
};
const newField = async (name, type) => {
  await page.fill("input[aria-label='New variable field']", name);
  await page.locator("select[aria-label='New variable field type']").selectOption(type);
  await page.click("button:has-text('Add field')"); await wait(250);
};
const newAction = async (name) => { await page.fill("input[aria-label='New action name']", name); await page.click(".wpage__list .add-row button:has-text('Add')"); await wait(300); };
const addStep = async (label) => { await page.click(".flow__add"); await wait(300); await page.click(`.step-pick:has-text('${label}')`); await wait(300); };
const connect = async (label, value) => { await page.click(".inspector .link-btn:has-text('Connect to data')"); await wait(250); await page.locator(`.inspector select[aria-label='${label}']`).selectOption(value); await wait(300); };
const actionId = async (name) => (await proj()).logic.actions.find((a) => a.name === name)?.id;

await page.goto("http://localhost:4202/"); await wait(400);
await page.click(".tpl--blank"); await wait(1200);

// ---------- List of records with starting items ----------
await step("list variable", async () => {
  await ws("Data");
  await newVar("Todos", "list");
  check("list variable opens", (await page.locator(".detail__title").textContent()) === "todos");
  check("lists hold records by default", await page.isVisible(".seg__opt.is-on:has-text('Records'), .seg__opt[aria-checked=true]:has-text('Records'), .seg__opt[aria-pressed=true]:has-text('Records')") || (await proj()).logic.state[0].item === undefined);
  await newField("Title", "string");
  await newField("Done", "boolean");
  check("two fields", (await page.locator(".var-field").count()) === 2);
  check("Add item is ready once there are fields", await page.locator("button:has-text('Add item')").isEnabled());
  await page.click("button:has-text('Add item')"); await wait(200);
  await page.click("button:has-text('Add item')"); await wait(200);
  check("two starting items", (await page.locator(".var-row").count()) === 2);
  await page.fill("input[aria-label='Item 1 title']", "Buy milk");
  await page.fill("input[aria-label='Item 2 title']", "Ship Wren");
  await page.click("button[role=switch][aria-label='Item 2 done']"); await wait(250);
  const sv = (await proj()).logic.state.find((s) => s.key === "todos");
  check("starting items saved", JSON.stringify(sv?.initial) === JSON.stringify([{ title: "Buy milk", done: false }, { title: "Ship Wren", done: true }]), JSON.stringify(sv?.initial));
  check("list row says how many it starts with", ((await page.locator(".nav-row:has-text('todos') .nav-row__sub").textContent()) ?? "").includes("2 items"));
  await page.locator("select[aria-label='Field done type']").selectOption("string"); await wait(250);
  check("changing a field type converts values", (await proj()).logic.state[0].initial[1].done === "true");
  await page.locator("select[aria-label='Field done type']").selectOption("boolean"); await wait(250);
  check("…and back", (await proj()).logic.state[0].initial[1].done === true);
  await page.screenshot({ path: join(shots, "v09b3-01-list.png") });
});

// ---------- Object variable ----------
await step("object variable", async () => {
  await newVar("Profile", "object");
  await newField("Name", "string");
  await page.fill("input[aria-label='Start name']", "Ada"); await wait(250);
  const sv = (await proj()).logic.state.find((s) => s.key === "profile");
  check("object variable with a starting field value", sv?.type === "object" && sv.initial?.name === "Ada", JSON.stringify(sv));
});

// ---------- Actions with list + object steps ----------
await step("actions", async () => {
  await ws("Logic");
  await newAction("Remove todo");
  await addStep("Remove item");
  check("Remove item defaults to the tapped row", (await page.inputValue(".step input[aria-label='Item number']")) === "index");
  await newAction("Toggle todo");
  await addStep("Change item");
  await page.locator(".step select[aria-label='Field']").selectOption("done"); await wait(200);
  await page.fill(".step input[aria-label='New value']", "!item.done"); await wait(300);
  await newAction("Add todo");
  await addStep("Add item");
  await page.fill(".step input[aria-label='New item title']", "concat('Task ', len(todos) + 1)"); await wait(200);
  await page.fill(".step input[aria-label='New item done']", "false"); await wait(200);
  check("formula errors stay quiet for good formulas", (await page.locator(".step .formula-error, .step .rules__err").count()) === 0);
  await addStep("Set field");
  await page.fill(".step >> nth=1 >> input[aria-label='New value']", "'Grace'"); await wait(300);
  const a = (await proj()).logic.actions;
  const tg = a.find((x) => x.name === "Toggle todo")?.steps[0], ad = a.find((x) => x.name === "Add todo")?.steps;
  check("Change item saved", tg?.kind === "updateItem" && tg.field === "done" && tg.value === "!item.done", JSON.stringify(tg));
  check("Add item saved with field formulas", ad?.[0]?.kind === "addItem" && ad[0].fields.some((x) => x.key === "title" && x.value.startsWith("concat")), JSON.stringify(ad?.[0]));
  check("Set field saved", ad?.[1]?.kind === "setField" && ad[1].key === "profile" && ad[1].field === "name" && ad[1].value === "'Grace'", JSON.stringify(ad?.[1]));
  await page.screenshot({ path: join(shots, "v09b3-02-steps.png") });
});

// ---------- Repeater on the canvas ----------
await step("repeater", async () => {
  await ws("Design");
  await add("layout.repeat");
  const rows = f.locator(".l-repeat > p");
  check("repeater draws one row per item", (await rows.count()) === 2 && (await rows.nth(0).textContent()) === "Buy milk" && (await rows.nth(1).textContent()) === "Ship Wren", (await rows.allTextContents()).join("|"));
  await left("Layers");
  check("layer says what it repeats", await page.locator(".sidebar--left .layer__name", { hasText: /^Repeater: todos$/ }).isVisible());
  // A row number next to each title.
  await page.locator(".sidebar--left .layer__name", { hasText: /^Text/ }).first().click(); await wait(250);
  await add("element.text");
  await connect("Text", "index");
  check("row number binding", (await f.locator(".l-repeat > p").allTextContents()).join("|") === "Buy milk|0|Ship Wren|1");
  // An HTML button showing item.done, toggling it on click.
  await add("html.element");
  await page.fill("input[aria-label='Tag']", "button"); await wait(250);
  await connect("Text", "item.done");
  await page.locator(".inspector select[aria-label='On click']").selectOption(await actionId("Toggle todo")); await wait(300);
  check("bound HTML button per row", (await f.locator(".l-repeat > button").allTextContents()).join("|") === "false|true");
  // A Remove button per row.
  await add("element.button");
  await page.locator(".inspector select[aria-label='On click']").selectOption(await actionId("Remove todo")); await wait(300);
  check("remove buttons in every row", (await f.locator(".l-repeat > button.btn").count()) === 2);
  // Outside the repeater: Add + the profile name.
  await deselect(); await wait(150);
  await add("element.button");
  await page.locator(".inspector select[aria-label='On click']").selectOption(await actionId("Add todo")); await wait(300);
  await deselect(); await wait(150);
  await add("element.text");
  await connect("Text", "state.profile.name");
  check("object field binding shows the starting value", (await f.locator("#nb-root > div > p").last().textContent()) === "Ada");
  await page.screenshot({ path: join(shots, "v09b3-03-repeater.png") });
});

// ---------- Preview: the steps run with the tapped row ----------
await step("preview", async () => {
  await preview(true);
  await f.locator(".l-repeat > button:not(.btn)").first().click(); await wait(300);
  check("Change item flips the tapped row", (await f.locator(".l-repeat > button:not(.btn)").allTextContents()).join("|") === "true|true");
  await f.locator(".l-repeat > button.btn").nth(1).click(); await wait(300);
  check("Remove item drops the tapped row", (await f.locator(".l-repeat > p").allTextContents()).join("|") === "Buy milk|0");
  await f.locator("#nb-root > div > button.btn").last().click(); await wait(300);
  check("Add item appends a row from formulas", (await f.locator(".l-repeat > p").allTextContents()).join("|") === "Buy milk|0|Task 2|1", (await f.locator(".l-repeat > p").allTextContents()).join("|"));
  check("new row starts with done = false", (await f.locator(".l-repeat > button:not(.btn)").allTextContents()).join("|") === "true|false");
  check("Set field changed the object", (await f.locator("#nb-root > div > p").last().textContent()) === "Grace");
  await page.screenshot({ path: join(shots, "v09b3-04-preview.png") });
  await preview(false);
  check("back in Edit the starting items show again", (await f.locator(".l-repeat > p").allTextContents()).join("|") === "Buy milk|0|Ship Wren|1");
});

// ---------- Checks ----------
await step("issues", async () => {
  const before = await page.evaluate(() => { const p = window.__nbStudio.getState().project; return p.logic.state.length; });
  check("project still has both variables", before === 2);
});

check("no runtime errors", errors.length === 0, errors.slice(0, 3).join(" | "));
console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
await browser.close(); server.close();
process.exit(results.every(Boolean) ? 0 : 1);
