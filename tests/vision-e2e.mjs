// v2.3d Wren Agent sees: vision decided per model (custom APIs too), screenshots reach the model as sharp JPEG tiles,
// pictures pasted / attached / dropped into the chat, a model that refuses pictures is remembered, manual override.
import { createRequire } from "node:module";
import http from "node:http";
import { readFileSync, mkdirSync } from "node:fs";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const html = readFileSync(process.argv[2]);
const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
const PORT = 4481, API = 4482;
const results = []; const check = (n, ok, d = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${n}${d ? " :: " + String(d).slice(0, 300) : ""}`); };
const step = async (name, fn) => { try { await fn(); } catch (e) { check(`${name} (step crashed)`, false, String(e.message).split("\n").slice(0, 3).join(" / ")); } };

const calls = [];
const imagesIn = (msgs) => msgs.flatMap((m) => Array.isArray(m.content) ? m.content.filter((c) => c.type === "image_url").map((c) => c.image_url.url) : []);
const api = http.createServer(async (q, r) => {
  const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" };
  if (q.method === "OPTIONS") { r.writeHead(204, cors); return r.end(); }
  const send = (s, j) => { r.writeHead(s, { ...cors, "Content-Type": "application/json" }); r.end(JSON.stringify(j)); };
  if (q.url === "/v1/models") return send(200, { data: [{ id: "arena-text-1" }, { id: "deepseek-coder-v2" }, { id: "qwen2.5-vl-72b-instruct" }, { id: "picky-vl" }] });
  let raw = ""; for await (const c of q) raw += c;
  const body = JSON.parse(raw); calls.push(body);
  const msgs = body.messages;
  const pics = imagesIn(msgs);
  if (body.model === "picky-vl" && pics.length) return send(400, { error: { message: "This model does not support image input" } });
  const lastUser = [...msgs].reverse().find((m) => m.role === "user" && (typeof m.content === "string" || m.content.some?.((c) => c.type === "text" && !c.text.startsWith("Picture from"))));
  const lastText = typeof lastUser.content === "string" ? lastUser.content : lastUser.content.find((c) => c.type === "text").text;
  const since = msgs.slice(msgs.lastIndexOf(lastUser) + 1).filter((m) => m.role === "tool");
  const call = (name, args) => send(200, { choices: [{ message: { role: "assistant", content: null, tool_calls: [{ id: `c${calls.length}`, type: "function", function: { name, arguments: JSON.stringify(args) } }] }, finish_reason: "tool_calls" }] });
  const say = (t) => send(200, { choices: [{ message: { role: "assistant", content: t }, finish_reason: "stop" }] });
  if (/look at the page/i.test(lastText)) {
    if (since.length === 0) return call("preview_screenshot", { page: "/", device: "desktop" });
    return say(`I can see ${pics.length} picture(s) of the page.`);
  }
  const mine = Array.isArray(lastUser.content) ? lastUser.content.filter((c) => c.type === "image_url").length : 0;
  return say(mine ? `I see your ${mine} picture(s).` : `Words only: ${lastText.slice(0, 60)}`);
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
const newReply = async (n, text) => { await page.waitForFunction(([n, t]) => { const a = [...document.querySelectorAll("[data-agent] .agent__msg:not(.agent__msg--me)")]; return a.length > n && a.at(-1).textContent.includes(t); }, [n, text], { timeout: 20000 }); };
const lastReply = () => pane.locator(".agent__msg:not(.agent__msg--me)").last().innerText();
const pickModel = async (m) => {
  await pane.locator(".agent__model").click(); await wait(200);
  const sel = pane.locator("select[aria-label='Model']");
  if (await sel.count()) await sel.selectOption(m); else await pane.locator("input[aria-label='Model']").fill(m);
  await wait(150);
};
const toChat = async () => { await pane.getByRole("button", { name: "Start chatting" }).click(); await wait(250); };
/** The variety of a picture's pixels (0 = one flat colour). */
const variety = (url) => page.evaluate(async (u) => { const i = new Image(); await new Promise((ok) => { i.onload = ok; i.src = u; }); const c = document.createElement("canvas"); c.width = 64; c.height = 64; const g = c.getContext("2d"); g.drawImage(i, 0, 0, 64, 64); const d = g.getImageData(0, 0, 64, 64).data; const set = new Set(); for (let k = 0; k < d.length; k += 4) set.add(`${d[k] >> 4},${d[k + 1] >> 4},${d[k + 2] >> 4}`); return { colours: set.size, w: i.naturalWidth, h: i.naturalHeight }; }, url);

await page.goto(`http://localhost:${PORT}/`); await wait(500);
await page.click(".tpl--meridian"); await wait(1500);
await page.click(".tb-agent"); await wait(400);
await step("custom OpenAI-compatible service (like an arena / relay key)", async () => {
  await pane.locator(".agent__prov", { hasText: "Other (OpenAI-compatible)" }).click(); await wait(200);
  await pane.locator("input[aria-label='API address']").fill(`http://127.0.0.1:${API}/v1`);
  await pane.locator("input[aria-label$=' key']").fill("k");
  await pane.getByRole("button", { name: "Save", exact: true }).click(); await wait(300);
  await pane.getByRole("button", { name: "Load the list" }).click(); await wait(500);
  await pane.locator("select[aria-label='Model']").selectOption("qwen2.5-vl-72b-instruct"); await wait(150);
  check("Can see pictures: Auto (yes) for a VL model on a custom service", (await pane.locator("select[aria-label='Can see pictures'] option:checked").innerText()) === "Auto (yes)");
  await toChat();
  check("model chip shows the eye", (await pane.locator("[data-agent-sees]").count()) === 1);
});
await step("the agent screenshots the page and the model really gets it", async () => {
  await box.fill("Look at the page and tell me what you see"); await page.keyboard.press("Enter");
  await pane.locator(".agent__msg:not(.agent__msg--me)", { hasText: "I can see" }).waitFor({ timeout: 20000 });
  const first = calls.filter((c) => c.model === "qwen2.5-vl-72b-instruct")[0];
  check("preview_screenshot offered", first.tools.some((t) => t.function.name === "preview_screenshot"));
  const last = calls.at(-1); const pics = imagesIn(last.messages);
  check("screenshot reached the model", pics.length >= 1 && (await lastReply()).includes(`${pics.length} picture`), await lastReply());
  check("as JPEG tiles, small enough for every API", pics.every((u) => u.startsWith("data:image/jpeg;base64,") && u.length < 1_500_000) && pics.length <= 4, pics.map((u) => u.length).join(","));
  const v = await variety(pics[0]);
  check("the picture actually shows the page (not blank)", v.colours > 12 && v.w <= 1280 && v.h <= 1400, JSON.stringify(v));
  const turn = last.messages.find((m) => Array.isArray(m.content) && m.content[0]?.text === "Picture from the tool above:");
  check("sent right after the tool reply (OpenAI format)", !!turn);
});
await step("paste / attach a picture into the chat", async () => {
  const png = await page.screenshot({ clip: { x: 0, y: 0, width: 600, height: 400 } });
  await pane.locator("input[data-agent-file]").setInputFiles({ name: "shot.png", mimeType: "image/png", buffer: png }); await wait(500);
  check("thumbnail shows before sending", (await pane.locator("[data-agent-pics] img").count()) === 1);
  await box.fill("What's in this?"); await page.keyboard.press("Enter");
  await pane.locator(".agent__msg:not(.agent__msg--me)", { hasText: "I see your 1 picture" }).waitFor({ timeout: 10000 });
  check("model got the attached picture", true);
  check("your bubble shows it", (await pane.locator(".agent__msg--me .agent__msgpics img").count()) === 1);
  // paste
  await page.evaluate(async (b64) => {
    const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)); const dt = new DataTransfer(); dt.items.add(new File([bin], "p.png", { type: "image/png" }));
    document.querySelector("textarea[aria-label='Message Wren Agent']").dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
  }, png.toString("base64")); await wait(500);
  check("pasting a screenshot adds it", (await pane.locator("[data-agent-pics] img").count()) === 1);
  await pane.getByRole("button", { name: "Remove picture 1" }).click(); await wait(150);
  check("and it can be removed", (await pane.locator("[data-agent-pics] img").count()) === 0);
  await page.screenshot({ path: `${shots}/vision-chat.png` });
});
await step("text-only model: no screenshot tool, a clear note", async () => {
  // v2.4f: pictures are on by default; only models Wren knows can't see (or that refused one) get words only.
  await pickModel("arena-text-1");
  check("unknown model: Auto (yes)", (await pane.locator("select[aria-label='Can see pictures'] option:checked").innerText()) === "Auto (yes)");
  await toChat();
  await pickModel("deepseek-coder-v2");
  check("Auto (no) for a text model", (await pane.locator("select[aria-label='Can see pictures'] option:checked").innerText()) === "Auto (no)");
  await toChat();
  const png = await page.screenshot({ clip: { x: 0, y: 0, width: 300, height: 200 } });
  await pane.locator("input[data-agent-file]").setInputFiles({ name: "s.png", mimeType: "image/png", buffer: png }); await wait(400);
  await box.fill("Can you check this"); await page.keyboard.press("Enter");
  await pane.locator(".agent__msg:not(.agent__msg--me)", { hasText: "Words only" }).waitFor({ timeout: 10000 });
  const c = calls.at(-1);
  check("no picture sent, no screenshot tool", imagesIn(c.messages).length === 0 && !c.tools.some((t) => t.function.name === "preview_screenshot"));
  check("says the model can't see", (await pane.locator(".agent__note", { hasText: "can't see pictures" }).count()) >= 1);
  check("the model is told a picture was left out", JSON.stringify(c.messages).includes("this model can't see pictures"));
});
await step("override: switch Can see pictures on", async () => {
  await pane.locator(".agent__model").click(); await wait(200);
  await pane.locator("select[aria-label='Can see pictures']").selectOption("on"); await wait(150); await toChat();
  const n0 = await replies();
  await box.fill("Look at the page please"); await page.keyboard.press("Enter");
  await newReply(n0, "I can see");
  check("forced on: screenshots go to that model", imagesIn(calls.at(-1).messages).length >= 1, `${calls.at(-1).model} tools:${calls.at(-1).tools.some((t) => t.function.name === "preview_screenshot")} reply:${await lastReply()} saved:${await page.evaluate(() => localStorage.getItem("wren.agent"))}`);
  await pane.locator(".agent__model").click(); await wait(200);
  await pane.locator("select[aria-label='Can see pictures']").selectOption("auto"); await wait(150); await toChat();
});
await step("a model that refuses pictures is remembered", async () => {
  await pickModel("picky-vl"); await toChat();
  const n1 = await replies();
  await box.fill("Look at the page now"); await page.keyboard.press("Enter");
  await newReply(n1, "I can see 0 picture");
  check("carried on without pictures", (await pane.locator(".agent__note", { hasText: "turned down the picture" }).count()) === 1);
  await pane.locator(".agent__model").click(); await wait(200);
  check("settings now say Auto (no)", (await pane.locator("select[aria-label='Can see pictures'] option:checked").innerText()) === "Auto (no)");
  check("and explain why", (await pane.locator(".agent__hint", { hasText: "turned a picture down" }).count()) === 1);
  await page.screenshot({ path: `${shots}/vision-settings.png` });
});
await step("phone: attach button fits", async () => {
  await page.setViewportSize({ width: 390, height: 844 }); await wait(500);
  if (!(await pane.isVisible())) { await page.evaluate(() => window.__nbAgent?.openAgent?.()); }
  const sw = await page.evaluate(() => document.documentElement.scrollWidth);
  check("no sideways scroll", sw <= 391, String(sw));
});
check("no page errors", errors.length === 0, errors.join(" | "));
console.log(`${results.filter(Boolean).length}/${results.length} passed`);
await browser.close(); srv.close(); api.close();
process.exit(results.every(Boolean) ? 0 : 1);
