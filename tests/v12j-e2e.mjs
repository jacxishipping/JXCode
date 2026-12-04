// v1.2j: interactive library components → layers: MUI / Chakra fields bound two-way to variables, dialogs shown by a variable
// (backdrop + close buttons run the close action), Chakra useDisclosure → a yes/no variable + open / close actions. All of it goes native.
import { createRequire } from "node:module";
import http from "node:http";
import { readFileSync, mkdirSync } from "node:fs";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const esbuild = require("esbuild");
const html = readFileSync(process.argv[2]);
const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
const STUDIO = 4406;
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
  "forms/package.json": JSON.stringify({ name: "forms", dependencies: deps }),
  "forms/index.html": `<!doctype html><html><head><title>Forms</title></head><body><div id="root"></div><script type="module" src="/src/main.tsx"></script></body></html>`,
  "forms/src/main.tsx": `import { createRoot } from "react-dom/client";\nimport App from "./App";\ncreateRoot(document.getElementById("root")!).render(<App />);\n`,
  "forms/src/App.tsx": `import { BrowserRouter, Routes, Route, Link } from "react-router-dom";\nimport Signup from "./pages/Signup";\nimport Settings from "./pages/Settings";\nexport default function App() {\n  return (\n    <BrowserRouter>\n      <nav className="nav"><Link to="/">Signup</Link> <Link to="/settings">Settings</Link></nav>\n      <Routes><Route path="/" element={<Signup />} /><Route path="/settings" element={<Settings />} /></Routes>\n    </BrowserRouter>\n  );\n}\n`,
  "forms/src/pages/Signup.tsx": `import { useState } from "react";
import { Container, Typography, TextField, Switch, FormControlLabel, Checkbox, Button, Dialog, DialogTitle, DialogContent, DialogContentText, DialogActions, Select, MenuItem } from "@mui/material";
export default function Signup() {
  const [name, setName] = useState("");
  const [news, setNews] = useState(false);
  const [agree, setAgree] = useState(false);
  const [plan, setPlan] = useState("free");
  const [open, setOpen] = useState(false);
  const handleClose = () => setOpen(false);
  return (
    <Container maxWidth="sm" className="signup">
      <Typography variant="h4" component="h1" className="title">Sign up</Typography>
      <TextField label="Name" className="name" value={name} onChange={(e) => setName(e.target.value)} fullWidth />
      <Typography className="hello">Hello {name}</Typography>
      <FormControlLabel className="news" control={<Switch checked={news} onChange={(e, v) => setNews(v)} />} label="Newsletter" />
      <FormControlLabel className="agree" control={<Checkbox checked={agree} onChange={(e) => setAgree(e.target.checked)} />} label="I agree" />
      <Select className="plan" value={plan} onChange={(e) => setPlan(e.target.value)}><MenuItem value="free">Free</MenuItem><MenuItem value="team">Team</MenuItem></Select>
      <Typography className="summary">{news ? "Subscribed" : "No emails"}</Typography>
      <Button variant="contained" className="open" onClick={() => setOpen(true)}>Review</Button>
      <Dialog open={open} onClose={handleClose}>
        <DialogTitle>Almost there</DialogTitle>
        <DialogContent><DialogContentText className="dtext">Check your details.</DialogContentText></DialogContent>
        <DialogActions><Button className="cancel" onClick={handleClose}>Cancel</Button></DialogActions>
      </Dialog>
    </Container>
  );
}
`,
  "forms/src/pages/Settings.tsx": `import { useState } from "react";
import { Box, Heading, Input, Switch, Text, Button, Modal, ModalOverlay, ModalContent, ModalHeader, ModalBody, ModalFooter, ModalCloseButton, useDisclosure, FormControl, FormLabel } from "@chakra-ui/react";
export default function Settings() {
  const { isOpen, onOpen, onClose } = useDisclosure();
  const [email, setEmail] = useState("");
  const [dark, setDark] = useState(false);
  return (
    <Box p={6} className="settings">
      <Heading size="md">Settings</Heading>
      <FormControl><FormLabel>Email</FormLabel><Input className="email" placeholder="you@site.com" value={email} onChange={(e) => setEmail(e.target.value)} /></FormControl>
      <Text className="echo">{email}</Text>
      <Switch className="dark" isChecked={dark} onChange={(e) => setDark(e.target.checked)}>Dark mode</Switch>
      <Text className="mode">{dark ? "Dark" : "Light"}</Text>
      <Button colorScheme="red" className="del" onClick={onOpen}>Delete account</Button>
      <Modal isOpen={isOpen} onClose={onClose}>
        <ModalOverlay />
        <ModalContent>
          <ModalHeader>Are you sure?</ModalHeader>
          <ModalCloseButton className="x" />
          <ModalBody className="mbody">This can't be undone.</ModalBody>
          <ModalFooter><Button className="keep" onClick={onClose}>Keep it</Button></ModalFooter>
        </ModalContent>
      </Modal>
    </Box>
  );
}
`,
};
const st = (fn, arg) => studio.evaluate(fn, arg);
const find = (n, pred) => { if (pred(n)) return n; for (const c of n.children ?? []) { const x = find(c, pred); if (x) return x; } return null; };
const hasCls = (c) => (n) => String(n.props?.attrs?.class ?? "").split(/\s+/).includes(c);
const tagIs = (t) => (n) => n.props?.tag === t;
let project;
await step("import", async () => {
  await st((files) => window.__wrenImport(files, ""), APP); await studio.waitForTimeout(1500);
  project = await st(() => window.__nbStudio.getState().project);
  const rep = project.importReport.items.map((i) => `${i.name ?? i.path} [${i.outcome}] ${i.note}`).join("\n");
  console.log(rep);
  check("MUI form + Chakra settings pages come in as layers", /^Signup \[layers\]/m.test(rep) && /^Settings \[layers\]/m.test(rep), rep.split("\n").filter((l) => /^(Signup|Settings) /.test(l)).join(" | "));
  const su = project.pages.find((p) => p.route === "/"), se = project.pages.find((p) => p.route === "/settings");
  const nameIn = find(find(su.root, hasCls("name")) ?? { children: [] }, tagIs("input"));
  check("MUI TextField → its <input> layer bound two-way to name", nameIn?.bind?.value === "state.name", JSON.stringify(nameIn ?? {}).slice(0, 300));
  const sw = find(find(su.root, hasCls("news")) ?? { children: [] }, tagIs("input")), cb = find(find(su.root, hasCls("agree")) ?? { children: [] }, tagIs("input"));
  check("MUI Switch ((e, v) => setNews(v)) + Checkbox (e.target.checked) → checked bindings", sw?.bind?.checked === "state.news" && cb?.bind?.checked === "state.agree", JSON.stringify({ sw: sw?.bind, cb: cb?.bind }));
  const sel = find(find(su.root, hasCls("plan")) ?? { children: [] }, tagIs("select"));
  check("MUI Select → a <select> layer bound to plan, with its options", sel?.bind?.value === "state.plan" && JSON.stringify(sel).includes("Team"), JSON.stringify(sel ?? {}).slice(0, 200));
  const ov = find(su.root, hasCls("wren-overlay"));
  check("MUI Dialog → an overlay layer shown when open is on", JSON.stringify(ov?.visibleIf) === JSON.stringify([{ source: "state.open", op: "isTrue" }]) && JSON.stringify(ov).includes("Almost there"), JSON.stringify(ov?.visibleIf));
  const bd = find(ov ?? { children: [] }, hasCls("MuiBackdrop-root"));
  const bdAct = project.logic.actions.find((a) => a.id === bd?.props.onClick);
  check("…its backdrop runs the close action (open → false)", bdAct?.steps[0]?.kind === "setState" && bdAct.steps[0].key === "open" && bdAct.steps[0].value === false, JSON.stringify(bdAct));
  const em = find(find(se.root, hasCls("email")) ?? { children: [] }, (n) => n.props?.tag === "input");
  const dk = find(find(se.root, hasCls("dark")) ?? { children: [] }, tagIs("input"));
  check("Chakra Input + Switch → bound layers", em?.bind?.value === "state.email" && dk?.bind?.checked === "state.dark", JSON.stringify({ em: em?.bind, dk: dk?.bind }));
  const v = project.logic.state.find((x) => x.key === "isOpen");
  const del = find(se.root, hasCls("del")), delAct = project.logic.actions.find((a) => a.id === del?.props.onClick);
  check("useDisclosure → a yes/no variable; onOpen → set it on", v?.type === "boolean" && v.initial === false && delAct?.steps[0]?.kind === "setState" && delAct.steps[0].key === "isOpen" && delAct.steps[0].value === true, JSON.stringify({ v, delAct }));
  const mov = find(se.root, hasCls("wren-overlay"));
  check("Chakra Modal → overlay shown by isOpen; its close button closes it", JSON.stringify(mov?.visibleIf).includes("state.isOpen") && !!project.logic.actions.find((a) => a.id === find(mov ?? { children: [] }, (n) => /chakra-modal__close-btn/.test(String(n.props?.attrs?.class ?? "")))?.props.onClick), JSON.stringify(mov?.visibleIf));
});
const frame = () => studio.frameLocator("iframe[title=Canvas]").first();
await step("preview: MUI form", async () => {
  await st(() => window.__nbStudio.getState().setSheet(null)); await studio.waitForTimeout(500);
  await studio.locator("button", { hasText: "Preview" }).first().click(); await studio.waitForTimeout(900);
  const f = frame();
  await f.locator(".name input").waitFor({ timeout: 8000 });
  await f.locator(".name input").fill("Ada"); await studio.waitForTimeout(300);
  check("typing in the TextField updates Hello {name}", /Hello Ada/.test(await f.locator(".hello").innerText()), await f.locator(".hello").innerText());
  await f.locator(".news input").click(); await studio.waitForTimeout(300);
  check("the Switch flips news", /Subscribed/.test(await f.locator(".summary").innerText()), await f.locator(".summary").innerText());
  const trk = await f.locator(".news .MuiSwitch-track").evaluate((el) => getComputedStyle(el).backgroundColor);
  check("…and looks on (track turns MUI blue)", trk === "rgb(25, 118, 210)", trk);
  await f.locator(".plan select").selectOption("team"); await studio.waitForTimeout(200);
  check("the Select writes plan", (await st(() => window.__nbStudio.getState().project.logic.state.find((v) => v.key === "plan")?.initial)) !== undefined && (await f.locator(".plan select").inputValue()) === "team");
  check("the dialog starts hidden", await f.locator(".dtext").count() === 0 || !(await f.locator(".dtext").isVisible()));
  await f.locator(".open").click(); await studio.waitForTimeout(400);
  check("Review opens the dialog", await f.locator(".dtext").isVisible());
  await studio.screenshot({ path: `${shots}/mui-dialog.png` });
  await f.locator(".cancel").click(); await studio.waitForTimeout(400);
  check("Cancel closes it", await f.locator(".dtext").count() === 0 || !(await f.locator(".dtext").isVisible()));
  await f.locator(".open").click(); await studio.waitForTimeout(400);
  await f.locator(".dtext").click(); await studio.waitForTimeout(300);
  check("clicks inside the dialog keep it open", await f.locator(".dtext").isVisible());
  await f.locator(".MuiBackdrop-root").click({ position: { x: 6, y: 6 } }); await studio.waitForTimeout(400);
  check("clicking the backdrop closes it", await f.locator(".dtext").count() === 0 || !(await f.locator(".dtext").isVisible()));
});
await step("preview: Chakra settings", async () => {
  const f = frame();
  await f.locator("nav a", { hasText: "Settings" }).click(); await studio.waitForTimeout(800);
  await f.locator("input.email").fill("ada@x.io"); await studio.waitForTimeout(300);
  check("Chakra Input echoes into the text", /ada@x\.io/.test(await f.locator(".echo").innerText()));
  await f.locator(".dark").click(); await studio.waitForTimeout(300);
  check("Chakra Switch flips dark", /Dark/.test(await f.locator(".mode").innerText()), await f.locator(".mode").innerText());
  const ct = await f.locator(".dark .chakra-switch__track").evaluate((el) => getComputedStyle(el).backgroundColor);
  check("…and looks on (track turns blue.500)", ct === "rgb(49, 130, 206)", ct);
  await f.locator(".del").click(); await studio.waitForTimeout(400);
  check("onOpen shows the modal", await f.locator(".mbody").isVisible());
  await studio.screenshot({ path: `${shots}/chakra-modal.png` });
  await f.locator(".x").click(); await studio.waitForTimeout(400);
  check("the close button hides it", await f.locator(".mbody").count() === 0 || !(await f.locator(".mbody").isVisible()));
  await f.locator(".del").click(); await studio.waitForTimeout(400);
  await f.locator(".keep").click(); await studio.waitForTimeout(400);
  check("Keep it (onClose) hides it", await f.locator(".mbody").count() === 0 || !(await f.locator(".mbody").isVisible()));
  await f.locator(".del").click(); await studio.waitForTimeout(400);
  await f.locator(".chakra-modal__overlay").click({ position: { x: 6, y: 6 }, force: true }); await studio.waitForTimeout(400);
  check("clicking the overlay hides it", await f.locator(".mbody").count() === 0 || !(await f.locator(".mbody").isVisible()));
  await studio.locator("button", { hasText: "Edit" }).first().click(); await studio.waitForTimeout(400);
});
await step("native + check", async () => {
  const out = await st(() => { const p = window.__nbStudio.getState().project; const f = (language) => Object.fromEntries(Object.entries((() => { const r = window.__wrenCodeFilesFor({ ...p, targets: { ...p.targets, language } }); return r.files ?? {}; })()).map(([k, v]) => [k, typeof v === "string" ? v : ""])); return { rn: f("react-native"), swift: f("swift"), kotlin: f("kotlin") }; });
  const rn = Object.entries(out.rn).filter(([k]) => /^app\//.test(k)).map(([, v]) => v).join("\n");
  const sw = Object.entries(out.swift).filter(([k]) => /\.swift$/.test(k)).map(([, v]) => v).join("\n");
  const kt = Object.entries(out.kotlin).filter(([k]) => /\.kt$/.test(k)).map(([, v]) => v).join("\n");
  check("React Native: bound Input + Check fields for name / news / email", /<Input[^>]*"name"/.test(rn) && /<Check[^>]*"news"/.test(rn) && /<Input[^>]*"email"/.test(rn), (rn.match(/<(Input|Check)[^>]{0,120}/g) ?? []).slice(0, 4).join(" | "));
  check("SwiftUI: TextField + Toggle bound to the variables", /TextField\([^\n]*bound\("name"/.test(sw) && /Toggle\([^\n]*boundFlag\("news"/.test(sw), (sw.match(/(TextField|Toggle)\([^\n]{0,100}/g) ?? []).slice(0, 4).join(" | "));
  check("Compose: WBoundInput + WBoundCheck", /WBoundInput\((key = )?"name"/.test(kt) && /WBoundCheck\((key = )?"news"/.test(kt), (kt.match(/WBound(Input|Check)\([^\n]{0,80}/g) ?? []).slice(0, 4).join(" | "));
  check("native: the dialog's text + its show-when reach every platform", /Almost there/.test(rn) && /Almost there/.test(sw) && /Almost there/.test(kt) && /\bopen\b/.test(rn));
  const v = await st(() => window.__wrenVerify([1280]));
  for (const pg of v.pages) console.log(" ", pg.path, pg.error ?? "", pg.widths.map((w) => `t${w.text.toFixed(2)} a${w.a11y.toFixed(2)} l${w.layout.toFixed(2)} s${w.styles.toFixed(2)} b${(w.behaviour ?? w.steps?.length ?? "")} ${w.styleDiffs.slice(0, 3).join(" ; ")}`).join(" "));
  check("check against the original: text matches on both pages", v.pages.every((p) => !p.error && p.widths[0].text >= 0.95), v.pages.map((p) => `${p.path} ${p.error ?? p.widths[0].text}`).join(", "));
  check("…and the look is close (styles ≥ 0.8)", v.pages.every((p) => p.widths[0].styles >= 0.8), v.pages.map((p) => `${p.path} ${p.widths[0].styles}`).join(", "));
});
check("no page errors", errors.length === 0, errors.join(" | "));
console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
await browser.close(); studioSrv.close(); process.exit(results.every(Boolean) ? 0 : 1);
