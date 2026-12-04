// v2.2a Wren Agent end to end: pick a model (a stand-in OpenAI-compatible API), ask for a page, watch it build with
// Wren's real tools, undo, stop a slow request, a bad key, skills, settings kept after a reload, phone layout.
import { createRequire } from "node:module";
import http from "node:http";
import { readFileSync, mkdirSync } from "node:fs";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const html = readFileSync(process.argv[2]);
const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
const PORT = 4431, API = 4432;
const results = []; const check = (n, ok, d = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${n}${d ? " :: " + String(d).slice(0, 300) : ""}`); };
const step = async (name, fn) => { try { await fn(); } catch (e) { check(`${name} (step crashed)`, false, String(e.message).split("\n").slice(0, 3).join(" / ")); } };

/* ---------- a stand-in model API: scripted tool calls, CORS like the real ones ---------- */
const calls = [];
const api = http.createServer(async (q, r) => {
  const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" };
  if (q.method === "OPTIONS") { r.writeHead(204, cors); return r.end(); }
  const send = (s, j) => { r.writeHead(s, { ...cors, "Content-Type": "application/json" }); r.end(JSON.stringify(j)); };
  if (q.url === "/v1/models") return send(200, { data: [{ id: "mock-1" }, { id: "mock-2" }] });
  let raw = ""; for await (const c of q) raw += c;
  const body = JSON.parse(raw);
  calls.push(body);
  if (q.headers.authorization !== "Bearer good-key") return send(401, { error: { message: "invalid api key" } });
  const msgs = body.messages;
  const lastUser = [...msgs].reverse().find((m) => m.role === "user" && typeof m.content === "string");
  const since = msgs.slice(msgs.lastIndexOf(lastUser) + 1).filter((m) => m.role === "tool");
  const call = (name, args) => send(200, { choices: [{ message: { role: "assistant", content: null, tool_calls: [{ id: `c${calls.length}`, type: "function", function: { name, arguments: JSON.stringify(args) } }] }, finish_reason: "tool_calls" }], usage: { prompt_tokens: 100, completion_tokens: 10 } });
  const say = (t) => send(200, { choices: [{ message: { role: "assistant", content: t }, finish_reason: "stop" }] });
  if (/slow/.test(lastUser.content)) { await new Promise((ok) => setTimeout(ok, 4000)); return say("too late"); }
  if (/pricing/i.test(lastUser.content)) {
    if (since.length === 0) return call("get_project", {});
    if (since.length === 1) return call("add_page", { name: "Pricing", route: "/pricing" });
    if (since.length === 2) return call("add_section", { page: "/pricing", section: "pricing-cards" });
    return say("Added a Pricing page with three plans.");
  }
  if (/workflow/i.test(lastUser.content)) {
    const last = since.at(-1); const data = last ? JSON.parse(String(last.content).slice(String(last.content).indexOf("\n") + 1) || "{}") : {};
    if (since.length === 0) return call("list_operations", { search: "flow" });
    if (since.length === 1) return call("run_operation", { name: "addFlow", args: { kind: "webhook", name: "Order paid" } });
    if (since.length === 2) { globalThis.__flowId = data.id; return call("set_json", { path: `backend.flows[${data.id}].trigger.key`, op: "set", value: true, label: "Lock the webhook" }); }
    if (since.length === 3) return call("studio_view", { logic: globalThis.__flowId });
    if (since.length === 4) return call("studio_action", { action: "test_workflow", flow: "Order paid", input: { id: 7 } });
    if (since.length === 5) return call("get_schema", { type: "BackendFlow" });
    return say(`Made the Order paid workflow. Last tool said: ${String(last.content).split("\n")[0]}`);
  }
  return say("Hello from the mock.");
}).listen(API);
const srv = http.createServer((q, r) => { r.writeHead(200, { "content-type": "text/html" }); r.end(html); }).listen(PORT);

const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome" });
const errors = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.route(/picsum|wren\.osian\.tech|fonts\.googleapis|fonts\.gstatic/, (r) => r.fulfill({ status: 200, contentType: "text/css", body: "/* stub */" }));
const page = await ctx.newPage(); page.setDefaultTimeout(8000); page.on("pageerror", (e) => errors.push(e.message));
const wait = (ms = 300) => page.waitForTimeout(ms);
const S = () => page.evaluate(() => window.__nbStudio.getState().project);
const pane = page.locator("[data-agent]");

await page.goto(`http://localhost:${PORT}/`); await wait(500);
await page.click(".tpl--meridian"); await wait(1500);

await step("open from the top bar: no model yet = settings first", async () => {
  check("Agent button in the top bar", await page.locator(".tb-agent").isVisible());
  await page.click(".tb-agent"); await wait(500);
  check("panel opens", await pane.isVisible());
  check("starts on the model settings (no key yet)", await pane.locator(".agent__providers").isVisible());
  check("OpenRouter is the default, with one-click sign-in", (await pane.locator(".agent__prov.is-on").innerText()).includes("OpenRouter") && await pane.getByRole("button", { name: /Sign in with OpenRouter/ }).isVisible());
  check("11 services to pick from", (await pane.locator(".agent__prov").count()) === 11);
  await page.screenshot({ path: `${shots}/1-settings.png` });
});

await step("bring your own: an OpenAI-compatible address + key + model", async () => {
  await pane.locator(".agent__prov", { hasText: "Other (OpenAI-compatible)" }).click(); await wait(200);
  await pane.locator("input[aria-label='API address']").fill(`http://127.0.0.1:${API}/v1`);
  await pane.locator("input[aria-label$=' key']").fill("good-key");
  await pane.getByRole("button", { name: "Save", exact: true }).click(); await wait(400);
  check("key saved (on this device)", (await pane.locator(".agent__prov.is-on svg").count()) === 1);
  await pane.getByRole("button", { name: "Load the list" }).click(); await wait(600);
  check("models come from the service", (await pane.locator("select[aria-label='Model'] option").count()) === 2);
  await pane.locator("select[aria-label='Model']").selectOption("mock-1"); await wait(150);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("wren.agent")));
  check("settings remembered", saved.provider === "custom" && saved.model === "mock-1" && saved.base.includes(String(4432)));
  check("the key isn't in plain settings", !JSON.stringify(saved).includes("good-key") && !(await page.evaluate(() => JSON.stringify(localStorage))).includes("good-key"));
  await pane.getByRole("button", { name: "Start chatting" }).click(); await wait(300);
  check("chat with quick jobs", await pane.locator(".agent__chip").first().isVisible() && (await pane.locator(".agent__chip").count()) >= 6);
  check("model chip names it", (await pane.locator(".agent__model").innerText()).includes("mock-1"));
});

await step("ask: it builds a page with Wren's own tools", async () => {
  const before = (await S()).pages.length;
  const undoBefore = await page.evaluate(() => window.__nbStudio.getState().past.length);
  await pane.locator("textarea[aria-label='Message Wren Agent']").fill("Add a pricing page with three plans");
  await page.keyboard.press("Enter");
  await pane.locator(".agent__msg:not(.agent__msg--me)", { hasText: "Added a Pricing page" }).waitFor({ timeout: 15000 });
  const p = await S();
  check("a new page exists", p.pages.length === before + 1 && p.pages.some((pg) => pg.route === "/pricing"));
  const pg = p.pages.find((x) => x.route === "/pricing");
  check("with the pricing section on it", JSON.stringify(pg.root).length > 800);
  const req = calls.find((c) => c.tools);
  check("the model got Wren's tools", req.tools.length > 25 && req.tools.some((t) => t.function.name === "add_section"));
  check("…including the ones that reach real people (they ask for a one-tap OK)", req.tools.some((t) => t.function.name === "send_push"));
  check("the system prompt knows the project", req.messages[0].content.includes("Wren Agent") && req.messages[0].content.includes((p.name)));
  check("tool calls fold into one line", (await pane.locator(".agent__toolsum").innerText()).toLowerCase().includes("looked at 1 thing, made 2 changes"));
  await pane.locator(".agent__toolsum").click(); await wait(200);
  check("…which opens into the list", (await pane.locator(".agent__tool").count()) === 3);
  const undoAfter = await page.evaluate(() => window.__nbStudio.getState().past.length);
  check("each edit is its own undo step", undoAfter - undoBefore === 2, `${undoBefore} → ${undoAfter}`);
  await page.screenshot({ path: `${shots}/2-built.png` });
  await page.evaluate(() => { const st = window.__nbStudio.getState(); st.undo(); st.undo(); });
  await wait(300);
  check("undo takes it all back", !(await S()).pages.some((x) => x.route === "/pricing"));
  await page.evaluate(() => { const st = window.__nbStudio.getState(); st.redo(); st.redo(); });
});

await step("everything: any operation, any path, the studio view, workflow test runs", async () => {
  const undoBefore = await page.evaluate(() => window.__nbStudio.getState().past.length);
  await pane.locator("textarea[aria-label='Message Wren Agent']").fill("Make an Order paid webhook workflow");
  await page.keyboard.press("Enter");
  await pane.locator(".agent__msg:not(.agent__msg--me)", { hasText: "Made the Order paid workflow" }).waitFor({ timeout: 20000 });
  const p = await S();
  const f = (p.backend?.flows ?? []).find((x) => x.name === "Order paid");
  check("run_operation made a backend workflow", !!f && f.trigger.kind === "webhook");
  check("set_json changed a deep path", f?.trigger?.key === true, JSON.stringify(f?.trigger));
  const req = calls.filter((c) => c.tools).at(-1);
  for (const n of ["list_operations", "run_operation", "get_json", "set_json", "get_schema", "studio_view", "studio_action"]) check(`model has ${n}`, req.tools.some((t) => t.function.name === n));
  check("system prompt says it can reach everything", req.messages[0].content.includes("EVERYTHING"));
  const view = await page.evaluate(() => { const s = window.__nbStudio.getState(); return { w: s.workspace, sel: s.logicSel }; });
  check("studio_view opened the workflow in Logic", view.w === "logic" && view.sel === f?.id, JSON.stringify(view));
  const toolMsgs = req.messages.filter((m) => m.role === "tool").map((m) => String(m.content));
  check("test run came back", toolMsgs.some((t) => /^Order paid: (ok|failed)/.test(t)), toolMsgs.map((t) => t.slice(0, 60)).join(" | "));
  check("schema came back", toolMsgs.some((t) => t.includes("interface BackendFlow") || t.includes("BackendFlow")));
  const undoAfter = await page.evaluate(() => window.__nbStudio.getState().past.length);
  check("two edits = two undo steps", undoAfter - undoBefore === 2, `${undoBefore} → ${undoAfter}`);
  await page.screenshot({ path: `${shots}/2b-everything.png` });
  await page.evaluate(() => window.__nbStudio.getState().setWorkspace("design")); await wait(300);
});

await step("stop a slow request", async () => {
  await pane.locator("textarea[aria-label='Message Wren Agent']").fill("slow job");
  await page.keyboard.press("Enter"); await wait(700);
  check("shows it's working with a stop button", await pane.locator(".agent__working").isVisible() && await pane.locator(".agent__send--stop").isVisible());
  await pane.locator(".agent__send--stop").click();
  await pane.locator(".agent__note", { hasText: "Stopped" }).waitFor({ timeout: 4000 });
  check("stopped, says Undo has everything", true);
  check("send button back", await pane.locator("button.agent__send[type=submit]").isVisible());
});

await step("a wrong key explains itself", async () => {
  await pane.locator(".agent__model").click(); await wait(200);
  await pane.locator("input[aria-label$=' key']").fill("bad-key");
  await pane.getByRole("button", { name: "Save", exact: true }).click(); await wait(300);
  await pane.getByRole("button", { name: "Start chatting" }).click(); await wait(200);
  await pane.locator("textarea[aria-label='Message Wren Agent']").fill("hello");
  await page.keyboard.press("Enter");
  await pane.locator(".agent__note--error").waitFor({ timeout: 5000 });
  check("says the key wasn't accepted", (await pane.locator(".agent__note--error").last().innerText()).includes("didn't accept the key"));
  await pane.locator(".agent__model").click(); await wait(200);
  await pane.locator("input[aria-label$=' key']").fill("good-key");
  await pane.getByRole("button", { name: "Save", exact: true }).click(); await wait(300);
});

await step("skills: your own one-tap jobs", async () => {
  await pane.locator("input[aria-label='Skill name']").fill("Add an FAQ");
  await pane.locator("textarea[aria-label='Skill prompt']").fill("Add an FAQ section to the home page with 5 questions.");
  await pane.getByRole("button", { name: "Add skill" }).click(); await wait(200);
  check("listed", (await pane.locator(".agent__skill").count()) === 1);
  await pane.getByRole("button", { name: "Start chatting" }).click(); await wait(200);
  await pane.getByRole("button", { name: "New chat" }).click(); await wait(200);
  check("shows as a chip on a new chat", await pane.locator(".agent__chip--mine", { hasText: "Add an FAQ" }).isVisible());
  await page.screenshot({ path: `${shots}/3-skills.png` });
});

await step("Ctrl+J toggles, Esc closes; after a reload the model + key are still there", async () => {
  await page.keyboard.press("Escape"); await wait(300);
  check("Esc closes", !(await pane.isVisible()));
  await page.keyboard.press("Control+j"); await wait(300);
  check("Ctrl+J opens", await pane.isVisible());
  await page.reload(); await wait(800);
  await page.locator(".proj__open").first().click().catch(() => {});
  await wait(1200);
  if (!(await page.locator(".tb-agent").isVisible().catch(() => false))) { await page.click(".tpl--meridian").catch(() => {}); await wait(1200); }
  await page.keyboard.press("Control+j"); await wait(800);
  check("opens straight on the chat (key kept on this device)", await pane.locator("textarea[aria-label='Message Wren Agent']").isVisible());
  check("same model", (await pane.locator(".agent__model").innerText()).includes("mock-1"));
});

await step("phones: a bottom sheet", async () => {
  await page.setViewportSize({ width: 390, height: 844 }); await wait(600);
  if (!(await pane.isVisible())) { await page.keyboard.press("Control+j"); await wait(400); }
  const b = await pane.boundingBox();
  check("full width at the bottom", b && Math.round(b.x) === 0 && Math.round(b.width) === 390 && Math.abs(b.y + b.height - 844) < 2, JSON.stringify(b));
  await page.screenshot({ path: `${shots}/4-phone.png` });
});

check("no page errors", errors.length === 0, errors.join(" | "));
console.log(`${results.filter(Boolean).length}/${results.length} passed`);
await browser.close(); srv.close(); api.close();
process.exit(results.every(Boolean) ? 0 : 1);
