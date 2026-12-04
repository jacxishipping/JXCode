// v1.2i: library components → layers (MUI, Chakra, Recharts drawn by the stand-ins at import, their CSS into the site stylesheet), so imported pages stay editable and go native. Was: v1.2h round two. shadcn/ui + Radix, MUI, Chakra, React Hook Form + zod, Redux Toolkit, Recharts
// run on the canvas through stand-ins; Zustand stores → variables + actions shared by pages; useQuery / useSWR →
// page-load requests (named fetchers in other files, select, loading / error flags, refetch); library providers pass
// through the app frame; CssBaseline → site stylesheet; live text runs update on the HTML site.
import { createRequire } from "node:module";
import http from "node:http";
import { readFileSync, mkdirSync } from "node:fs";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const esbuild = require("esbuild");
const html = readFileSync(process.argv[2]);
const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
const STUDIO = 4405;
const results = []; const check = (n, ok, d = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${n}${d ? " :: " + String(d).slice(0, 400) : ""}`); };
const step = async (name, fn) => { try { await fn(); } catch (e) { check(`${name} (step crashed)`, false, String(e.message).split("\n").slice(0, 4).join(" / ")); } };
const studioSrv = http.createServer((q, r) => { r.writeHead(200, { "content-type": "text/html" }); r.end(html); }).listen(STUDIO);
const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome" });
const errors = [];
const sctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await sctx.route(/picsum|wren\.osian\.tech\/starter|fonts\.googleapis|fonts\.gstatic|unsplash/, (r) => r.fulfill({ status: 200, contentType: "text/css", body: "/* stub */" }));
let postCalls = 0;
const json = (body) => ({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(body) });
await sctx.route(/api\.example\.test\/posts/, (r) => { postCalls++; r.fulfill(json({ posts: [{ id: 1, title: "First post" }, { id: 2, title: "Second post" }, ...(postCalls > 1 ? [{ id: 3, title: "Third post" }] : [])] })); });
await sctx.route(/api\.example\.test\/users/, (r) => r.fulfill(json([{ id: 1, name: "Ada" }, { id: 2, name: "Linus" }])));
const studio = await sctx.newPage(); studio.setDefaultTimeout(6000); studio.on("pageerror", (e) => errors.push(`studio: ${e.message}`));
await studio.goto(`http://localhost:${STUDIO}/`); await studio.waitForTimeout(400);
await studio.evaluate(() => localStorage.removeItem("nb.prefs.v1"));
await studio.click(".tpl--meridian"); await studio.waitForTimeout(1400);


const deps = { react: "^19.0.0", "react-dom": "^19.0.0", "react-router-dom": "^7.0.0", "@mui/material": "^6.1.0", "@mui/icons-material": "^6.1.0", "@chakra-ui/react": "^2.10.0", recharts: "^2.13.0" };
const APP = {
  "shop/package.json": JSON.stringify({ name: "shop", dependencies: deps }),
  "shop/index.html": `<!doctype html><html><head><title>Shop</title></head><body><div id="root"></div><script type="module" src="/src/main.tsx"></script></body></html>`,
  "shop/src/main.tsx": `import { createRoot } from "react-dom/client";\nimport App from "./App";\ncreateRoot(document.getElementById("root")!).render(<App />);\n`,
  "shop/src/App.tsx": `import { BrowserRouter, Routes, Route, Link } from "react-router-dom";\nimport Shop from "./pages/Shop";\nimport Team from "./pages/Team";\nimport Stats from "./pages/Stats";\nexport default function App() {\n  return (\n    <BrowserRouter>\n      <nav className="nav"><Link to="/">Shop</Link> <Link to="/team">Team</Link> <Link to="/stats">Stats</Link></nav>\n      <Routes><Route path="/" element={<Shop />} /><Route path="/team" element={<Team />} /><Route path="/stats" element={<Stats />} /></Routes>\n    </BrowserRouter>\n  );\n}\n`,
  "shop/src/pages/Shop.tsx": `import { useState } from "react";\nimport { Container, Typography, Grid, Card, CardContent, Button, Chip, Stack } from "@mui/material";\nimport ShoppingCartIcon from "@mui/icons-material/ShoppingCart";\nconst products = [{ id: 1, name: "Lamp", price: 40 }, { id: 2, name: "Chair", price: 120 }, { id: 3, name: "Desk", price: 300 }];\nexport default function Shop() {\n  const [count, setCount] = useState(0);\n  return (\n    <Container maxWidth="md" className="shop">\n      <Typography variant="h4" component="h1" gutterBottom className="title">Products</Typography>\n      <Stack direction="row" spacing={2} className="bar"><Chip label="New" color="primary" /><Typography className="cnt">In cart: {count}</Typography></Stack>\n      <Grid container spacing={2}>{products.map((p) => <Grid item xs={12} md={4} key={p.id}><Card className="card"><CardContent><Typography variant="h6">{p.name}</Typography></CardContent></Card></Grid>)}</Grid>\n      <Button variant="contained" className="add" startIcon={<ShoppingCartIcon />} onClick={() => setCount(count + 1)}>Add to cart</Button>\n    </Container>\n  );\n}\n`,
  "shop/src/pages/Team.tsx": `import { Box, Heading, Text, SimpleGrid, Badge, Avatar, Button, HStack } from "@chakra-ui/react";\nexport default function Team() {\n  return (\n    <Box p={6} bg="teal.500" color="white" className="team" borderRadius="xl">\n      <Heading size="lg" className="th">Our team</Heading>\n      <Text fontSize="sm">Small and <Badge colorScheme="purple">remote</Badge></Text>\n      <SimpleGrid columns={{ base: 1, md: 3 }} spacing={4} className="grid">\n        <HStack><Avatar name="Ada Lovelace" size="sm" /><Text>Ada</Text></HStack>\n        <HStack><Avatar name="Linus Torvalds" size="sm" /><Text>Linus</Text></HStack>\n        <HStack><Avatar name="Grace Hopper" size="sm" /><Text>Grace</Text></HStack>\n      </SimpleGrid>\n      <Button colorScheme="orange" className="join">Join us</Button>\n    </Box>\n  );\n}\n`,
  "shop/src/pages/Stats.tsx": `import { BarChart, Bar, XAxis, YAxis, ResponsiveContainer, LineChart, Line, CartesianGrid } from "recharts";\nconst data = [{ m: "Jan", v: 30 }, { m: "Feb", v: 45 }, { m: "Mar", v: 28 }, { m: "Apr", v: 60 }];\nexport default function Stats() {\n  return (\n    <section className="stats">\n      <h1>Stats</h1>\n      <div className="bars"><BarChart width={400} height={240} data={data}><XAxis dataKey="m" /><YAxis /><Bar dataKey="v" fill="#ff7300" /></BarChart></div>\n      <div className="lines" style={{ height: 260 }}><ResponsiveContainer height={260}><LineChart data={data}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="m" /><YAxis /><Line type="monotone" dataKey="v" stroke="#8884d8" /></LineChart></ResponsiveContainer></div>\n    </section>\n  );\n}\n`,
};
const st = (fn, arg) => studio.evaluate(fn, arg);
const find = (n, pred) => { if (pred(n)) return n; for (const c of n.children ?? []) { const x = find(c, pred); if (x) return x; } return null; };
const all = (n, pred, out = []) => { if (pred(n)) out.push(n); for (const c of n.children ?? []) all(c, pred, out); return out; };
const hasCls = (c) => (n) => String(n.props?.attrs?.class ?? "").split(/\s+/).includes(c);
let project;
await step("import", async () => {
  await st((files) => window.__wrenImport(files, ""), APP); await studio.waitForTimeout(1500);
  project = await st(() => window.__nbStudio.getState().project);
  const rep = project.importReport.items.map((i) => `${i.name ?? i.path} [${i.outcome}] ${i.note}`).join("\n");
  console.log(rep);
  check("the MUI, Chakra + Recharts pages come in as layers", /^Shop \[layers\]/m.test(rep) && /^Team \[layers\]/m.test(rep) && /^Stats \[layers\]/m.test(rep), rep.split("\n").filter((l) => /^(Shop|Team|Stats) /.test(l)).join(" | "));
  check("the report counts what each library drew", /^MUI \[layers\] \d+ MUI components/m.test(rep) && /^Chakra UI \[layers\]/m.test(rep) && /^Recharts \[layers\]/m.test(rep));
  const shop = project.pages.find((p) => p.route === "/");
  const btn = find(shop.root, hasCls("add"));
  const act = project.logic.actions.find((a) => a.id === btn?.props.onClick);
  check("the MUI Button is a real <button> layer with MUI's classes + the click action", btn?.props.tag === "button" && /MuiButton-contained/.test(btn.props.attrs.class) && act?.steps[0]?.kind === "increment", JSON.stringify({ tag: btn?.props.tag, cls: btn?.props.attrs.class, act }).slice(0, 300));
  check("…its icon is an SVG layer inside it", !!find(btn ?? { children: [] }, (n) => n.type === "html.svg" || n.props?.tag === "svg"));
  const cnt = find(shop.root, hasCls("cnt"));
  check("text bound to state inside a Typography (In cart: {count})", !!cnt && JSON.stringify(cnt).includes('"=count"'), JSON.stringify(cnt).slice(0, 300));
  const rep2 = find(shop.root, (n) => n.type === "layout.repeat");
  check("products.map inside the Grid → a repeater over the list, each row a Card", rep2 && project.logic.state.find((v) => v.key === "products")?.initial.length === 3 && !!find(rep2, hasCls("card")) && JSON.stringify(rep2).includes("item.name"), JSON.stringify(rep2 ?? {}).slice(0, 200));
  const css = project.site.css;
  check("the CSS MUI draws with is in the site stylesheet (button blue, h4 size)", /background-color:#1976d2/.test(css) && /font-size:2\.125rem/.test(css), css.slice(css.indexOf("library components"), css.indexOf("library components") + 300));
  const stats = project.pages.find((p) => p.route === "/stats");
  check("Recharts → SVG layers: a bar per row, a line path", all(stats.root, (n) => /recharts-rectangle/.test(String(n.props?.attrs?.class ?? ""))).length === 4 && all(stats.root, (n) => /recharts-line-curve/.test(String(n.props?.attrs?.class ?? ""))).length === 1);
});
const frame = () => studio.frameLocator("iframe[title=Canvas]").first();
const css = (loc, prop) => loc.evaluate((el, p) => getComputedStyle(el)[p], prop);
await step("canvas", async () => {
  await st(() => window.__nbStudio.getState().setSheet(null)); await studio.waitForTimeout(500);
  const f = frame();
  await f.locator(".add").waitFor({ timeout: 8000 });
  check("on the canvas the layers look like MUI (button blue, h1.title 34px)", (await css(f.locator(".add"), "backgroundColor")) === "rgb(25, 118, 210)" && (await css(f.locator("h1.title"), "fontSize")) === "34px");
  check("…three product cards", await f.locator(".card").count() === 3 && /Chair/.test(await f.locator(".shop").innerText()));
  await f.locator(".add").click(); await studio.waitForTimeout(300);
  const sel = await st(() => { const s = window.__nbStudio.getState(); const find = (n) => n.id === s.selectedId ? n : (n.children ?? []).map(find).find(Boolean); return s.selectedId ? s.project.pages.map((p) => find(p.root)).find(Boolean) : null; });
  check("the button is selectable + editable like any layer", !!sel && /MuiButton|Add to cart/.test(JSON.stringify(sel)), JSON.stringify(sel).slice(0, 200));
  await studio.screenshot({ path: `${shots}/snap-mui.png` });
});
await step("preview", async () => {
  await studio.locator("button", { hasText: "Preview" }).first().click(); await studio.waitForTimeout(800);
  const f = frame();
  await f.locator(".add").click(); await f.locator(".add").click(); await studio.waitForTimeout(300);
  check("Preview: the click action counts", /In cart: 2/.test(await f.locator(".cnt").innerText()), await f.locator(".cnt").innerText());
  await f.locator("nav a", { hasText: "Team" }).click(); await studio.waitForTimeout(800);
  check("Chakra page: p={6} + teal.500 + xl radius", (await css(f.locator(".team"), "paddingTop")) === "24px" && (await css(f.locator(".team"), "backgroundColor")) === "rgb(49, 151, 149)" && (await css(f.locator(".team"), "borderTopLeftRadius")) === "12px");
  check("…SimpleGrid 3 columns, avatars with initials, orange button", (await css(f.locator(".grid"), "gridTemplateColumns")).split(" ").length === 3 && /AL/.test(await f.locator(".team").innerText()) && (await css(f.locator(".join"), "backgroundColor")) === "rgb(221, 107, 32)");
  await studio.screenshot({ path: `${shots}/snap-chakra.png` });
  await f.locator("nav a", { hasText: "Stats" }).click(); await studio.waitForTimeout(800);
  check("Recharts page draws its bars + line from layers", await f.locator(".bars .recharts-rectangle").count() === 4 && await f.locator(".lines .recharts-line-curve").count() === 1);
  const w = await f.locator(".lines svg").evaluate((el) => el.getBoundingClientRect().width);
  check("…the responsive chart fills its box", w > 600, w);
  await studio.screenshot({ path: `${shots}/snap-charts.png` });
  await studio.locator("button", { hasText: "Edit" }).first().click(); await studio.waitForTimeout(400);
});
await step("native + check", async () => {
  const out = await st(() => { const p = window.__nbStudio.getState().project; const f = (language) => Object.fromEntries(Object.entries((() => { const r = window.__wrenCodeFilesFor({ ...p, targets: { ...p.targets, language } }); return r.files ?? {}; })()).map(([k, v]) => [k, typeof v === "string" ? v : ""])); return { rn: f("react-native"), swift: f("swift"), kotlin: f("kotlin") }; });
  const rn = Object.entries(out.rn).filter(([k]) => /^app\//.test(k)).map(([, v]) => v).join("\n");
  const sw = Object.entries(out.swift).filter(([k]) => /\.swift$/.test(k)).map(([, v]) => v).join("\n");
  const kt = Object.entries(out.kotlin).filter(([k]) => /\.kt$/.test(k)).map(([, v]) => v).join("\n");
  const blue = /#1976d2|25, 118, 210/i;
  check("React Native: the MUI blue + h4 size reach the screen", blue.test(rn) && /fontSize: 34/.test(rn), (rn.match(/.{0,80}1976d2.{0,40}/i) ?? [""])[0]);
  check("SwiftUI + Compose: the MUI blue reaches them too", blue.test(sw) && (blue.test(kt) || /0xFF1976D2/i.test(kt)));
  check("native: Chakra teal on the team screen", /#319795|49, 151, 149/i.test(rn) && /#319795|49, 151, 149/i.test(sw));
  check("native: the product names come from the list", /Lamp|products/.test(rn));
  const v = await st(() => window.__wrenVerify([1280]));
  for (const pg of v.pages) console.log(" ", pg.path, pg.error ?? "", pg.widths.map((w) => `t${w.text.toFixed(2)} a${w.a11y.toFixed(2)} l${w.layout.toFixed(2)} s${w.styles.toFixed(2)} ${w.styleDiffs.slice(0, 3).join(" ; ")}`).join(" "));
  check("check against the original: text matches on every page", v.pages.every((p) => !p.error && p.widths[0].text >= 0.95), v.pages.map((p) => `${p.path} ${p.error ?? p.widths[0].text}`).join(", "));
  check("…and the look is close (styles ≥ 0.8)", v.pages.filter((p) => p.path !== "/stats").every((p) => p.widths[0].styles >= 0.8), v.pages.map((p) => `${p.path} ${p.widths[0].styles}`).join(", "));
});
check("no page errors", errors.length === 0, errors.join(" | "));
console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
await browser.close(); studioSrv.close(); process.exit(results.every(Boolean) ? 0 : 1);
