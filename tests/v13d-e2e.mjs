// v1.3d branches: branch off main from the Branches sheet, change things on the branch while main stays as it was,
// change main separately, merge back (clean changes come over, a both-sides change asks), undo, update from main,
// Home hides branches, delete a branch.
import { createRequire } from "node:module";
import http from "node:http";
import { readFileSync, mkdirSync } from "node:fs";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const html = readFileSync(process.argv[2]);
const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
const STUDIO = 4415;
const results = []; const check = (n, ok, d = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${n}${d ? " :: " + String(d).slice(0, 400) : ""}`); };
const step = async (name, fn) => { try { await fn(); } catch (e) { check(`${name} (step crashed)`, false, String(e.message).split("\n").slice(0, 4).join(" / ")); } };
const srv = http.createServer((q, r) => { r.writeHead(200, { "content-type": "text/html" }); r.end(html); }).listen(STUDIO);
const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome" });
const errors = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.route(/picsum|wren\.osian\.tech|fonts\.googleapis|fonts\.gstatic|unsplash/, (r) => r.fulfill({ status: 200, contentType: "text/css", body: "/* stub */" }));
const pg = await ctx.newPage(); pg.setDefaultTimeout(8000); pg.on("pageerror", (e) => errors.push(e.message));
await pg.goto(`http://localhost:${STUDIO}/`); await pg.waitForTimeout(400);
await pg.click(".tpl--meridian"); await pg.waitForTimeout(1400);

// Three text layers to play with (A: branch only, B: both sides, C: main only).
const S = () => pg.evaluate(() => { const p = window.__nbStudio.getState().project; return { id: p.id, name: p.name, branch: p.branch ?? null, branches: p.branches ?? [] }; });
const texts = () => pg.evaluate(() => { const out = []; const walk = (n) => { if (typeof n.props?.text === "string" && n.props.text.trim()) out.push(n.id); (n.children ?? []).forEach(walk); }; window.__nbStudio.getState().project.pages.forEach((p) => walk(p.root)); return out; });
const setText = (id, text) => pg.evaluate(([id, text]) => window.__nbStudio.getState().commit((p) => { const fix = (n) => ({ ...n, props: n.id === id ? { ...n.props, text } : n.props, children: n.children?.map(fix) }); return { ...p, pages: p.pages.map((pp) => ({ ...pp, root: fix(pp.root) })) }; }), [id, text]);
const textOf = (id) => pg.evaluate((id) => { let t = null; const walk = (n) => { if (n.id === id) t = n.props.text; (n.children ?? []).forEach(walk); }; window.__nbStudio.getState().project.pages.forEach((p) => walk(p.root)); return t; }, id);
const pageCount = () => pg.evaluate(() => window.__nbStudio.getState().project.pages.length);
const sheet = () => pg.locator("[data-branches]");
const openSheet = async () => { await pg.click("[data-branch-pill]"); await sheet().waitFor(); };

let main = null, A = "", B = "", C = "", orig = {};
await step("setup", async () => {
  main = await S();
  const t = await texts(); [A, B, C] = [t[0], t[1], t[2]];
  orig = { A: await textOf(A), B: await textOf(B), C: await textOf(C) };
  check("the top bar shows a main pill", (await pg.locator("[data-branch-pill]").innerText()).includes("main"));
});

let branchId = "";
await step("create a branch", async () => {
  await openSheet();
  await pg.fill("input[aria-label='New branch name']", "redesign");
  await pg.press("input[aria-label='New branch name']", "Enter");
  await pg.waitForTimeout(500);
  const s = await S(); branchId = s.id;
  check("now on the branch (a separate project)", s.id !== main.id && s.branch?.of === main.id && s.branch?.name === "redesign", JSON.stringify(s.branch && { of: s.branch.of, name: s.branch.name }));
  check("pill + title say redesign", (await pg.locator("[data-branch-pill]").innerText()).includes("redesign") && (await pg.locator(".topbar__title strong").innerText()) === "redesign");
  const ref = await pg.evaluate((id) => JSON.parse(localStorage.getItem("nb.projects.v1")).find((x) => x.id === id)?.project?.branches ?? [], main.id);
  check("main keeps a ref to the branch", ref.length === 1 && ref[0].id === branchId && ref[0].name === "redesign");
});

await step("edit the branch, main untouched", async () => {
  await setText(A, "Branch headline"); await setText(B, "Branch B");
  await pg.evaluate(() => window.__nbStudio.getState().commit((p) => ({ ...p, pages: [...p.pages, { id: "pg_branch_extra", name: "Pricing", route: "/pricing", root: { id: "n_pricing_root", type: "layout.stack", props: {}, children: [{ id: "n_pricing_h", type: "element.text", props: { text: "Pricing" } }] } }] })));
  await pg.waitForTimeout(400);
  await openSheet();
  await pg.click("[data-branch='main']"); await pg.waitForTimeout(600);
  const s = await S();
  check("switched back to main", s.id === main.id && !s.branch);
  check("main still has its own text", (await textOf(A)) === orig.A && (await textOf(B)) === orig.B, `${await textOf(A)} | ${await textOf(B)}`);
  check("main has no extra page", !(await pg.evaluate(() => window.__nbStudio.getState().project.pages.some((p) => p.id === "pg_branch_extra"))));
});

await step("edit main separately", async () => {
  await pg.keyboard.press("Escape").catch(() => {});
  await pg.evaluate(() => window.__nbStudio.getState().setSheet(null));
  await setText(C, "Main C"); await setText(B, "Main B");
  await pg.waitForTimeout(400);
});

await step("merge into main with a conflict pick", async () => {
  await openSheet();
  await pg.click("[data-branch='redesign'] .branch-row__open"); await pg.waitForTimeout(600);
  check("on the branch again with its edits", (await S()).id === branchId && (await textOf(A)) === "Branch headline");
  await openSheet();
  await pg.getByRole("button", { name: "Merge into main" }).click();
  await pg.locator("[data-merge]").waitFor();
  const conflicts = await pg.locator("[data-merge] .merge__conflict").count();
  const items = await pg.locator("[data-merge] .merge__list li").allInnerTexts();
  check("preview lists the clean changes", items.length >= 1, items.join(" / "));
  check("one both-sides change asks", conflicts === 1, String(conflicts));
  await pg.screenshot({ path: `${shots}/merge.png` });
  await pg.locator("[data-merge] .merge__conflict .merge__side", { hasText: "Main" }).click();
  await pg.locator("[data-merge]").getByRole("button", { name: "Merge", exact: true }).click();
  await pg.waitForTimeout(800);
  const s = await S();
  check("merge lands on main", s.id === main.id && !s.branch);
  check("branch-only change came over", (await textOf(A)) === "Branch headline", await textOf(A));
  check("main-only change kept", (await textOf(C)) === "Main C", await textOf(C));
  check("conflict resolved to main's pick", (await textOf(B)) === "Main B", await textOf(B));
  check("branch's new page came over", await pg.evaluate(() => window.__nbStudio.getState().project.pages.some((p) => p.id === "pg_branch_extra")));
  check("ref marked merged", !!s.branches.find((r) => r.id === branchId)?.merged);
  check("pill count drops once merged", !(await pg.locator("[data-branch-pill] em").count()));
});

await step("undo takes the whole merge back", async () => {
  await pg.evaluate(() => window.__nbStudio.getState().undo());
  await pg.waitForTimeout(300);
  check("undo reverts merged text + page", (await textOf(A)) === orig.A && !(await pg.evaluate(() => window.__nbStudio.getState().project.pages.some((p) => p.id === "pg_branch_extra"))) && (await textOf(C)) === "Main C");
  await pg.evaluate(() => window.__nbStudio.getState().redo());
  await pg.waitForTimeout(300);
  check("redo brings it back", (await textOf(A)) === "Branch headline");
});

await step("update from main", async () => {
  await setText(C, "Main C2"); await pg.waitForTimeout(400);
  await openSheet();
  await pg.click("[data-branch='redesign'] .branch-row__open"); await pg.waitForTimeout(600);
  check("branch base reset after merge (B is still the branch's own)", (await textOf(B)) === "Branch B");
  await openSheet();
  await pg.getByRole("button", { name: "Update from main" }).click();
  await pg.locator("[data-merge]").waitFor();
  const n = await pg.locator("[data-merge] .merge__conflict").count();
  check("no conflicts pulling main's newer change", n === 0, String(n));
  await pg.locator("[data-merge]").getByRole("button", { name: "Update", exact: true }).click();
  await pg.waitForTimeout(500);
  check("branch got main's new text", (await textOf(C)) === "Main C2", await textOf(C));
  check("still on the branch", (await S()).id === branchId);
});

await step("Home hides branches", async () => {
  await pg.evaluate(() => window.__nbStudio.getState().goHome()); await pg.waitForTimeout(700);
  const stored = await pg.evaluate(() => JSON.parse(localStorage.getItem("nb.projects.v1")).length);
  const cards = await pg.locator(".projects .proj").count();
  check("branch isn't its own Home card", stored === 2 && cards === 1, `${stored} stored / ${cards} cards`);
});

await step("delete a branch", async () => {
  await pg.locator(".proj__open").first().click(); await pg.waitForTimeout(800);
  check("opens main", (await S()).id === main.id);
  await openSheet();
  await pg.click("button[title='Delete branch redesign']"); await pg.waitForTimeout(400);
  check("ref gone", !(await S()).branches.length);
  check("branch project removed", await pg.evaluate((id) => !JSON.parse(localStorage.getItem("nb.projects.v1")).some((x) => x.id === id), branchId));
});

check("no page errors", !errors.length, errors.join(" | "));
console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
await browser.close(); srv.close();
process.exit(results.every(Boolean) ? 0 : 1);
