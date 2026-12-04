// v0.7a studio flow: form sections, Show-when rules, nested logic (formula, if/else, wait, API, modal), triggers, inbox + CSV, export.
import { createRequire } from "node:module";
import http from "node:http";
import { readFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const html = readFileSync(process.argv[2]);
const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
const server = http.createServer((q, r) => { r.writeHead(200, { "content-type": "text/html" }); r.end(html); }).listen(4189);
const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome" });
const results = []; const check = (n, ok, d = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${n}${d ? " :: " + d : ""}`); };
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
const page = await ctx.newPage(); const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await ctx.route(/picsum|wren\.osian\.tech\/starter/, (r) => r.fulfill({ contentType: "image/svg+xml", body: `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="100%" height="100%" fill="#C9A27E"/></svg>` }));
await ctx.route(/api\.example\.com/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ fact: "Octopuses have three hearts" }) }));
await page.goto("http://localhost:4189/"); await page.waitForTimeout(300);
await page.click(".tpl--blank"); await page.waitForTimeout(800);
const f = page.frameLocator("iframe[title=Canvas]");
const ws = async (name) => { await page.click(`.topbar__center .seg__opt[title=${name}]`); await page.waitForTimeout(350); };

// ---------- variables ----------
await ws("Data");
check("inbox group explains forms", await page.isVisible("text=Add a Form from the library"));
for (const v of ["greeting", "fact"]) {
  await page.fill("input[aria-label='New variable name']", v);
  await page.locator("select[aria-label='Variable type']").selectOption("string");
  await page.click(".add-row--wrap:has(input[aria-label='New variable name']) button:has-text('Add')"); await page.waitForTimeout(250);
}
await ws("Design");

// ---------- form section ----------
await page.click(".sidebar--left .seg__opt:has-text('Sections')"); await page.waitForTimeout(300);
await page.click(".cat-chip:has-text('Forms')"); await page.waitForTimeout(250);
check("5 form sections in the library", (await page.locator(".sec-card[data-preset^='form-']").count()) === 5);
await page.click(".sec-card[data-preset='form-signup-steps']"); await page.waitForTimeout(700);
check("multi-step form lands with step dots", await f.locator(".l-form .l-form__dots").isVisible());
check("editing shows step 1 only", await f.locator(".field:has-text('Full name')").isVisible() && !(await f.locator(".field:has-text('Team size')").isVisible()));
await f.locator(".l-form__actions button:has-text('Next')").click(); await page.waitForTimeout(250);
check("Next flips steps on the canvas", await f.locator(".field:has-text('Team size')").isVisible());
await f.locator(".field:has-text('Tell us more')").click(); await page.waitForTimeout(300);
check("Show when lists the preset rule", (await page.locator(".rule select[aria-label='Rule source']").first().inputValue()) === "field.use" && (await page.locator(".rule select[aria-label='Rule value']").first().inputValue()) === "Something else");
await f.locator(".field:has-text('Team size')").click(); await page.waitForTimeout(300);
await page.click("section.group:has(.group__title:text-is('Show when')) .rules__add"); await page.waitForTimeout(200);
await page.locator(".rule select[aria-label='Rule source']").first().selectOption("field.use"); await page.waitForTimeout(200);
check("choice fields offer their options as values", (await page.locator(".rule select[aria-label='Rule value'] option").count()) === 4 && (await page.locator(".rule select[aria-label='Rule test']").first().inputValue()) === "is");
await page.screenshot({ path: join(shots, "v07-01-show-when.png") });
await page.locator(".sidebar--right").screenshot({ path: join(shots, "v07-01b-inspector.png") }).catch(() => {});
await f.locator(".field:has-text('What are you building?')").click(); await page.waitForTimeout(250);
await page.click(".sidebar--left .seg__opt:has-text('Layers')").catch(() => {}); await page.waitForTimeout(250);
check("layers flag layers with rules", (await page.locator(".layer__flag--rule").count()) >= 1, String(await page.locator(".layer__flag--rule").count()));
await page.click(".sidebar--left .seg__opt:has-text('Add')").catch(() => {}); await page.waitForTimeout(200);

// ---------- modal ----------
for (let i = 0; i < 8; i++) { await page.keyboard.press("Escape"); await page.waitForTimeout(60); }
await page.click(".sidebar--left .seg__opt:has-text('Elements')"); await page.waitForTimeout(250);
await page.click(".lib-tile[data-type='layout.modal']"); await page.waitForTimeout(400);
check("modal edits inline on the canvas", await f.locator(".l-modal--inline:has-text('Hello there')").isVisible());

// ---------- logic ----------
await ws("Logic");
await page.fill("input[aria-label='New action name']", "Welcome");
await page.click(".wpage__list .add-row button:has-text('Add')"); await page.waitForTimeout(300);
const root = page.locator(".flow[data-path='r']");
const steps = root.locator(":scope > .step");
const addRoot = async (label) => { await root.locator(":scope > .flow__add").click(); await page.waitForTimeout(250); await page.click(`.modal .step-pick:has-text('${label}')`); await page.waitForTimeout(250); };
await addRoot("Set variable");
await steps.nth(0).locator("select[aria-label='Variable']").selectOption("greeting");
await steps.nth(0).locator(".seg__opt:has-text('Formula')").click(); await page.waitForTimeout(150);
await steps.nth(0).locator("input[aria-label='Formula']").fill("concat('Hi ', upper(event.name)"); await page.waitForTimeout(200);
check("formula errors show live", await steps.nth(0).locator(".step__err").isVisible());
await steps.nth(0).locator("input[aria-label='Formula']").fill("concat('Hi ', upper(event.name))"); await page.waitForTimeout(200);
check("fixed formula clears the error", !(await steps.nth(0).locator(".step__err").isVisible()));
await addRoot("If / else");
const ifStep = steps.nth(1);
await ifStep.locator(".rule select[aria-label='Rule source']").selectOption("event.news"); await page.waitForTimeout(200);
check("yes/no sources switch to on/off tests", (await ifStep.locator(".rule select[aria-label='Rule test']").inputValue()) === "isTrue");
for (const [branch, msg] of [["then", "{greeting}! Tips are on the way"], ["else", "{greeting}! No emails, promise"]]) {
  await ifStep.locator(`.flow[data-path='r.1.${branch}'] > .flow__add`).click(); await page.waitForTimeout(250);
  await page.click(".modal .step-pick:has-text('Show message')"); await page.waitForTimeout(250);
  await ifStep.locator(`.flow[data-path='r.1.${branch}'] input[aria-label='Message']`).fill(msg);
}
check("steps nest inside Then / Otherwise", (await ifStep.locator(".flow--nested .step").count()) === 2);
await addRoot("Wait");
await addRoot("API request");
const api = steps.nth(3);
await api.locator("input[aria-label='Request URL']").fill("https://api.example.com/fact?name={event.name}");
await api.locator(".rules__add:has-text('Save a value')").click(); await page.waitForTimeout(150);
await api.locator("input[aria-label='Reply path 1']").fill("fact");
await api.locator(".kv__row select[aria-label='Variable']").selectOption("fact");
await addRoot("Show message");
await steps.nth(4).locator("input[aria-label='Message']").fill("Fact: {fact}");
await addRoot("Open modal");
check("modal picker lists the modal", (await steps.nth(5).locator("select[aria-label='Modal'] option").count()) === 1);
await page.setViewportSize({ width: 1440, height: 2300 }); await page.waitForTimeout(300);
await page.screenshot({ path: join(shots, "v07-02-logic.png") });
await page.setViewportSize({ width: 1440, height: 900 }); await page.waitForTimeout(200);
// trigger action
await page.fill("input[aria-label='New action name']", "Hello");
await page.click(".wpage__list .add-row button:has-text('Add')"); await page.waitForTimeout(300);
await addRoot("Show message");
await steps.nth(0).locator("input[aria-label='Message']").fill("Page loaded!");
await page.click(".triggers button:has-text('Add trigger')"); await page.waitForTimeout(250);
await page.locator(".trigger select[aria-label='Trigger kind']").selectOption("timer"); await page.waitForTimeout(150);
check("timer trigger shows repeat", await page.isVisible(".trigger__rep:has-text('Repeat')"));
await page.locator(".trigger select[aria-label='Trigger kind']").selectOption("load"); await page.waitForTimeout(150);
check("page-load trigger saved", (await page.locator(".trigger select[aria-label='Trigger kind']").inputValue()) === "load");

// ---------- wire the form ----------
await ws("Design");
await f.locator(".field:has-text('What are you building?')").click(); await page.waitForTimeout(250);
await page.keyboard.press("Escape"); await page.waitForTimeout(150); await page.keyboard.press("Escape"); await page.waitForTimeout(250);
check("Escape climbs to the form", await page.isVisible("section.group:has(.group__title:text-is('Submissions'))"));
await page.locator("select[aria-label='When sent, run']").selectOption({ label: "Welcome" }); await page.waitForTimeout(200);

// ---------- preview ----------
await page.click(".topbar__right .seg__opt[title^=Preview]"); await page.waitForTimeout(800);
check("page-load trigger runs in preview", await f.locator(".toast:has-text('Page loaded!')").isVisible());
check("modal hidden until opened", !(await f.locator("[role=dialog]").isVisible()));
await f.locator("input[name=name]").fill("Ada"); await f.locator("input[name=email]").fill("ada@x.io");
await f.locator(".l-form__actions button:has-text('Next')").click(); await page.waitForTimeout(250);
check("rule-hidden fields stay out", (await f.locator("input[name=otherUse]").count()) === 0 && (await f.locator("input[name=team]").count()) === 0);
await f.locator(".field__choice:has-text('Website')").click(); await page.waitForTimeout(150);
check("slider rule: shows for Website", (await f.locator("input[name=team]").count()) === 1);
await f.locator(".field__choice:has-text('Something else')").click(); await page.waitForTimeout(150);
check("conditional field swaps in", (await f.locator("input[name=otherUse]").count()) === 1 && (await f.locator("input[name=team]").count()) === 0);
await f.locator(".l-form__actions button:has-text('Next')").click(); await page.waitForTimeout(200);
check("visible required field blocks Next", await f.locator(".field:has(input[name=otherUse]) .field__error").isVisible());
await f.locator("input[name=otherUse]").fill("A field guide");
await f.locator(".l-form__actions button:has-text('Next')").click(); await page.waitForTimeout(250);
await f.locator("input[name=terms]").check(); await page.waitForTimeout(900);
await f.locator(".l-form__actions button:has-text('Create account')").click(); await page.waitForTimeout(1700);
check("formula + if/else toast", await f.locator(".toast:has-text('Hi ADA! Tips are on the way')").isVisible());
check("API reply saved into a variable", await f.locator(".toast:has-text('Fact: Octopuses have three hearts')").isVisible());
check("Open modal step", await f.locator("[role=dialog]:has-text('Hello there')").isVisible());
await page.screenshot({ path: join(shots, "v07-03-preview.png") });
await f.locator(".l-modal__x").click(); await page.waitForTimeout(250);
check("modal closes", !(await f.locator("[role=dialog]").isVisible()));
check("form success message", await f.locator("text=Welcome aboard! Your account is ready.").isVisible());

// ---------- inbox ----------
await page.click(".topbar__right .seg__opt[title^=Edit]"); await page.waitForTimeout(300);
await ws("Data");
check("inbox lists the form with 1 entry", await page.isVisible(".nav-row:has-text('Signup'):has-text('1 entry')"));
await page.click(".nav-row:has-text('Signup')"); await page.waitForTimeout(300);
check("entry table shows the answers", await page.isVisible(".sheet-table td:has-text('ada@x.io')") && await page.isVisible(".sheet-table td:has-text('A field guide')"));
await page.screenshot({ path: join(shots, "v07-04-inbox.png") });
const [dl] = await Promise.all([page.waitForEvent("download"), page.click("button:has-text('Export CSV')")]);
const csv = readFileSync(await dl.path(), "utf8");
check("CSV export", dl.suggestedFilename() === "signup-submissions.csv" && /^submitted_at,name,email/.test(csv) && /,Ada,ada@x\.io,/.test(csv), csv.split("\n")[0]);
await page.click(".sheet-table td.x button"); await page.waitForTimeout(300);
check("deleting the entry empties the inbox", await page.isVisible("text=No entries yet"));

// ---------- export ----------
await page.waitForTimeout(500);
const saved = JSON.parse(await page.evaluate(() => localStorage.getItem("nb.projects.v1") || "[]"));
const find = (x) => { if (!x || typeof x !== "object") return null; if (Array.isArray(x.pages) && JSON.stringify(x).includes("layout.form")) return x; for (const v of Object.values(x)) { const r = find(v); if (r) return r; } return null; };
const proj = find(saved);
const { compileReact } = await import("../packages/compiler-react/src/index.ts");
const out = compileReact(proj);
const home = out.files["src/pages/HomePage.tsx"] ?? "";
check("export: multi-step form + rules + modal + trigger", /<Form name="Signup" multiStep/.test(home) && /<When rules=\{\[\{"source":"field\.use","op":"is","value":"Website"\}\]\}>/.test(home) && /<Modal open=/.test(home) && /useTriggers\(\[/.test(home));
check("export: async action with formula, branch, wait, API", /asType\(formula\("concat\('Hi ', upper\(event\.name\)\)"/.test(out.files["src/logic/actions.ts"] ?? "") && /await sleep\(1000\)/.test(out.files["src/logic/actions.ts"] ?? "") && /await request\("GET"/.test(out.files["src/logic/actions.ts"] ?? ""));
check("no errors in the project", !out.issues.some((i) => i.level === "error"), out.issues.filter((i) => i.level === "error").map((i) => i.message).join(" | "));
check("no runtime errors", errors.length === 0, errors.slice(0, 3).join(" | "));
console.log(`${results.filter(Boolean).length}/${results.length} checks passed`);
await browser.close(); server.close();
process.exit(results.every(Boolean) ? 0 : 1);
