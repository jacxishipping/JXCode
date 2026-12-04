// v2.1a Backend workflows in the browser: Logic → Backend, make a webhook workflow, add Keep a value + Log + Reply
// steps, key switch, schedule trigger, test run with a sample event, duplicate + delete, phone layout.
import { createRequire } from "node:module";
import http from "node:http";
import { readFileSync, mkdirSync } from "node:fs";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const html = readFileSync(process.argv[2]);
const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
const PORT = 4441;
const results = []; const check = (n, ok, d = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${n}${d ? " :: " + String(d).slice(0, 300) : ""}`); };
const step = async (name, fn) => { try { await fn(); } catch (e) { check(`${name} (step crashed)`, false, String(e.message).split("\n").slice(0, 3).join(" / ")); } };
const srv = http.createServer((q, r) => { r.writeHead(200, { "content-type": "text/html" }); r.end(html); }).listen(PORT);
const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome", args: ["--no-sandbox"] });
const errors = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.route(/picsum|wren\.osian\.tech|fonts\.googleapis|fonts\.gstatic/, (r) => r.fulfill({ status: 200, contentType: "text/css", body: "/* stub */" }));
const page = await ctx.newPage(); page.setDefaultTimeout(8000); page.on("pageerror", (e) => errors.push(e.message));
const wait = (ms = 300) => page.waitForTimeout(ms);
const S = () => page.evaluate(() => window.__nbStudio.getState().project);
const flows = async () => (await S()).backend?.flows ?? [];
await page.goto(`http://localhost:${PORT}/`); await wait(500);
await page.click(".tpl--meridian"); await wait(1500);
await page.evaluate(() => window.__nbStudio.getState().setWorkspace("logic")); await wait(500);
const detail = page.locator("[data-flow-detail]");

await step("make a webhook workflow", async () => {
  check("Backend group with three ways to start", await page.locator(".add-row--flows button").count() === 3);
  await page.locator(".add-row--flows button", { hasText: "Webhook" }).click(); await wait(500);
  const fs = await flows();
  check("added + opened", fs.length === 1 && fs[0].trigger.kind === "webhook" && await detail.isVisible());
  await detail.locator("input[aria-label='Workflow name']").fill("Order paid"); await wait(300);
  check("renamed", (await flows())[0].name === "Order paid");
  check("listed with its name", await page.locator(".nav-row[data-flow]", { hasText: "Order paid" }).isVisible());
  check("address shown", (await detail.locator(".flow-url").innerText()).includes("/api/flows/"));
  const sw = detail.getByRole("switch", { name: "Needs a key" });
  check("key switch is there", await sw.count() === 1, String(await sw.count()));
  check("webhooks need a key by default", (await flows())[0].trigger.key === true);
  await sw.click(); await wait(300);
  check("switch off = public", !(await flows())[0].trigger.key && (await detail.innerText()).includes("Anyone with the address"));
  await sw.click(); await wait(300);
  check("key switch back on", (await flows())[0].trigger.key === true, JSON.stringify((await flows())[0].trigger));
  check("key hint names the env var", (await detail.innerText()).includes("FLOW_"));
});

const addStep = async (label) => {
  await detail.locator("button.flow__add").last().click(); await wait(300);
  await page.locator(".step-pick").filter({ has: page.locator("strong", { hasText: new RegExp(`^${label}$`) }) }).first().click(); await wait(300);
};
await step("backend steps only in a workflow", async () => {
  await detail.locator("button.flow__add").last().click(); await wait(300);
  const picks = await page.locator(".step-pick strong").allInnerTexts();
  check("offers Reply + Keep a value + Log + Send email", ["Reply", "Keep a value", "Log", "Send email"].every((x) => picks.includes(x)), picks.join(", "));
  check("but not page-only steps", !picks.includes("Navigate") && !picks.includes("Open modal") && !picks.includes("Take photo"), picks.join(", "));
  await page.keyboard.press("Escape"); await wait(300);
  check("starts with a Log + Reply", (await flows())[0].steps.map((s) => s.kind).join(",") === "log,respond");
  while (await detail.locator("button[aria-label='Remove step']").count()) { await detail.locator("button[aria-label='Remove step']").first().click(); await wait(250); }
  await addStep("Keep a value");
  await detail.locator("input[aria-label='Value name']").last().fill("total");
  await detail.locator("input[aria-label='Value formula'], textarea[aria-label='Value formula']").last().fill("event.qty * 2");
  await addStep("Log");
  await detail.locator("input[aria-label='Log line'], textarea[aria-label='Log line']").last().fill("Order {event.id} total {vars.total}");
  await addStep("Reply");
  await detail.locator("input[aria-label='Reply body'], textarea[aria-label='Reply body']").last().fill('{"ok": true, "total": "{vars.total}"}');
  await wait(400);
  const f = (await flows())[0];
  check("three steps saved", f.steps.map((s) => s.kind).join(",") === "flowSet,log,respond", f.steps.map((s) => s.kind).join(","));
});

await step("test run with a sample event", async () => {
  await detail.locator("textarea[aria-label='Test event']").fill('{"id": 42, "qty": 3}'); await wait(300);
  await detail.getByRole("button", { name: "Run test" }).click();
  await detail.locator("[data-test-reply]").waitFor({ timeout: 8000 });
  const reply = await detail.locator("[data-test-reply]").innerText();
  check("reply uses the kept value", reply.includes("6") && reply.includes("ok"), reply);
  const log = await detail.locator("[data-test-log]").innerText().catch(() => "");
  check("log line filled in", log.includes("Order 42 total 6"), log);
  await page.screenshot({ path: `${shots}/1-test-run.png` });
  await detail.locator("textarea[aria-label='Test event']").fill("{nope"); await wait(300);
  check("bad JSON is caught before running", (await detail.innerText()).includes("Not valid JSON") && await detail.getByRole("button", { name: "Run test" }).isDisabled());
});

await step("schedule trigger", async () => {
  await page.locator(".add-row--flows button", { hasText: "Schedule" }).click(); await wait(500);
  const fs = await flows();
  check("schedule workflow added", fs.length === 2 && fs[1].trigger.kind === "schedule");
  await detail.locator("select[aria-label='How often']").selectOption("1w"); await wait(200);
  await detail.locator("select[aria-label='Weekday']").selectOption("5"); await wait(200);
  await detail.locator("input[aria-label='Time (UTC)']").fill("07:30"); await wait(300);
  const t = (await flows())[1].trigger;
  check("every Friday 07:30 UTC", t.every === "1w" && t.weekday === 5 && t.at === "07:30", JSON.stringify(t));
  check("no address for schedules", !(await detail.locator(".flow-url").count()));
});

await step("duplicate + delete", async () => {
  await detail.getByRole("button", { name: "Duplicate" }).click(); await wait(400);
  check("duplicated", (await flows()).length === 3);
  await detail.locator("button[title='Delete workflow']").click(); await wait(200);
  await detail.getByRole("button", { name: "Delete for real" }).click(); await wait(400);
  check("deleted after the second tap", (await flows()).length === 2);
  check("undo brings it back", await page.evaluate(() => { const s = window.__nbStudio.getState(); s.undo(); return (s.project, window.__nbStudio.getState().project.backend.flows.length); }) === 3);
});

await step("phones", async () => {
  await page.setViewportSize({ width: 390, height: 844 }); await wait(700);
  const w = await page.evaluate(() => document.documentElement.scrollWidth);
  check("no sideways scroll", w <= 391, String(w));
  await page.screenshot({ path: `${shots}/2-phone.png` });
});

check("no page errors", errors.length === 0, errors.join(" | "));
console.log(`${results.filter(Boolean).length}/${results.length} passed`);
await browser.close(); srv.close();
process.exit(results.every(Boolean) ? 0 : 1);
