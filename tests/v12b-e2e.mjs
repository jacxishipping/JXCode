// v1.2b React import, round two: a page's useState → variables, click handlers → actions (increment, functional
// updates, named handlers, toggle, alert), template strings → formula text, && / ?: → Show when, .map over constant
// data → a repeater over a list variable, children → a component slot, CSS modules → scoped classes. Then it runs.
import { createRequire } from "node:module";
import http from "node:http";
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { join, dirname, extname } from "node:path";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const esbuild = require("esbuild");
const ROOT = "/home/user/work/builder";
const html = readFileSync(process.argv[2]);
const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
const STUDIO = 4401;
const results = []; const check = (n, ok, d = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${n}${d ? " :: " + String(d).slice(0, 400) : ""}`); };
const step = async (name, fn) => { try { await fn(); } catch (e) { check(`${name} (step crashed)`, false, String(e.message).split("\n").slice(0, 4).join(" / ")); } };
const studioSrv = http.createServer((q, r) => { r.writeHead(200, { "content-type": "text/html" }); r.end(html); }).listen(STUDIO);
const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome" });
const errors = [];
const stub = (c) => c.route(/picsum|wren\.osian\.tech\/starter|fonts\.googleapis|fonts\.gstatic|unsplash/, (r) => r.fulfill({ status: 200, contentType: "text/css", body: "/* stub */" }));
const sctx = await browser.newContext({ viewport: { width: 1440, height: 900 } }); await stub(sctx);
const studio = await sctx.newPage(); studio.setDefaultTimeout(6000); studio.on("pageerror", (e) => errors.push(`studio: ${e.message}`));
await studio.goto(`http://localhost:${STUDIO}/`); await studio.waitForTimeout(400);
await studio.evaluate(() => localStorage.removeItem("nb.prefs.v1"));
await studio.click(".tpl--meridian"); await studio.waitForTimeout(1400);
const meridian = await studio.evaluate(() => window.__nbStudio.getState().project);


// One page with state, click handlers, a formula text, conditions, a list over constant data, a component that
// takes children, a CSS module and an alert.
const APP = {
  "team/package.json": JSON.stringify({ name: "team-page", dependencies: { react: "^19.0.0", "react-dom": "^19.0.0" } }),
  "team/src/main.tsx": `import { createRoot } from "react-dom/client";\nimport App from "./App";\ncreateRoot(document.getElementById("root")!).render(<App />);\n`,
  "team/src/Card.module.css": `.card { border: 2px solid rgb(10, 20, 30); padding: 16px; }\n.card-title { font-weight: 800; }\n`,
  "team/src/Card.tsx": `import styles from "./Card.module.css";\nimport type { ReactNode } from "react";\n\nexport default function Card({ title, children }: { title: string; children?: ReactNode }) {\n  return (\n    <section className={styles.card}>\n      <h2 className={styles.cardTitle}>{title}</h2>\n      <div className="card-body">{children}</div>\n    </section>\n  );\n}\n`,
  "team/src/App.tsx": `import { useState } from "react";\nimport Card from "./Card";\n\nconst TEAM = [\n  { name: "Ada", role: "Engineer" },\n  { name: "Lin", role: "Designer" },\n];\n\nexport default function App() {\n  const [count, setCount] = useState(0);\n  const [open, setOpen] = useState<boolean>(false);\n  const reset = () => setCount(0);\n  return (\n    <main>\n      <p className="clicks">{\`Clicked \${count} times\`}</p>\n      <button className="inc" onClick={() => setCount(count + 1)}>+1</button>\n      <button className="dec" onClick={() => setCount((c) => c - 1)}>-1</button>\n      <button className="reset" onClick={reset}>Reset</button>\n      {count > 2 && <p className="hot">On fire!</p>}\n      <button className="toggle" onClick={() => setOpen(!open)}>Toggle</button>\n      {open ? <p className="state">Open</p> : <p className="state">Closed</p>}\n      <button className="save" onClick={() => alert("Saved")}>Save</button>\n      <Card title="Team">\n        <ul>\n          {TEAM.map((m) => (\n            <li key={m.name}><b>{m.name}</b> {m.role}</li>\n          ))}\n        </ul>\n      </Card>\n    </main>\n  );\n}\n`,
};

const st = (fn, arg) => studio.evaluate(fn, arg);
const walk = (n, f) => { f(n); (n.children ?? []).forEach((c) => walk(c, f)); };
const find = (root, pred) => { let hit = null; walk(root, (n) => { if (!hit && pred(n)) hit = n; }); return hit; };
const cls = (c) => (n) => (n.props?.attrs?.class ?? "").split(" ").includes(c);

await step("import", async () => {
  await st((files) => window.__wrenImport(files, ""), APP); await studio.waitForTimeout(1500);
  const p = await st(() => window.__nbStudio.getState().project);
  const vars = Object.fromEntries(p.logic.state.map((v) => [v.key, v]));
  check("useState → variables with their starting values", vars.count?.type === "number" && vars.count.initial === 0 && vars.open?.type === "boolean" && vars.open.initial === false, JSON.stringify(p.logic.state));
  check("constant data → a list variable with its fields", vars.TEAM?.type === "list" && vars.TEAM.initial.length === 2 && vars.TEAM.fields?.map((f) => f.key).join(",") === "name,role", JSON.stringify(vars.TEAM));
  const root = p.pages[0].root;
  const act = (c) => p.logic.actions.find((a) => a.id === find(root, cls(c))?.props.onClick);
  check("setCount(count + 1) → increment", JSON.stringify(act("inc")?.steps) === '[{"kind":"increment","key":"count","by":1}]', JSON.stringify(act("inc")));
  check("setCount(c => c - 1) → increment by -1", JSON.stringify(act("dec")?.steps) === '[{"kind":"increment","key":"count","by":-1}]', JSON.stringify(act("dec")));
  check("a named handler → set to 0", JSON.stringify(act("reset")?.steps) === '[{"kind":"setState","key":"count","value":0}]' && /reset/.test(act("reset").name), JSON.stringify(act("reset")));
  check("setOpen(!open) → toggle; alert() → a message", act("toggle")?.steps[0].kind === "toggleState" && act("save")?.steps[0].kind === "showToast" && act("save").steps[0].message === "Saved");
  const clicks = find(root, cls("clicks"));
  check("a template string → a formula text", clicks?.bind?.text === "=concat('Clicked ', count, ' times')", JSON.stringify(clicks?.bind));
  const hot = find(root, cls("hot"));
  check("{count > 2 && …} → Show when", hot?.visibleIf?.[0]?.op === "formula" && hot.visibleIf[0].value === "count > 2", JSON.stringify(hot?.visibleIf));
  const states = []; walk(root, (n) => { if (cls("state")(n)) states.push(`${n.props.text}:${n.visibleIf?.[0]?.source}:${n.visibleIf?.[0]?.op}`); });
  check("{open ? A : B} → two layers with opposite rules", states.join(",") === "Open:state.open:isTrue,Closed:state.open:isFalse", states.join(","));
  const card = p.components.find((c) => c.name === "Card");
  const slot = card?.props.find((x) => x.type === "slot");
  check("a component that takes children → a Wren component with a slot", !!slot && slot.key === "children" && slot.targets[0].kind === "slot" && card.props.some((x) => x.key === "title"), JSON.stringify(card?.props));
  check("CSS module classes scoped on the layers", card?.root.props.attrs.class === "m_Card_card" && !!find(card.root, (n) => n.props?.attrs?.class === "m_Card_card-title"), JSON.stringify(card?.root.props.attrs));
  check("…and in the stylesheet", /\.m_Card_card \{ border: 2px solid rgb\(10, 20, 30\)/.test(p.site?.css ?? "") && /\.m_Card_card-title \{/.test(p.site?.css ?? ""), (p.site?.css ?? "").slice(0, 200));
  const inst = find(root, (n) => n.type === "component.instance" && n.props.component === card?.id);
  const fill = inst?.children?.[0];
  const rep = fill && find(fill, (n) => n.type === "layout.repeat");
  check("the copy's children fill its slot", fill?.type === "component.slot" && fill.props.slot === "children" && !!find(fill, (n) => n.props?.tag === "ul"));
  check("TEAM.map(…) → a repeater over the list, row values bound", rep?.bind?.source === "state.TEAM" && !!find(rep, (n) => n.bind?.text === "item.name") && !!find(rep, (n) => n.bind?.text === "item.role"), JSON.stringify(rep?.bind));
  const r = p.importReport;
  check("the report counts it: no code components needed", r.counts.code === 0 && r.counts.state === 2 && /3 variables, 5 actions/.test(r.items.find((i) => i.name === "App")?.note ?? ""), JSON.stringify(r.items.find((i) => i.name === "App")));
  await st(() => window.__nbStudio.getState().setSheet(null));
});

await step("it works in Preview", async () => {
  await st(() => window.__nbStudio.getState().setMode("preview")); await studio.waitForTimeout(1200);
  const f = studio.frameLocator("iframe[title=Canvas]").first();
  const txt = () => f.locator("body").innerText();
  check("starts at zero, closed, no fire", /Clicked 0 times/.test(await txt()) && /Closed/.test(await txt()) && !/On fire!/.test(await txt()), (await txt()).slice(0, 200));
  for (let i = 0; i < 4; i++) { await f.locator("button.inc").click(); await studio.waitForTimeout(120); }
  await f.locator("button.dec").click(); await studio.waitForTimeout(200);
  check("clicks count up + down; the condition shows", /Clicked 3 times/.test(await txt()) && /On fire!/.test(await txt()), (await txt()).slice(0, 200));
  await f.locator("button.toggle").click(); await studio.waitForTimeout(200);
  check("toggle flips which layer shows", /Open/.test(await txt()) && !/Closed/.test(await txt()));
  await f.locator("button.reset").click(); await studio.waitForTimeout(200);
  check("reset", /Clicked 0 times/.test(await txt()) && !/On fire!/.test(await txt()));
  check("the list rows inside the card's slot", /Ada\s+Engineer/.test(await txt()) && /Lin\s+Designer/.test(await txt()) && /Team/.test(await txt()));
  const border = await f.locator("section.m_Card_card").evaluate((e) => getComputedStyle(e).borderTopWidth + " " + getComputedStyle(e).borderTopColor);
  check("the CSS module's styles apply", border === "2px rgb(10, 20, 30)", border);
  await f.locator("button.save").click(); await studio.waitForTimeout(300);
  check("alert() shows a message", (await studio.locator("text=Saved").count()) + (await f.locator("text=Saved").count()) >= 1);
  await studio.screenshot({ path: `${shots}/import-logic.png` });
  await st(() => window.__nbStudio.getState().setMode("edit"));
});

await step("export", async () => {
  const out = await st(() => window.__wrenCodeFilesFor(window.__nbStudio.getState().project));
  check("exports without errors", !out.error && !!out.files["package.json"], out.error);
  const all = Object.entries(out.files).filter(([k]) => /src\/(pages|components)\//.test(k)).map(([, v]) => v).join("\n");
  check("the variables + actions are in the exported app", /count/.test(out.files["src/logic/state.ts"] ?? out.files["src/logic/actions.ts"] ?? all) && /TEAM/.test(Object.values(out.files).join("\n")));
});

check("no page errors", errors.length === 0, errors.slice(0, 3).join(" | "));
await browser.close(); studioSrv.close();
const failed = results.filter((x) => !x).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
