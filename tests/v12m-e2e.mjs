// v1.2m "Coming soon": one-click services whose OAuth app isn't on Connect yet (or Google services that need
// verification) show a Coming soon badge instead of a Connect button; switched-on ones still connect.
import { createRequire } from "node:module";
import http from "node:http";
import { readFileSync } from "node:fs";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const html = readFileSync(process.argv[2]);
const PORT = 4409;
const server = http.createServer((q, r) => { r.writeHead(200, { "content-type": "text/html" }); r.end(html); }).listen(PORT);
const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome" });
const results = []; const check = (n, ok, d = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${n}${d ? " :: " + d : ""}`); };
let verified = false;
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.route(/picsum|wren\.osian\.tech\/starter|fonts\.googleapis|fonts\.gstatic/, (r) => r.fulfill({ status: 200, contentType: "text/css", body: "/* stub */" }));
await ctx.route(/wren\.osian\.tech\/oauth\/providers/, (r) => r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ providers: [{ id: "google", name: "Google", verified }, { id: "github", name: "GitHub", verified: true }] }) }));
await ctx.route(/wren\.osian\.tech\/stock\/sources/, (r) => r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ sources: ["openverse"] }) }));
const page = await ctx.newPage(); page.setDefaultTimeout(8000);
const errors = []; page.on("pageerror", (e) => errors.push(e.message));
const step = async (name, fn) => { try { await fn(); } catch (e) { check(`${name} (step crashed)`, false, String(e.message).split("\n").slice(0, 3).join(" / ")); } };
const wait = (ms = 300) => page.waitForTimeout(ms);
const card = (id) => page.locator(`.int-card[data-provider='${id}']`);
const soon = async (id) => (await card(id).locator("[data-coming-soon]").count()) === 1 && await card(id).locator("button:has-text('Soon')").isDisabled();
const open = async () => { await page.goto(`http://localhost:${PORT}/`); await wait(400); await page.click(".tpl--blank"); await wait(1200); await page.click(".seg__opt[title='Integrations']"); await wait(800); };

await open();
await step("catalog marks what isn't switched on", async () => {
  check("Slack: Coming soon, button disabled", await soon("slack"));
  check("Stripe: Coming soon", await soon("stripe"));
  check("Notion: Coming soon", await soon("notion"));
  check("Google Sheets: Coming soon (Google not verified yet)", await soon("google-sheets"));
  check("Gmail: Coming soon (Google not verified yet)", await soon("gmail"));
  check("GitHub: Connect works", (await card("github").locator("[data-coming-soon]").count()) === 0 && (await card("github").locator("button:has-text('Connect')").count()) === 1);
  check("REST API (not one-click) untouched", (await card("rest").locator("[data-coming-soon]").count()) === 0 && (await card("rest").locator("button:has-text('Add')").count()) === 1);
  const n = await page.locator(".int-card [data-coming-soon]").count();
  check("most one-click services are marked", n >= 40, String(n));
});

await step("Store payments row", async () => {
  await page.click(".seg__opt[title='Store']"); await wait(400);
  await page.click("button:has-text('Store + starter pages')"); await wait(900);
  await page.click("[data-store-tab='payments']"); await wait(500);
  const rows = page.locator("[data-oneclick-service]");
  const n = await rows.count();
  let soonRows = 0, connectBtns = 0;
  for (let i = 0; i < n; i++) { soonRows += await rows.nth(i).locator("[data-coming-soon]").count(); connectBtns += await rows.nth(i).locator("button:has-text('Connect')").count(); }
  check("payments + Supabase rows say Coming soon, no Connect buttons", n >= 2 && soonRows === n && connectBtns === 0, `${n} rows, ${soonRows} soon, ${connectBtns} connect`);
  await page.screenshot({ path: "/tmp/soon-store.png" });
});

await step("Stock photos", async () => {
  await page.click(".seg__opt[title='Design']").catch(() => undefined); await wait(300);
  await page.click(".sidebar--left .sidebar__tabs .seg__opt:has-text('Assets')"); await wait(300);
  await page.click(".sidebar--left .assets__tabs .seg__opt:has-text('Stock photos')"); await wait(600);
  check("Unsplash + Pexels coming soon", ((await page.locator(".sidebar--left .stock__soon").textContent()) ?? "").includes("Unsplash + Pexels"));
});

verified = true;
await open();
await step("verified Google turns Sheets on", async () => {
  check("Google Sheets: Connect", (await card("google-sheets").locator("[data-coming-soon]").count()) === 0 && (await card("google-sheets").locator("button:has-text('Connect')").count()) === 1);
  check("Slack still soon", await soon("slack"));
  await page.screenshot({ path: "/tmp/soon-catalog.png" });
});

await step("Connect unreachable: nothing blocked", async () => {
  await ctx.unroute(/wren\.osian\.tech\/oauth\/providers/);
  await ctx.route(/wren\.osian\.tech\/oauth\/providers/, (r) => r.abort());
  await open();
  check("no Coming soon badges when Connect can't answer", (await page.locator(".int-card [data-coming-soon]").count()) === 0);
});

check("no page errors", errors.length === 0, errors.slice(0, 2).join(" | "));
await browser.close(); server.close();
const fails = results.filter((x) => !x).length;
console.log(`\n${results.length - fails}/${results.length} passed`);
process.exit(fails ? 1 : 0);
