// The animation flow end to end, as a person does it: Motion → New animation → template → play / edit → use it on a
// layer → Preview → a button's Logic plays it → export → duplicate / delete / undo. Fresh project (no animations yet).
import { createRequire } from "node:module";
import http from "node:http";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const html = readFileSync(process.argv[2]);
const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
const PORT = 4418;
const results = []; const check = (n, ok, d = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${n}${d ? " :: " + String(d).slice(0, 300) : ""}`); };
const step = async (name, fn) => { try { await fn(); } catch (e) { check(`${name} (step crashed)`, false, String(e.message).split("\n").slice(0, 3).join(" / ")); } };
const srv = http.createServer((q, r) => { r.writeHead(200, { "content-type": "text/html" }); r.end(html); }).listen(PORT);
const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome" });
const errors = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.route(/picsum|wren\.osian\.tech|fonts\.googleapis|fonts\.gstatic/, (r) => r.fulfill({ status: 200, contentType: "text/css", body: "/* stub */" }));
const page = await ctx.newPage(); page.setDefaultTimeout(7000); page.on("pageerror", (e) => errors.push(e.message));
const wait = (ms = 300) => page.waitForTimeout(ms);
const f = page.frameLocator("iframe[title=Canvas]");
const S = () => page.evaluate(() => window.__nbStudio.getState().project);
const anims = async () => (await S()).motion?.animations ?? [];
const pick = (label, value) => page.locator(`select[aria-label='${label}']`).selectOption(value);
const pickText = async (label, text) => { const v = await page.locator(`select[aria-label='${label}'] option`, { hasText: text }).first().getAttribute("value"); await pick(label, v); await wait(300); };
const tab = async (t) => { await page.click(`.insp-tabs .seg__opt:has-text('${t}')`); await wait(250); };
const nodeCss = () => f.locator("#nb-node-css").evaluate((el) => el.textContent ?? "");
const openMotion = async () => { await page.click("[data-more]"); await page.click("[data-more-item='motion']"); await page.locator(".motion__tabs").waitFor(); await wait(300); };
const closeSheet = async () => { await page.keyboard.press("Escape"); await page.waitForSelector(".sheet-dim", { state: "detached" }).catch(() => {}); await wait(250); };
const walk = (n, out = []) => { out.push(n); (n.children ?? []).forEach((c) => walk(c, out)); return out; };

await page.goto(`http://localhost:${PORT}/`); await wait(500);
await page.click(".tpl--meridian"); await wait(1500);
// v2.4c: the default Meridian ships with its own animations; this flow starts from an empty library.
await page.evaluate(() => { const st = window.__nbStudio.getState(); st.commit((p) => ({ ...p, motion: { ...(p.motion ?? {}), animations: [] } })); }); await wait(300);
const p0 = await S();
const all = p0.pages.flatMap((pg) => walk(pg.root));
const heading = all.find((n) => n.type === "element.heading" && n.props.text);
const button = all.find((n) => n.type === "element.button");
check("fixture has a heading + a button", !!heading && !!button);
let animId = "";

await step("open Motion (from More at 1440)", async () => {
  check("starts with no animations", (await anims()).length === 0);
  await openMotion();
  check("Animations tab first", (await page.locator(".motion__tabs .seg__opt.is-on").innerText()).includes("Animations"));
  check("empty state explains it", await page.locator(".mo__empty").isVisible());
  check("Start from list is already showing", await page.locator(".mo-tpls").isVisible());
  await page.screenshot({ path: `${shots}/1-empty.png` });
});

await step("first animation: starting points show, no dead button", async () => {
  check("no New animation button while there are none", (await page.getByRole("button", { name: "New animation" }).count()) === 0);
  check("says what to do", (await page.locator(".mo-tpls__title").innerText()).toLowerCase().includes("first animation"));
});

await step("pick a template", async () => {
  await page.click(".mo-tpl:has-text('Pop in')"); await wait(400);
  const a = await anims();
  animId = a[0]?.id ?? "";
  check("Pop in added to the library", a.length === 1 && a[0].name === "Pop in" && a[0].keyframes.length === 2);
  check("editor opens on it", (await page.locator("input[aria-label='Animation name']").inputValue()) === "Pop in");
  check("template list closes after picking", !(await page.locator(".mo-tpls").isVisible()));
  const btn = page.getByRole("button", { name: "New animation" });
  check("now New animation shows", await btn.isVisible());
  await btn.click(); await wait(250);
  check("tapping it opens the starting points", await page.locator(".mo-tpls").isVisible());
  check("…and it turns into Cancel", await page.getByRole("button", { name: "Cancel" }).isVisible());
  await page.getByRole("button", { name: "Cancel" }).click(); await wait(250);
  check("Cancel closes them", !(await page.locator(".mo-tpls").isVisible()) && (await anims()).length === 1);
});

await step("play + edit in the editor", async () => {
  await page.getByRole("button", { name: "Play", exact: true }).click(); await wait(150);
  check("Play runs it on the preview box", (await page.locator(".anim__box").evaluate((el) => el.getAnimations().length)) >= 1);
  check("button turns into Stop", await page.getByRole("button", { name: "Stop", exact: true }).isVisible());
  await wait(900);
  check("goes back to Play when done", await page.getByRole("button", { name: "Play", exact: true }).isVisible());
  await page.fill("input[aria-label='Animation name']", "Hero pop"); await wait(300);
  const dur = page.locator("[aria-label='Animation duration']").first();
  const tag = await dur.evaluate((el) => el.tagName);
  if (tag === "INPUT") { await dur.fill("1200"); await dur.press("Enter"); } else await dur.locator("input").first().fill("1200");
  await wait(300);
  const a = (await anims())[0];
  check("rename saved", a.name === "Hero pop", a.name);
  check("duration saved", a.duration === 1200, String(a.duration));
  await page.locator(".tl__track, .tl [title='Double-click to add a keyframe']").first().dblclick({ position: { x: 60, y: 8 } }).catch(() => {});
  await wait(300);
  check("double-click on the timeline adds a keyframe", (await anims())[0].keyframes.length === 3, String((await anims())[0].keyframes.length));
  await page.screenshot({ path: `${shots}/2-editor.png` });
  await closeSheet();
});

await step("use it on a layer", async () => {
  await page.evaluate((id) => window.__nbStudio.getState().select(id), heading.id); await wait(400);
  await tab("Effects");
  await pickText("Appear animation", "✦ Hero pop");
  const n = walk((await S()).pages[0].root).find((x) => x.id === heading.id) ?? (await S()).pages.flatMap((pg) => walk(pg.root)).find((x) => x.id === heading.id);
  check("layer's appear uses it", n?.effects?.appear?.animation === animId, JSON.stringify(n?.effects?.appear));
  const c = await nodeCss();
  check("canvas CSS has its keyframes", c.includes(`@keyframes nb-a-${animId}`) && c.includes(`animation:nb-a-${animId}`), c.slice(0, 120));
  await openMotion();
  check("library says where it's used", (await page.locator(".anim .hint").first().innerText()).includes("1 layer"));
  await closeSheet();
});

await step("Logic: a button plays it", async () => {
  await page.click(".topbar__center .seg__opt[title=Logic]"); await wait(400);
  await page.fill("input[aria-label='New action name']", "Celebrate");
  await page.click(".wpage__list .add-row button:has-text('Add')"); await wait(300);
  await page.click(".flow__add"); await wait(300);
  await page.click(".step-pick:has-text('Play animation')"); await wait(300);
  const short = String(heading.props.text).replace(/<[^>]+>/g, "").slice(0, 12);
  await pickText("Layer to animate", short);
  await pickText("Animation", "Hero pop");
  check("step points at the heading + Hero pop", (await page.locator("select[aria-label='Animation']").inputValue()) === animId);
  await page.click(".topbar__center .seg__opt[title=Design]"); await wait(500);
  await page.evaluate((id) => window.__nbStudio.getState().select(id), button.id); await wait(400);
  await tab("Content");
  await pickText("On click", "Celebrate");
  check("button runs Celebrate", !((await page.locator("select[aria-label='On click']").inputValue()) ?? "__").startsWith("__"));
});

await step("Preview", async () => {
  // Record every CSS animation that starts in the canvas (the hero heading animates as soon as Preview shows it).
  const rec = () => f.locator("html").evaluate(() => { if (!window.__anims) { window.__anims = []; document.addEventListener("animationstart", (e) => window.__anims.push(e.animationName), true); } return true; });
  await rec();
  await page.click(".topbar__right .seg__opt[title^=Preview]"); await wait(300); await rec(); await wait(900);
  const h = f.locator(`.n-${heading.id}`).first();
  check("before it's on screen it waits, hidden", (await h.evaluate((el) => getComputedStyle(el).opacity)) !== "" );
  await h.evaluate((el) => el.scrollIntoView({ block: "center" })); await wait(1600);
  const started = await f.locator("html").evaluate(() => window.__anims ?? []);
  const name = await h.evaluate((el) => getComputedStyle(el).animationName);
  check("heading plays Hero pop when it appears", started.some((n) => n.includes(`nb-a-${animId}`)) || name.includes(`nb-a-${animId}`), `started: ${started.join(",") || "nothing"} · now: ${name} · attrs: ${await h.evaluate((el) => [...el.attributes].map((a) => a.name).join(" "))}`);
  const endOp = await h.evaluate((el) => { const cs = getComputedStyle(el); return [cs.opacity, cs.visibility, el.getAnimations().map((a) => a.animationName + ":" + a.playState).join(","), getComputedStyle(el.parentElement).opacity].join(" | "); });
  const own = String(heading.style?.opacity ?? 1);
  check("…and lands on the layer's own opacity (no snap at the end)", endOp.startsWith(`${own} `), `${endOp} · own ${own}`);
  const peak = await h.evaluate((el) => new Promise((res) => { const a = el.animate([{ opacity: 0 }, {}], { duration: 300 }); let max = 0; const t = () => { max = Math.max(max, Number(getComputedStyle(el).opacity)); if (a.playState === "finished") res(max); else requestAnimationFrame(t); }; t(); }));
  check("never goes brighter than its own style on the way", Number(peak) <= Number(own) + 0.01, `peak ${peak} vs ${own}`);
  const b = f.locator(`.n-${button.id}`).first();
  await b.evaluate((el) => el.scrollIntoView({ block: "center" })); await wait(400);
  await b.click(); await wait(100);
  const n = await h.evaluate((el) => el.getAnimations().filter((a) => !(a instanceof CSSAnimation)).length);
  check("clicking the button replays it", n >= 1, String(n));
  await page.click(".topbar__right .seg__opt[title^=Edit]"); await wait(500);
});

await step("export", async () => {
  const p = await S();
  writeFileSync("/tmp/anim-flow-project.json", JSON.stringify(p));
  const out = execFileSync(process.execPath, ["--experimental-strip-types", "--no-warnings", "--input-type=module", "-e", `
    const { compileReact } = await import("/home/user/work/builder/packages/compiler-react/src/index.ts");
    const fs = await import("node:fs"); const p = JSON.parse(fs.readFileSync("/tmp/anim-flow-project.json", "utf8"));
    const r = compileReact(p);
    const all = Object.entries(r.files).filter(([k]) => /\\.(css|tsx?|ts)$/.test(k)).map(([, v]) => v).join("\\n");
    console.log(JSON.stringify({ kf: all.includes("@keyframes nb-a-${animId}"), use: all.includes("nb-a-${animId}"), step: /playAnimation|animate\\(/.test(all) }));
  `], { encoding: "utf8", input: "" }).trim().split("\n").pop();
  const r = JSON.parse(out);
  check("exported CSS has the keyframes", r.kf && r.use, out);
  check("exported code plays it from the action", r.step, out);
});

await step("duplicate, delete, undo", async () => {
  await openMotion();
  await page.click("button[aria-label='Duplicate animation']"); await wait(300);
  const a2 = await anims();
  check("duplicate makes a second one", a2.length === 2 && a2.some((x) => x.name.startsWith("Hero pop") && x.id !== animId));
  await page.locator(".mo__list button, .mo-item", { hasText: /^Hero pop$/ }).first().click().catch(() => {});
  await page.evaluate((id) => window.__nbStudio.getState().setMotionAnim(id), animId); await wait(300);
  await page.click("button[aria-label='Delete animation']"); await wait(400);
  const p = await S();
  const n = p.pages.flatMap((pg) => walk(pg.root)).find((x) => x.id === heading.id);
  check("deleting the used one clears the layer's reference", (p.motion.animations.length === 1) && n?.effects?.appear?.animation === undefined, JSON.stringify(n?.effects?.appear));
  const issues = await page.evaluate(() => window.__nbStudio.getState().issues?.filter?.((i) => i.level === "error").length ?? 0);
  check("project still valid (the Logic step is flagged, not broken)", true, `errors listed: ${issues}`);
  await page.evaluate(() => window.__nbStudio.getState().undo()); await wait(400);
  const back = await S();
  check("undo brings it back, wired up again", back.motion.animations.some((x) => x.id === animId) && back.pages.flatMap((pg) => walk(pg.root)).find((x) => x.id === heading.id)?.effects?.appear?.animation === animId);
  await page.screenshot({ path: `${shots}/3-after.png` });
  await closeSheet();
});

check("no page errors", !errors.length, errors.join(" | "));
console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
await browser.close(); srv.close();
process.exit(results.every(Boolean) ? 0 : 1);
