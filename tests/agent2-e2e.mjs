// v2.4b Wren Agent upgrade: resizable panel, saved chats, Markdown replies, pictures made + kept in Assets + used on a
// layer, the studio driver (look / click) with approvals, thinking effort per model, token counts.
import { createRequire } from "node:module";
import http from "node:http";
import { readFileSync, mkdirSync } from "node:fs";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const html = readFileSync(process.argv[2]);
const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
const PORT = 4491, API = 4492;
const results = []; const check = (n, ok, d = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${n}${d ? " :: " + String(d).slice(0, 300) : ""}`); };
const step = async (name, fn) => { try { await fn(); } catch (e) { check(`${name} (step crashed)`, false, String(e.message).split("\n").slice(0, 3).join(" / ")); } };
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFklEQVR42mP8z8DwnwEIGBkZGRgYAAAvAAT/5V6m1QAAAABJRU5ErkJggg==";
const calls = [], imageCalls = [];
const api = http.createServer(async (q, r) => {
  const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" };
  if (q.method === "OPTIONS") { r.writeHead(204, cors); return r.end(); }
  const send = (s, j) => { r.writeHead(s, { ...cors, "Content-Type": "application/json" }); r.end(JSON.stringify(j)); };
  if (q.url === "/v1/models") return send(200, { data: [{ id: "gpt-5-mock" }, { id: "gpt-image-1" }] });
  let raw = ""; for await (const c of q) raw += c; const body = JSON.parse(raw);
  if (q.url === "/v1/images/generations") { imageCalls.push(body); return send(200, { data: [{ b64_json: PNG }] }); }
  calls.push(body);
  const msgs = body.messages;
  const lastUser = [...msgs].reverse().find((m) => m.role === "user" && (typeof m.content === "string" || !String(m.content[0]?.text ?? "").startsWith("Picture from the tool above")));
  const txt = typeof lastUser.content === "string" ? lastUser.content : lastUser.content.map((c) => c.text ?? "").join(" ");
  const since = msgs.slice(msgs.lastIndexOf(lastUser) + 1).filter((m) => m.role === "tool");
  const last = since.at(-1)?.content ?? "";
  const call = (name, args) => send(200, { choices: [{ message: { role: "assistant", content: null, tool_calls: [{ id: `c${calls.length}`, type: "function", function: { name, arguments: JSON.stringify(args) } }] } }], usage: { prompt_tokens: 12000, completion_tokens: 80, prompt_tokens_details: { cached_tokens: 9000 } } });
  const say = (t) => send(200, { choices: [{ message: { role: "assistant", content: t } }], usage: { prompt_tokens: 12500, completion_tokens: 40, prompt_tokens_details: { cached_tokens: 11000 } } });
  if (/^hello/i.test(txt)) return say("**Hi!** Here's `code` and a list:\n- one\n- two");
  if (/picture/i.test(txt)) { if (!since.length) return call("generate_image", { prompt: "A calm matte studio desk, soft light", shape: "landscape" }); return say(`Done: ${last.split("\n")[0]}`); }
  if (/look around/i.test(txt)) { if (!since.length) return call("studio_ui", { action: "look", filter: "Export" }); if (since.length === 1) return call("studio_ui", { action: "click", label: "Preview" }); return say(`Looked: ${last.split("\n")[0]}`); }
  if (/publish/i.test(txt)) { if (!since.length) return call("send_push", { title: "Hi everyone", body: "x" }); return say(`Push said: ${last.split("\n")[0]}`); }
  return say("ok");
}).listen(API);
const srv = http.createServer((q, r) => { r.writeHead(200, { "content-type": "text/html" }); r.end(html); }).listen(PORT);
const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome" });
const errors = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.route(/picsum|wren\.osian\.tech|fonts\.googleapis|fonts\.gstatic/, (r) => r.fulfill({ status: 200, contentType: "text/css", body: "/* stub */" }));
const page = await ctx.newPage(); page.setDefaultTimeout(8000); page.on("pageerror", (e) => errors.push(e.message));
const wait = (ms = 300) => page.waitForTimeout(ms);
const pane = page.locator("[data-agent]");
const box = pane.locator("textarea[aria-label='Message Wren Agent']");
const replies = () => pane.locator(".agent__msg:not(.agent__msg--me)").count();
const newReply = async (n, t) => page.waitForFunction(([n, t]) => { const a = [...document.querySelectorAll("[data-agent] .agent__msg:not(.agent__msg--me)")]; return a.length > n && a.at(-1).textContent.includes(t); }, [n, t], { timeout: 20000 });
const sendMsg = async (t, expect) => { const n = await replies(); await box.fill(t); await page.keyboard.press("Enter"); await newReply(n, expect); };

await page.goto(`http://localhost:${PORT}/`); await wait(500);
await page.click(".tpl--meridian"); await wait(1500);
await page.click(".tb-agent"); await wait(400);
await step("set up a custom service with a GPT-5-like model", async () => {
  await pane.locator(".agent__prov", { hasText: "Other (OpenAI-compatible)" }).click(); await wait(200);
  await pane.locator("input[aria-label='API address']").fill(`http://127.0.0.1:${API}/v1`);
  await pane.locator("input[aria-label$=' key']").fill("k"); await pane.getByRole("button", { name: "Save", exact: true }).click(); await wait(300);
  await pane.getByRole("button", { name: "Load the list" }).click(); await wait(500);
  await pane.locator("select[aria-label='Model']").selectOption("gpt-5-mock"); await wait(150);
  check("Thinking effort offered for a reasoning model", await pane.locator("select[aria-label='Thinking effort']").isVisible());
  await pane.locator("select[aria-label='Thinking effort']").selectOption("high");
  check("Picture model lists the service's image model", (await pane.locator("select[aria-label='Picture model'] option").allInnerTexts()).some((t) => t.includes("gpt-image-1")));
  // v2.4f: no picture model until the person picks one (Wren doesn't choose for them)
  check("picture model starts unpicked", (await pane.locator("select[aria-label='Picture model']").inputValue()) === "");
  // v2.4f: the address is remembered per service
  await pane.locator(".agent__prov", { hasText: "OpenRouter" }).click(); await wait(200);
  await pane.locator(".agent__prov", { hasText: "Other (OpenAI-compatible)" }).click(); await wait(200);
  check("the OpenAI-compatible address comes back", (await pane.locator("input[aria-label='API address']").inputValue()) === `http://127.0.0.1:${API}/v1`);
  check("…and so does its model", (await pane.locator("select[aria-label='Model']").inputValue()) === "gpt-5-mock");
  check("the address is offered again later", await page.evaluate(() => (JSON.parse(localStorage.getItem("wren.agent") ?? "{}").recentBases ?? []).length >= 1));
  await pane.locator("select[aria-label='Picture model']").selectOption("gpt-image-1");
  check("Lean context switch is on by default", (await pane.locator("[aria-label='Lean context']").getAttribute("aria-checked")) === "true");
  await pane.getByRole("button", { name: "Start chatting" }).click(); await wait(250);
});
await step("Markdown replies, effort sent, token counts", async () => {
  await sendMsg("hello there", "Hi!");
  const md = pane.locator(".agent__msg--md").last();
  check("bold, inline code and a list render", (await md.locator("strong").count()) === 1 && (await md.locator("code").count()) === 1 && (await md.locator("li").count()) === 2);
  const b = calls.at(-1);
  check("effort goes out as reasoning_effort", b.reasoning_effort === "high", JSON.stringify({ e: b.reasoning_effort, t: b.temperature }));
  check("no temperature for a reasoning model", b.temperature === undefined);
  check("what you're looking at rides on your message, not the system prompt", /\[Now: page/.test(JSON.stringify(b.messages.at(-1))) && !/\[Now:/.test(b.messages[0].content));
  check("token use shown", /13k in · 40 out · 11k cached/.test(await pane.locator(".agent__usage").last().innerText()), await pane.locator(".agent__usage").last().innerText());
});
await step("pictures: made, kept in Assets, used on a layer", async () => {
  const assets0 = await page.evaluate(() => (window.__nbStudio.getState().project.assets ?? []).length);
  await sendMsg("make a hero picture", "Done:");
  check("the picture model was called", imageCalls.length === 1 && imageCalls[0].model === "gpt-image-1" && imageCalls[0].size === "1536x1024", JSON.stringify(imageCalls[0] ?? {}));
  check("picture shows in the chat", (await pane.locator("[data-agent-picture] img").count()) === 1);
  check("…and it's in Assets", await page.evaluate(() => (window.__nbStudio.getState().project.assets ?? []).length) === assets0 + 1);
  const imgId = await page.evaluate(() => { const st = window.__nbStudio.getState(); const f = (n) => n.type === "element.image" ? n : (n.children ?? []).map(f).find(Boolean); const n = st.project.pages.map((p) => f(p.root)).find(Boolean); st.select(n.id); return n.id; });
  await wait(200);
  await pane.getByRole("button", { name: "Use on selected layer" }).click(); await wait(300);
  const src = await page.evaluate((id) => { const st = window.__nbStudio.getState(); const f = (n) => n.id === id ? n : (n.children ?? []).map(f).find(Boolean); return st.project.pages.map((p) => f(p.root)).find(Boolean).props.src; }, imgId);
  check("Use on selected layer sets the Image's picture", /^asset:/.test(src), src);
  await page.screenshot({ path: `${shots}/agent2-picture.png` });
});
await step("the studio driver: look + click like a person; agent panel stays out of it", async () => {
  await sendMsg("look around please", "Looked:");
  const lookRes = calls.at(-1).messages.filter((m) => m.role === "tool").map((m) => m.content).join("\n");
  check("look lists studio controls", /"label":"Export/.test(lookRes), lookRes.slice(0, 200));
  check("look never lists the agent's own panel", !/Message Wren Agent/.test(lookRes));
  check("click pressed Preview", await page.evaluate(() => window.__nbStudio.getState().mode) === "preview");
  await page.evaluate(() => window.__nbStudio.getState().setMode("edit")); await wait(200);
});
await step("approval: things that reach people wait for a tap", async () => {
  const n = await replies(); await box.fill("publish an announcement"); await page.keyboard.press("Enter");
  await pane.locator("[data-agent-approve]").waitFor({ timeout: 10000 });
  check("approval card asks first", /Send a real push notification: "Hi everyone"/.test(await pane.locator("[data-agent-approve]").innerText()));
  await pane.getByRole("button", { name: "Not now" }).click();
  await newReply(n, "Push said:");
  check("saying no stops it", /said no/.test(await pane.locator(".agent__msg:not(.agent__msg--me)").last().innerText()));
});
await step("resizable: drag the edge, remembered", async () => {
  const w0 = (await pane.boundingBox()).width;
  const g = await pane.locator("[data-agent-grip]").boundingBox();
  await page.mouse.move(g.x + 3, g.y + g.height / 2); await page.mouse.down(); await page.mouse.move(g.x - 260, g.y + g.height / 2, { steps: 6 }); await page.mouse.up(); await wait(200);
  const w1 = (await pane.boundingBox()).width;
  check("wider after dragging", w1 > w0 + 200, `${w0} → ${w1}`);
  check("remembered", Number(await page.evaluate(() => localStorage.getItem("wren.agent.w"))) > 600);
  await page.screenshot({ path: `${shots}/agent2-wide.png` });
});
await step("saved chats survive a reload; new chat, switch back", async () => {
  await wait(800);
  await page.reload(); await wait(800);
  await page.locator(".proj__open").first().click().catch(() => {}); await wait(1500);
  if (!(await pane.isVisible())) await page.click(".tb-agent"); await wait(800);
  check("panel keeps its width", (await pane.boundingBox()).width > 600);
  check("the chat came back", (await pane.locator(".agent__msg--me").count()) >= 4, String(await pane.locator(".agent__msg--me").count()));
  check("…with its picture", (await pane.locator("[data-agent-picture] img").count()) === 1);
  await pane.getByRole("button", { name: "New chat" }).click(); await wait(200);
  check("new chat starts empty", (await pane.locator(".agent__msg").count()) === 0);
  await sendMsg("hello again", "Hi!"); await wait(800);
  await pane.locator("[data-agent-chats]").click(); await wait(200);
  const rows = await pane.locator(".agent__chatname").allInnerTexts();
  check("both chats listed", rows.length === 2 && rows.some((r) => r.startsWith("hello there")), rows.join(" | "));
  await pane.locator(".agent__chatname", { hasText: "hello there" }).click(); await wait(400);
  check("switching back opens the old chat", (await pane.locator(".agent__msg--me").count()) >= 4);
});
await step("phone: a sheet with a drag grip", async () => {
  await page.setViewportSize({ width: 390, height: 844 }); await wait(500);
  const sw = await page.evaluate(() => document.documentElement.scrollWidth);
  check("no sideways scroll", sw <= 391, String(sw));
  await page.screenshot({ path: `${shots}/agent2-phone.png` });
});
check("no page errors", errors.length === 0, errors.join(" | "));
console.log(`${results.filter(Boolean).length}/${results.length} passed`);
await browser.close(); srv.close(); api.close();
process.exit(results.every(Boolean) ? 0 : 1);
