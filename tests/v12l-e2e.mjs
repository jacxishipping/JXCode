// v1.2k: tabs + accordions from MUI and Chakra as layers: one copy per state, each shown by its variable; tab / header clicks set it.
import { createRequire } from "node:module";
import http from "node:http";
import { readFileSync, mkdirSync } from "node:fs";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const esbuild = require("esbuild");
const html = readFileSync(process.argv[2]);
const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
const STUDIO = 4408;
const results = []; const check = (n, ok, d = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${n}${d ? " :: " + String(d).slice(0, 400) : ""}`); };
const step = async (name, fn) => { try { await fn(); } catch (e) { check(`${name} (step crashed)`, false, String(e.message).split("\n").slice(0, 4).join(" / ")); } };
const studioSrv = http.createServer((q, r) => { r.writeHead(200, { "content-type": "text/html" }); r.end(html); }).listen(STUDIO);
const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome" });
const errors = [];
const sctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await sctx.route(/picsum|wren\.osian\.tech\/starter|fonts\.googleapis|fonts\.gstatic|unsplash/, (r) => r.fulfill({ status: 200, contentType: "text/css", body: "/* stub */" }));
const studio = await sctx.newPage(); studio.setDefaultTimeout(6000); studio.on("pageerror", (e) => errors.push(`studio: ${e.message}`));
await studio.goto(`http://localhost:${STUDIO}/`); await studio.waitForTimeout(400);
await studio.evaluate(() => localStorage.removeItem("nb.prefs.v1"));
await studio.click(".tpl--meridian"); await studio.waitForTimeout(1400);


const deps = { react: "^19.0.0", "react-dom": "^19.0.0", "react-router-dom": "^7.0.0", "@mui/material": "^6.1.0", "@chakra-ui/react": "^2.10.0" };
const APP = {
  "w/package.json": JSON.stringify({ name: "w", dependencies: deps }),
  "w/index.html": `<!doctype html><html><head><title>W</title></head><body><div id="root"></div><script type="module" src="/src/main.tsx"></script></body></html>`,
  "w/src/main.tsx": `import { createRoot } from "react-dom/client";\nimport App from "./App";\ncreateRoot(document.getElementById("root")!).render(<App />);\n`,
  "w/src/App.tsx": `import { BrowserRouter, Routes, Route, Link } from "react-router-dom";\nimport Product from "./pages/Product";\nimport Help from "./pages/Help";\nexport default function App() {\n  return (\n    <BrowserRouter>\n      <nav className="nav"><Link to="/">Product</Link> <Link to="/help">Help</Link></nav>\n      <Routes><Route path="/" element={<Product />} /><Route path="/help" element={<Help />} /></Routes>\n    </BrowserRouter>\n  );\n}\n`,
  "w/src/pages/Product.tsx": `import { useState } from "react";
import { Container, Typography, Tabs, Tab, Accordion, AccordionSummary, AccordionDetails } from "@mui/material";
export default function Product() {
  const [tab, setTab] = useState(0);
  return (
    <Container className="product">
      <Typography variant="h4" component="h1">Lamp</Typography>
      <Tabs value={tab} onChange={(e, v) => setTab(v)} className="tabs"><Tab label="Overview" /><Tab label="Specs" /></Tabs>
      {tab === 0 && <Typography className="p0">A warm light for long evenings.</Typography>}
      {tab === 1 && <Typography className="p1">40 W, linen shade, oak base.</Typography>}
      <Accordion className="acc"><AccordionSummary className="sum">Shipping</AccordionSummary><AccordionDetails><Typography className="ship">Free over 50 dollars.</Typography></AccordionDetails></Accordion>
    </Container>
  );
}
`,
  "w/src/pages/Help.tsx": `import { Box, Heading, Tabs, TabList, Tab, TabPanels, TabPanel, Accordion, AccordionItem, AccordionButton, AccordionPanel, AccordionIcon } from "@chakra-ui/react";
export default function Help() {
  return (
    <Box p={6} className="help">
      <Heading size="md">Help</Heading>
      <Tabs className="ctabs" colorScheme="teal"><TabList><Tab>Orders</Tab><Tab>Returns</Tab></TabList><TabPanels><TabPanel className="c0">Track it from your account.</TabPanel><TabPanel className="c1">Thirty days, no questions.</TabPanel></TabPanels></Tabs>
      <Accordion allowToggle className="cacc">
        <AccordionItem><AccordionButton className="b0">Do you ship abroad?<AccordionIcon /></AccordionButton><AccordionPanel className="a0">Yes, to 40 countries.</AccordionPanel></AccordionItem>
        <AccordionItem><AccordionButton className="b1">Can I pay later?<AccordionIcon /></AccordionButton><AccordionPanel className="a1">Yes, in three parts.</AccordionPanel></AccordionItem>
      </Accordion>
    </Box>
  );
}
`,
};
const st = (fn, arg) => studio.evaluate(fn, arg);
let project;
await step("import", async () => {
  await st((files) => window.__wrenImport(files, ""), APP); await studio.waitForTimeout(1500);
  project = await st(() => window.__nbStudio.getState().project);
  const rep = project.importReport.items.map((i) => `${i.name ?? i.path} [${i.outcome}] ${i.note}`).join("\n");
  console.log(rep);
  check("MUI + Chakra tabs / accordion pages come in as layers", /^Product \[layers\]/m.test(rep) && /^Help \[layers\]/m.test(rep), rep.split("\n").filter((l) => /^(Product|Help) /.test(l)).join(" | "));
  const vars = project.logic.state.map((v) => `${v.key}:${v.type}=${JSON.stringify(v.initial)}`).join(" ");
  console.log("vars:", vars);
  check("variables: the app's tab, a new one per uncontrolled widget", /tab:number=0/.test(vars) && /open:boolean=false/.test(vars) && /tab2:number=0/.test(vars) && /open2:number=-1/.test(vars), vars);
  const states = JSON.stringify(project.pages).match(/"wren-state"/g)?.length ?? 0;
  check("one copy per state (2 MUI tabs + 2 accordion + 2 Chakra tabs + 3 accordion)", states === 9, states);
});
const frame = () => studio.frameLocator("iframe[title=Canvas]").first();
const vis = async (loc) => (await loc.count()) > 0 && await loc.first().isVisible();
await step("preview: MUI", async () => {
  await st(() => window.__nbStudio.getState().setSheet(null)); await studio.waitForTimeout(400);
  await studio.locator("button", { hasText: "Preview" }).first().click(); await studio.waitForTimeout(900);
  const f = frame();
  await f.locator(".p0").waitFor({ timeout: 8000 });
  check("Overview shows first, Specs hidden", await vis(f.locator(".p0")) && !(await vis(f.locator(".p1"))));
  await f.locator("[role=tab]:visible", { hasText: "Specs" }).click(); await studio.waitForTimeout(300);
  check("clicking Specs switches the content", await vis(f.locator(".p1")) && !(await vis(f.locator(".p0"))));
  const sel = await f.locator("[role=tab]:visible", { hasText: "Specs" }).getAttribute("aria-selected");
  check("…and Specs is the selected tab (its look + indicator follow)", sel === "true", sel);
  check("the accordion starts closed", !(await vis(f.locator(".ship"))));
  await f.locator(".sum:visible").click(); await studio.waitForTimeout(300);
  check("clicking Shipping opens it", await vis(f.locator(".ship")));
  await f.locator(".sum:visible").click(); await studio.waitForTimeout(300);
  check("…and clicking again closes it", !(await vis(f.locator(".ship"))));
  await studio.screenshot({ path: `${shots}/mui-tabs.png` });
});
await step("preview: Chakra", async () => {
  const f = frame();
  await f.locator("nav a", { hasText: "Help" }).click(); await studio.waitForTimeout(800);
  check("Chakra tabs: Orders panel first", await vis(f.locator(".c0")) && !(await vis(f.locator(".c1"))));
  await f.locator("[role=tab]:visible", { hasText: "Returns" }).click(); await studio.waitForTimeout(300);
  check("clicking Returns shows its panel", await vis(f.locator(".c1")) && !(await vis(f.locator(".c0"))));
  check("accordion: both closed", !(await vis(f.locator(".a0"))) && !(await vis(f.locator(".a1"))));
  await f.locator(".b0:visible").click(); await studio.waitForTimeout(300);
  check("first opens", await vis(f.locator(".a0")) && !(await vis(f.locator(".a1"))));
  await f.locator(".b1:visible").click(); await studio.waitForTimeout(300);
  check("opening the second closes the first (one at a time, like Chakra)", await vis(f.locator(".a1")) && !(await vis(f.locator(".a0"))));
  await f.locator(".b1:visible").click(); await studio.waitForTimeout(300);
  check("allowToggle: clicking the open one closes it", !(await vis(f.locator(".a1"))));
  await studio.screenshot({ path: `${shots}/chakra-tabs.png` });
  await studio.locator("button", { hasText: "Edit" }).first().click(); await studio.waitForTimeout(400);
});
await step("native + check", async () => {
  const out = await st(() => { const p = window.__nbStudio.getState().project; const f = (language) => Object.fromEntries(Object.entries((() => { const r = window.__wrenCodeFilesFor({ ...p, targets: { ...p.targets, language } }); return r.files ?? {}; })()).map(([k, v]) => [k, typeof v === "string" ? v : ""])); return { rn: f("react-native"), swift: f("swift"), kotlin: f("kotlin") }; });
  const all = (o) => Object.entries(o).filter(([k]) => /\.(tsx|swift|kt)$/.test(k)).map(([, v]) => v).join("\n");
  const rn = all(out.rn), sw = all(out.swift), kt = all(out.kotlin);
  console.log("sizes", Object.keys(out.rn).length, Object.keys(out.swift).length, Object.keys(out.kotlin).length, "linen:", [rn, sw, kt].map((x) => (x.match(/.{0,60}linen.{0,30}/) ?? ["-"])[0]).join(" | "), "track:", [rn, sw, kt].map((x) => (x.match(/.{0,40}Track it.{0,20}/) ?? ["-"])[0]).join(" | "), "files:", Object.keys(out.swift).filter((k) => /Help/i.test(k)).join(","), "thirty:", [rn, sw, kt].map((x) => (x.match(/.{0,40}Thirty.{0,20}/) ?? ["-"])[0]).join(" | "));
  check("native: both tab contents + the accordion text on every platform", [rn, sw, kt].every((x) => /linen shade/.test(x) && /Free over 50/.test(x) && /Thirty days/.test(x)));
  check("native: shown by the tab variable", /state\.tab|"tab"/.test(rn) && /state\.tab/.test(sw) && /state\.tab/.test(kt));
  const v = await st(() => window.__wrenVerify([1280]));
  for (const pg of v.pages) console.log(" ", pg.path, pg.error ?? "", pg.widths.map((w) => `t${w.text.toFixed(2)} l${w.layout.toFixed(2)} s${w.styles.toFixed(2)} ${w.styleDiffs.slice(0, 3).join(" ; ")}`).join(" "));
  check("check against the original: text matches", v.pages.every((p) => !p.error && p.widths[0].text >= 0.95), v.pages.map((p) => `${p.path} ${p.error ?? p.widths[0].text}`).join(", "));
  check("…and the look is close", v.pages.every((p) => p.widths[0].styles >= 0.8), v.pages.map((p) => `${p.path} ${p.widths[0].styles}`).join(", "));
});
check("no page errors", errors.length === 0, errors.join(" | "));
console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
await browser.close(); studioSrv.close(); process.exit(results.every(Boolean) ? 0 : 1);
