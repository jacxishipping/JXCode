// v1.2g: library adapters round one (Lucide, react-icons, styled-components, Framer Motion, TanStack Query, Zustand): /blog/:slug routes → CMS pages over a collection made from the app's data (lists over it
// become collection lists, Link hrefs bound per row), controlled inputs → two-way variable bindings, useEffect + fetch →
// page-load actions (then-chains + async/await, catch → on error), Tailwind → generated CSS (config colours, @apply).
import { createRequire } from "node:module";
import http from "node:http";
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync, statSync } from "node:fs";
import { join, dirname, extname } from "node:path";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const esbuild = require("esbuild");
const ROOT = "/home/user/work/builder";
const html = readFileSync(process.argv[2]);
const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
const STUDIO = 4403;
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

await sctx.route(/api\.example\.test\/items/, (r) => r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ items: [{ id: 1, name: "Alpha" }, { id: 2, name: "Beta" }, { id: 3, name: "Gamma" }] }) }));
await sctx.route(/api\.example\.test\/stats/, (r) => r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ total: 42 }) }));

const APP = {
  "shop/package.json": JSON.stringify({ name: "shop", dependencies: { react: "^19.0.0", "react-dom": "^19.0.0", "react-router-dom": "^7.0.0", "lucide-react": "^0.460.0", "react-icons": "^5.3.0", "styled-components": "^6.1.0", "framer-motion": "^11.11.0", "@tanstack/react-query": "^5.59.0", zustand: "^5.0.0" } }),
  "shop/index.html": `<!doctype html><html><head><title>Shop</title></head><body><div id="root"></div><script type="module" src="/src/main.tsx"></script></body></html>`,
  "shop/src/main.tsx": `import { createRoot } from "react-dom/client";\nimport App from "./App";\nimport "./index.css";\ncreateRoot(document.getElementById("root")!).render(<App />);\n`,
  "shop/src/index.css": `.nav { display: flex; gap: 12px; padding: 12px; } .home { padding: 16px; }`,
  "shop/src/App.tsx": `import { BrowserRouter, Routes, Route, Link } from "react-router-dom";\nimport { QueryClient, QueryClientProvider } from "@tanstack/react-query";\nimport Home from "./pages/Home";\nimport Data from "./pages/Data";\nimport { GlobalStyle } from "./ui";\n\nconst qc = new QueryClient();\nexport default function App() {\n  return (\n    <QueryClientProvider client={qc}>\n      <BrowserRouter>\n        <GlobalStyle />\n        <nav className="nav"><Link to="/">Home</Link><Link to="/data">Data</Link></nav>\n        <Routes>\n          <Route path="/" element={<Home />} />\n          <Route path="/data" element={<Data />} />\n        </Routes>\n      </BrowserRouter>\n    </QueryClientProvider>\n  );\n}\n`,
  "shop/src/ui.ts": "import styled, { createGlobalStyle } from \"styled-components\";\n\nexport const GlobalStyle = createGlobalStyle`body { margin: 0; font-family: Georgia, serif; }`;\nconst warm = \"#fff7ed\";\nexport const Card = styled.div`\n  padding: 24px;\n  border-radius: 12px;\n  background: ${warm};\n  &:hover { background: #ffedd5; }\n  h2 { color: #c2410c; margin: 0 0 8px; }\n  @media (max-width: 600px) { padding: 12px; }\n`;\nexport const Pill = styled.span`color: ${(p: { $tone: string }) => p.$tone}; font-weight: 700;`;\n",
  "shop/src/components/Tag.tsx": `import { Pill } from "../ui";\nimport { FaGithub } from "react-icons/fa";\n\nexport default function Tag({ label }: { label: string }) {\n  return <span className="tag"><FaGithub className="gh" /><Pill $tone="#16a34a">{label}</Pill></span>;\n}\n`,
  "shop/src/pages/Home.tsx": `import { Search, ArrowRight } from "lucide-react";\nimport { motion } from "framer-motion";\nimport { Card } from "../ui";\nimport Tag from "../components/Tag";\n\nexport default function Home() {\n  return (\n    <main className="home">\n      <motion.section className="hero" initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }}>\n        <h1>Find things</h1>\n        <Search size={20} className="icon" />\n      </motion.section>\n      <Card><h2>Featured</h2><p>Hand picked <ArrowRight size={16} /></p></Card>\n      <Tag label="New" />\n    </main>\n  );\n}\n`,
  "shop/src/pages/Data.tsx": `import { useQuery } from "@tanstack/react-query";\nimport { create } from "zustand";\n\nconst useCount = create<{ n: number; inc: () => void }>((set) => ({ n: 0, inc: () => set((s) => ({ n: s.n + 1 })) }));\n\nexport default function Data() {\n  const { data, isLoading } = useQuery({ queryKey: ["items"], queryFn: () => fetch("https://api.example.test/items").then((r) => r.json()) });\n  const n = useCount((s) => s.n);\n  const inc = useCount((s) => s.inc);\n  return (\n    <section className="data">\n      {isLoading ? <p>Loading…</p> : <ul>{data?.items.map((i: { id: number; name: string }) => <li key={i.id}>{i.name}</li>)}</ul>}\n      <button className="inc" onClick={inc}>Count {n}</button>\n    </section>\n  );\n}\n`,
};
const st = (fn, arg) => studio.evaluate(fn, arg);
const find = (n, pred) => { if (pred(n)) return n; for (const c of n.children ?? []) { const x = find(c, pred); if (x) return x; } return null; };
const cls = (c) => (n) => String(n.props?.attrs?.class ?? "").split(/\s+/).includes(c);
await step("import", async () => {
  await st((files) => window.__wrenImport(files, ""), APP); await studio.waitForTimeout(1500);
  const p = await st(() => window.__nbStudio.getState().project);
  const rep = p.importReport.items.map((i) => `${i.name ?? i.path} [${i.outcome}] ${i.note}`);
  console.log(rep.join("\n"));
  const home = p.pages.find((x) => x.route === "/");
  const svg = find(home.root, (n) => /lucide-search/.test(String(n.props?.attrs?.class ?? "")));
  check("Home came in as layers (motion, icons + styled tags no longer make it code)", /Home \[layers\]/.test(rep.join("\n")), rep.filter((r) => /Home/.test(r)).join(" | "));
  check("Lucide icon → the SVG Lucide draws", svg && svg.props.attrs.width === "20" && (svg.children ?? []).length >= 2, JSON.stringify(svg?.props).slice(0, 200));
  const hero = find(home.root, cls("hero"));
  check("motion.section → a section with an appear effect (slide up 24, 600 ms)", hero?.props.tag === "section" && hero.effects?.appear?.preset === "slideUp" && hero.effects.appear.distance === 24 && hero.effects.appear.duration === 600, JSON.stringify(hero?.effects));
  const card = find(home.root, (n) => /^sc-Card-/.test(String(n.props?.attrs?.class ?? "")));
  check("styled.div Card → a div with its class", card?.props.tag === "div", JSON.stringify(card?.props).slice(0, 160));
  const css = p.site.css;
  const c = String(card?.props.attrs.class ?? "").split(" ")[0];
  check("…its CSS in the stylesheet (hover, nested h2, media query, const interpolation)", css.includes(`.${c} { padding: 24px`) && css.includes(`.${c}:hover`) && css.includes(`.${c} h2 { color: #c2410c`) && new RegExp(`@media \\(max-width: 600px\\) \\{ \\.${c} \\{ padding: 12px`).test(css) && css.includes("#fff7ed"), css.slice(css.indexOf("styled"), css.indexOf("styled") + 500));
  check("createGlobalStyle → global CSS", /font-family: Georgia, serif/.test(css));
  check("styled with props stays code (and says why)", /Pill \[kept\][^\n]*changes with props/.test(rep.join("\n")));
  check("Tag is a code component; Data now comes in as layers (v1.2h: Zustand + useQuery read)", /Tag \[code\]/.test(rep.join("\n")) && /Data \[layers\]/.test(rep.join("\n")));
  check("the app's frame still came in as layers (QueryClientProvider passes through)", /App \[layers\]/.test(rep.join("\n")));
});
await step("canvas", async () => {
  await st(() => window.__nbStudio.getState().setSheet(null)); await studio.waitForTimeout(400);
  const frame = studio.frameLocator("iframe[title=Canvas]").first();
  await frame.locator("text=Find things").waitFor({ timeout: 8000 });
  const bg = await frame.locator("[class*=sc-Card-]").first().evaluate((el) => getComputedStyle(el).backgroundColor);
  check("the Card's CSS styles the canvas", bg === "rgb(255, 247, 237)", bg);
  check("the icon draws", await frame.locator("svg.lucide-search path").count() > 0);
  await studio.waitForTimeout(800);
  const tag = frame.locator("span.tag");
  check("the Tag code component runs (react-icons + styled with props through stand-ins)", await tag.count() > 0 && /New/.test(await tag.innerText()), await frame.locator("body").innerText().then((t) => t.slice(0, 300)));
  const pillColor = await frame.locator("span.tag span").last().evaluate((el) => getComputedStyle(el).color).catch(() => "");
  check("…the props-driven styled colour applies", pillColor === "rgb(22, 163, 74)", pillColor);
  check("…react-icons FaGithub draws as an icon", await frame.locator("span.tag svg").count() > 0);
  await studio.screenshot({ path: `${shots}/libs-canvas.png` });
});
await step("preview", async () => {
  await studio.locator("button", { hasText: "Preview" }).first().click(); await studio.waitForTimeout(800);
  const frame = studio.frameLocator("iframe[title=Canvas]").first();
  await frame.locator("nav a", { hasText: "Data" }).click(); await studio.waitForTimeout(1200);
  const text = await frame.locator("body").innerText();
  check("TanStack Query fetches the list", /Alpha/.test(text) && /Gamma/.test(text), text.slice(0, 300));
  await frame.locator("button.inc").click(); await frame.locator("button.inc").click(); await studio.waitForTimeout(300);
  check("the Zustand store counts", /Count 2/.test(await frame.locator("button.inc").innerText()), await frame.locator("button.inc").innerText());
  await studio.screenshot({ path: `${shots}/libs-preview.png` });
  await studio.locator("button", { hasText: "Edit" }).first().click(); await studio.waitForTimeout(400);
});
await step("check + export", async () => {
  const v = await st(() => window.__wrenVerify([1280]));
  for (const pg of v.pages) console.log(" ", pg.path, pg.error ?? "", pg.widths.map((w) => `t${w.text.toFixed(2)} a${w.a11y.toFixed(2)} l${w.layout.toFixed(2)} s${w.styles.toFixed(2)} miss[${w.missing.join("|")}] extra[${w.extra.join("|")}] ${w.styleDiffs.slice(0, 2).join(" ; ")}`).join(" "), pg.steps.map((s) => `${s.ok ? "ok" : "XX"} ${s.what} (${s.detail})`).join(" | "));
  const home = v.pages.find((p) => p.path === "/");
  check("the original runs with the stand-ins (no errors) + home text matches", v.pages.every((p) => !p.error) && home.widths[0].text >= 0.95, v.pages.map((p) => p.error).filter(Boolean).join(" / ") || home.widths[0].text);
  const files = await st(() => window.__wrenCodeFilesFor(window.__nbStudio.getState().project).files);
  const pkg = JSON.parse(files["package.json"]);
  check("the export keeps the real packages", ["styled-components", "framer-motion", "@tanstack/react-query", "zustand", "lucide-react", "react-icons"].every((k) => pkg.dependencies[k]), Object.keys(pkg.dependencies).join(","));
  let bad = [];
  for (const [k, c] of Object.entries(files)) if (/^src\/(pages|components|code)\/.*\.tsx$/.test(k)) { try { esbuild.transformSync(c, { loader: "tsx" }); } catch (e) { bad.push(`${k}: ${String(e.message).split("\n")[0]}`); } }
  check("exported pages parse", !bad.length, bad.join(" | "));
  const homeTsx = Object.entries(files).find(([k]) => /^src\/pages\/.*Home.*\.tsx$|^src\/pages\/index\.tsx$/.test(k))?.[1] ?? "";
  check("the exported home page has the Card class + the Lucide SVG", /sc-Card-/.test(homeTsx) && /lucide-search/.test(homeTsx), Object.keys(files).filter((k) => k.startsWith("src/pages")).join(","));
});
check("no page errors", errors.length === 0, errors.join(" | "));
console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
await browser.close(); studioSrv.close(); process.exit(results.every(Boolean) ? 0 : 1);
