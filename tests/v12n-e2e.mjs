// v1.2n: MUI + Chakra radio groups and Chakra multi-open accordions as layers (one copy per state, shown by variables).
import { createRequire } from "node:module";
import http from "node:http";
import { readFileSync, mkdirSync } from "node:fs";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const esbuild = require("esbuild");
const html = readFileSync(process.argv[2]);
const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
const STUDIO = 4410;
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
  "w/src/App.tsx": `import { BrowserRouter, Routes, Route, Link } from "react-router-dom";\nimport Order from "./pages/Order";\nimport Faq from "./pages/Faq";\nexport default function App() {\n  return (\n    <BrowserRouter>\n      <nav className="nav"><Link to="/">Order</Link><Link to="/faq">FAQ</Link></nav>\n      <Routes><Route path="/" element={<Order />} /><Route path="/faq" element={<Faq />} /></Routes>\n    </BrowserRouter>\n  );\n}\n`,
  "w/src/pages/Order.tsx": `import { useState } from "react";
import { Container, Typography, RadioGroup, FormControlLabel, Radio, FormControl, FormLabel, Slider } from "@mui/material";
export default function Order() {
  const [size, setSize] = useState("m");
  const [qty, setQty] = useState(2);
  return (
    <Container className="order">
      <Typography variant="h4" component="h1">Mug</Typography>
      <FormControl><FormLabel>Size</FormLabel>
        <RadioGroup row value={size} onChange={(e) => setSize(e.target.value)} className="sizes">
          <FormControlLabel value="s" control={<Radio />} label="Small" />
          <FormControlLabel value="m" control={<Radio />} label="Medium" />
          <FormControlLabel value="l" control={<Radio />} label="Large" />
        </RadioGroup>
      </FormControl>
      {size === "l" && <Typography className="big">Large mugs ship in a bigger box.</Typography>}
      <Slider value={qty} min={1} max={10} onChange={(e, v) => setQty(v as number)} className="qty" />
      <Typography className="count">You picked {qty} mugs</Typography>
    </Container>
  );
}
`,
  "w/src/pages/Faq.tsx": `import { Box, Heading, Stack, RadioGroup, Radio, Accordion, AccordionItem, AccordionButton, AccordionPanel, AccordionIcon } from "@chakra-ui/react";
export default function Faq() {
  return (
    <Box p={6} className="faq">
      <Heading size="md">FAQ</Heading>
      <RadioGroup defaultValue="email" className="contact"><Stack direction="row"><Radio value="email">Email</Radio><Radio value="phone">Phone</Radio></Stack></RadioGroup>
      <Accordion allowMultiple defaultIndex={[0]} className="multi">
        <AccordionItem><AccordionButton className="b0">Ship abroad?<AccordionIcon /></AccordionButton><AccordionPanel className="a0">Yes, 40 countries.</AccordionPanel></AccordionItem>
        <AccordionItem><AccordionButton className="b1">Pay later?<AccordionIcon /></AccordionButton><AccordionPanel className="a1">Yes, in three parts.</AccordionPanel></AccordionItem>
        <AccordionItem><AccordionButton className="b2">Gift wrap?<AccordionIcon /></AccordionButton><AccordionPanel className="a2">Free on every order.</AccordionPanel></AccordionItem>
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
  check("radio + multi-accordion pages come in as layers", /^Order \[layers\]/m.test(rep) && /^Faq \[layers\]/m.test(rep), rep.split("\n").filter((l) => /^(Order|Faq) /.test(l)).join(" | "));
  const vars = project.logic.state.map((v) => `${v.key}:${v.type}=${JSON.stringify(v.initial)}`).join(" ");
  console.log("vars:", vars);
  check("variables: the app's size, the Chakra choice, one yes/no per panel", /size:string="m"/.test(vars) && /qty:number=2/.test(vars) && /choice:string="email"/.test(vars) && /open1:boolean=true/.test(vars) && /open2:boolean=false/.test(vars) && /open3:boolean=false/.test(vars), vars);
  const states = JSON.stringify(project.pages).match(/"wren-state"/g)?.length ?? 0;
  { const out = []; const walk = (n) => { if (!n || typeof n !== "object") return; if (Array.isArray(n)) return n.forEach(walk); if (n.props?.attrs?.class === "wren-state") out.push(JSON.stringify(n.visibleIf ?? n.props.showWhen ?? Object.keys(n)).slice(0, 300)); Object.values(n).forEach(walk); }; walk(project.pages); console.log("conds:", out.join(" | ")); }
  check("one copy per state (3 sizes + 2 contacts + 8 panel combos)", states === 13, states);
});
const frame = () => studio.frameLocator("iframe[title=Canvas]").first();
const vis = async (loc) => (await loc.count()) > 0 && await loc.first().isVisible();
const checked = (f, label) => f.locator("label:visible", { hasText: label }).locator("input[type=radio]").first().isChecked();
await step("preview: MUI radios", async () => {
  await st(() => window.__nbStudio.getState().setSheet(null)); await studio.waitForTimeout(400);
  await studio.locator("button", { hasText: "Preview" }).first().click(); await studio.waitForTimeout(900);
  const f = frame();
  await f.locator(".order").first().waitFor({ timeout: 8000 });
  check("Medium picked first", await checked(f, "Medium") && !(await checked(f, "Large")));
  check("no big-box note yet", !(await vis(f.locator(".big"))));
  await f.locator("label:visible", { hasText: "Large" }).click(); await studio.waitForTimeout(300);
  check("picking Large checks it", await checked(f, "Large") && !(await checked(f, "Medium")));
  check("…and the app reacts to the variable", await vis(f.locator(".big")));
  const p = await st(() => window.__nbStudio.getState().previewVars?.() ?? null);
  await f.locator("label:visible", { hasText: "Small" }).click(); await studio.waitForTimeout(300);
  check("picking Small hides the note again", await checked(f, "Small") && !(await vis(f.locator(".big"))));
  check("slider starts at the variable", (await f.locator(".qty input[type=range]:visible").inputValue()) === "2" && ((await f.locator(".count").first().textContent()) ?? "").includes("2 mugs"));
  await f.locator(".qty input[type=range]:visible").fill("7"); await studio.waitForTimeout(300);
  check("dragging the slider updates the variable", ((await f.locator(".count").first().textContent()) ?? "").includes("7 mugs"), await f.locator(".count").first().textContent());
  await studio.screenshot({ path: `${shots}/mui-radio.png` });
});
await step("preview: Chakra radios + multi accordion", async () => {
  const f = frame();
  await f.locator("nav a", { hasText: "FAQ" }).click(); await studio.waitForTimeout(800);
  check("Email picked first", await checked(f, "Email") && !(await checked(f, "Phone")));
  await f.locator("label:visible", { hasText: "Phone" }).click(); await studio.waitForTimeout(300);
  check("picking Phone checks it", await checked(f, "Phone") && !(await checked(f, "Email")));
  check("accordion: first panel open (defaultIndex)", await vis(f.locator(".a0")) && !(await vis(f.locator(".a1"))) && !(await vis(f.locator(".a2"))));
  await f.locator(".b1:visible").click(); await studio.waitForTimeout(300);
  check("opening the second keeps the first open", await vis(f.locator(".a0")) && await vis(f.locator(".a1")));
  await f.locator(".b2:visible").click(); await studio.waitForTimeout(300);
  check("all three open together", await vis(f.locator(".a0")) && await vis(f.locator(".a1")) && await vis(f.locator(".a2")));
  await f.locator(".b0:visible").click(); await studio.waitForTimeout(300);
  check("closing the first leaves the others", !(await vis(f.locator(".a0"))) && await vis(f.locator(".a1")) && await vis(f.locator(".a2")));
  await studio.screenshot({ path: `${shots}/chakra-multi.png` });
  await studio.locator("button", { hasText: "Edit" }).first().click(); await studio.waitForTimeout(400);
});
await step("check against the original", async () => {
  const v = await st(() => window.__wrenVerify([1280]));
  for (const pg of v.pages) console.log(" ", pg.path, pg.error ?? "", pg.widths.map((w) => `t${w.text.toFixed(2)} l${w.layout.toFixed(2)} s${w.styles.toFixed(2)} ${w.styleDiffs.slice(0, 3).join(" ; ")}`).join(" "));
  check("text matches", v.pages.every((p) => !p.error && p.widths[0].text >= 0.95), v.pages.map((p) => `${p.path} ${p.error ?? p.widths[0].text}`).join(", "));
  check("…and the look is close", v.pages.every((p) => p.widths[0].styles >= 0.8), v.pages.map((p) => `${p.path} ${p.widths[0].styles}`).join(", "));
});
check("no page errors", errors.length === 0, errors.join(" | "));
console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
await browser.close(); studioSrv.close(); process.exit(results.every(Boolean) ? 0 : 1);
