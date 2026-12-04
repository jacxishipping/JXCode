// v1.2a React import, round one: a React Router app (zip-shaped, with node_modules to ignore) becomes a project:
// routes → pages with the app's frame, a reused static component → a Wren component with props, state / npm
// packages / data lists → code components running the original modules (helpers included), global CSS + fonts +
// images in; the report accounts for everything; it runs on the canvas and exports with the files + packages.
// A Wren export imports back identically.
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
const STUDIO = 4399;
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

// A small React Router app: a frame (nav + footer) around three routes, a reused static Hero with props, a counter
// with state + a local helper module, a badge on an npm package, a page that maps over data, global CSS, an image.
const PNG = [137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82,0,0,0,1,0,0,0,1,8,6,0,0,0,31,21,196,137,0,0,0,13,73,68,65,84,120,156,99,248,15,4,0,9,251,3,253,227,85,242,156,0,0,0,0,73,69,78,68,174,66,96,130];
const APP = {
  "acme/package.json": JSON.stringify({ name: "acme-site", dependencies: { react: "^19.0.0", "react-dom": "^19.0.0", "react-router-dom": "^6.28.0", clsx: "^2.1.0" } }),
  "acme/index.html": `<!doctype html><html><head><meta charset="UTF-8" /><title>Acme</title><link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Inter&display=swap" rel="stylesheet"></head><body><div id="root"></div><script type="module" src="/src/main.tsx"></script></body></html>`,
  "acme/vite.config.ts": `import { defineConfig } from "vite";\nexport default defineConfig({});\n`,
  "acme/src/main.tsx": `import React from "react";\nimport ReactDOM from "react-dom/client";\nimport { BrowserRouter } from "react-router-dom";\nimport App from "./App";\nimport "./index.css";\n\nReactDOM.createRoot(document.getElementById("root")!).render(<React.StrictMode><BrowserRouter><App /></BrowserRouter></React.StrictMode>);\n`,
  "acme/src/index.css": `.hero { padding: 40px; background: #f4efe6; }\n.app nav a { margin-right: 12px; }\n`,
  "acme/src/App.tsx": `import { Routes, Route, Link } from "react-router-dom";\nimport Home from "./pages/Home";\nimport About from "./pages/About";\nimport Pricing from "./pages/Pricing";\n\nexport default function App() {\n  return (\n    <div className="app">\n      <nav><Link to="/">Acme</Link><Link to="/about">About</Link><Link to="/pricing">Pricing</Link></nav>\n      <Routes>\n        <Route path="/" element={<Home />} />\n        <Route path="/about" element={<About />} />\n        <Route path="/pricing" element={<Pricing />} />\n        <Route path="/blog/:slug" element={<Home />} />\n      </Routes>\n      <footer>© Acme 2026</footer>\n    </div>\n  );\n}\n`,
  "acme/src/components/Hero.tsx": `interface HeroProps { title: string; subtitle?: string }\n\nexport default function Hero({ title, subtitle = "Fast sites" }: HeroProps) {\n  return (\n    <section className="hero" style={{ textAlign: "center", paddingTop: 48 }}>\n      <h1>{title}</h1>\n      <p>{subtitle}</p>\n      <img src="/logo.png" alt="Acme logo" width={1} height={1} />\n    </section>\n  );\n}\n`,
  "acme/src/components/format.ts": "export const format = (n: number): string => `${n} likes`;\n",
  "acme/src/components/Counter.tsx": `import { useState } from "react";\nimport { format } from "./format";\n\nexport function Counter({ label = "Votes" }: { label?: string }) {\n  const [n, setN] = useState<number>(0);\n  return <button className="counter" onClick={() => setN(n + 1)}>{label}: {format(n)}</button>;\n}\n`,
  "acme/src/components/Badge.tsx": `import clsx from "clsx";\n\nexport default function Badge() {\n  return <span className={clsx("badge", "badge--new")}>New</span>;\n}\n`,
  "acme/src/pages/Home.tsx": `import Hero from "../components/Hero";\nimport { Counter } from "../components/Counter";\nimport Badge from "../components/Badge";\n\nexport default function Home() {\n  return (\n    <>\n      <Hero title="Welcome to Acme" />\n      <Counter label="Likes" />\n      <Badge />\n    </>\n  );\n}\n`,
  "acme/src/pages/About.tsx": `import Hero from "../components/Hero";\n\nconst About = () => (\n  <main style={{ maxWidth: 640, margin: "0 auto" }}>\n    <Hero title="About us" subtitle="Since 2020" />\n    <p>We build <strong>calm</strong> software.</p>\n  </main>\n);\nexport default About;\n`,
  "acme/src/pages/Pricing.tsx": `const plans = [{ name: "Starter", price: 0 }, { name: "Studio", price: 24 }];\n\nexport default function Pricing() {\n  return <ul className="plans">{plans.map((p) => <li key={p.name}>{p.name}: \${p.price}</li>)}</ul>;\n}\n`,
  "acme/public/logo.png": PNG,
  "acme/node_modules/react/index.js": "module.exports = {};",
};

const st = (fn, arg) => studio.evaluate(fn, arg);
const walk = (n, f) => { f(n); (n.children ?? []).forEach((c) => walk(c, f)); };
const find = (root, pred) => { let hit = null; walk(root, (n) => { if (!hit && pred(n)) hit = n; }); return hit; };

await step("import the app", async () => {
  await st(() => window.__nbStudio.getState().goHome()); await studio.waitForTimeout(600);
  check("Import sits next to New on the projects screen", (await studio.locator(".home__bar button", { hasText: "Import" }).count()) === 1);
  await studio.locator(".home__bar button", { hasText: "Import" }).click(); await studio.waitForTimeout(400);
  check("the sheet offers paste, zip + GitHub", /Paste code[\s\S]*Zip file[\s\S]*GitHub repo/.test(await studio.locator(".import-sheet").innerText()));
  await studio.keyboard.press("Escape"); await studio.waitForTimeout(300);
  await st((files) => window.__wrenImport(files, ""), APP); await studio.waitForTimeout(1500);
  const p = await st(() => window.__nbStudio.getState().project);
  check("a new project named from the app", p.name === "Acme" && p.id !== meridian.id, p.name);
  check("routes became pages (the :slug one waits for CMS pages)", p.pages.map((x) => x.route).join(",") === "/,/about,/pricing", p.pages.map((x) => x.route).join(","));
  const home = p.pages[0].root;
  const nav = find(home, (n) => n.props?.tag === "nav");
  const links = []; walk(nav ?? { children: [] }, (n) => { if (n.props?.tag === "a") links.push(n.props.attrs.href + "=" + n.props.text); });
  check("the frame (nav + footer) is on every page, Links as real links", links.join(",") === "/=Acme,/about=About,/pricing=Pricing" && p.pages.every((pg) => !!find(pg.root, (n) => n.props?.tag === "footer" && /© Acme/.test(n.props.text))), links.join(","));
  const hero = p.components.find((c) => c.name === "Hero");
  check("the reused static Hero is a Wren component with text props", !!hero && hero.props.map((x) => `${x.key}:${x.type}`).join(",") === "title:text,subtitle:text", JSON.stringify(hero?.props));
  const sub = hero && find(hero.root, (n) => n.props?.tag === "p");
  check("its default is the master's own value; inline style became layer CSS", sub?.props.text === "Fast sites" && /text-align: center; padding-top: 48px/.test(hero.root.props.attrs.style ?? ""), JSON.stringify(hero?.root.props.attrs));
  const img = hero && find(hero.root, (n) => n.props?.tag === "img");
  check("public/logo.png is an asset", /^asset:/.test(img?.props.attrs.src ?? "") && p.assets?.length === 1 && p.assets[0].name === "logo.png", img?.props.attrs.src);
  const copies = []; p.pages.forEach((pg) => walk(pg.root, (n) => { if (n.type === "component.instance" && n.props.component === hero?.id) copies.push(JSON.stringify(n.props.values)); }));
  check("both pages use it with their own values", copies.join("|") === '{"title":"Welcome to Acme"}|{"title":"About us","subtitle":"Since 2020"}', copies.join("|"));
  const about = p.pages[1].root;
  check("markup kept exactly: tags, inline runs, styles", !!find(about, (n) => n.props?.tag === "strong" && n.props.text === "calm") && /max-width: 640px; margin: 0 auto/.test(find(about, (n) => n.props?.tag === "main")?.props.attrs.style ?? ""));
  const code = Object.fromEntries((p.codeComponents ?? []).map((c) => [c.name, c]));
  check("component state + npm packages stay code components running the original module", code.Counter?.module === "src/components/Counter.tsx" && code.Counter.exportName === "Counter" && code.Badge?.exportName === "default" && !code.Pricing, Object.keys(code).join(","));
  const pricing = p.pages[2].root, rep = find(pricing, (n) => n.type === "layout.repeat");
  check("the page that maps over constant data became a repeater (v1.2b)", rep?.bind?.source === "state.plans" && p.logic.state.some((v) => v.key === "plans" && v.initial.length === 2), JSON.stringify(rep?.bind));
  check("the source is kept as written (types + helpers too), the packages remembered", /useState<number>/.test(p.codeFiles["src/components/Counter.tsx"]) && !!p.codeFiles["src/components/format.ts"] && p.codePackages?.clsx === "^2.1.0" && p.codePackages["react-router-dom"] && !Object.keys(p.codeFiles).some((k) => k.includes("node_modules")));
  check("global CSS into the site stylesheet, fonts into head code", /\.hero \{ padding: 40px/.test(p.site?.css ?? "") && /fonts\.googleapis\.com\/css2/.test(p.site?.headCode ?? ""));
});

await step("the report", async () => {
  await studio.waitForTimeout(400);
  const txt = await studio.locator(".import-report").innerText().catch(() => "");
  check("the import report opens right away", /Imported from test/.test(txt) && /Pages/.test(txt), txt.slice(0, 200));
  check("it names every outcome", /Counter[\s\S]*uses state or hooks/.test(txt) && /Badge[\s\S]*uses .*clsx|Badge[\s\S]*Code component/.test(txt) && /blog\/:slug|:slug/.test(txt) && /Into the site stylesheet/.test(txt) && /Into Assets/.test(txt) && /Hero[\s\S]*2 props/.test(txt), txt.slice(0, 800));
  const r = await st(() => window.__nbStudio.getState().project.importReport);
  check("counts add up", r.counts.pages === 3 && r.counts.components === 1 && r.counts.code === 2 && r.counts.handlers >= 1 && r.counts.state === 1 && r.counts.assets === 1, JSON.stringify(r.counts));
  await st(() => window.__nbStudio.getState().setSheet(null)); await studio.waitForTimeout(300);
});

await step("it runs on the canvas", async () => {
  await st(() => window.__nbStudio.getState().setMode("preview")); await studio.waitForTimeout(1200);
  const frame = studio.frameLocator("iframe[title=Canvas]").first();
  const text = await frame.locator("body").innerText();
  check("the page draws: frame, hero, counter, badge error", text.includes("Welcome to Acme") && text.includes("Likes: 0 likes") && text.includes("© Acme 2026"), text.slice(0, 300));
  await frame.locator("button.counter").click(); await studio.waitForTimeout(300);
  check("the imported counter's state + its helper module work", (await frame.locator("body").innerText()).includes("Likes: 1 likes"));
  // v1.2d: clsx has a stand-in, so the Badge (a code component importing it) now runs on the canvas.
  check("a code component importing clsx runs on the canvas (stand-in)", await frame.locator("span.badge.badge--new", { hasText: "New" }).count() > 0 && !/needs the npm package "clsx"/.test(text), text.slice(0, 400));
  await st(() => { const s = window.__nbStudio.getState(); s.setPage(s.project.pages[2].id); }); await studio.waitForTimeout(800);
  const t2 = await studio.frameLocator("iframe[title=Canvas]").first().locator("body").innerText();
  check("the data page lists its rows", t2.includes("Starter: $0") && t2.includes("Studio: $24"), t2.slice(0, 200));
  await studio.screenshot({ path: `${shots}/import-canvas.png` });
  await st(() => window.__nbStudio.getState().setMode("edit"));
});

await step("the export", async () => {
  const out = await st(() => window.__wrenCodeFilesFor(window.__nbStudio.getState().project));
  const f = out.files ?? {};
  check("exports without errors", !out.error && !!f["package.json"], out.error);
  check("imported files ship under src/imported (TypeScript with @ts-nocheck)", /^\/\/ @ts-nocheck\nimport \{ useState \}/.test(f["src/imported/components/Counter.tsx"] ?? "") && !!f["src/imported/components/format.ts"]);
  check("code components re-export the original", /export \{ Counter as default \} from "\.\.\/imported\/components\/Counter"/.test(f["src/code/Counter.tsx"] ?? "") && /export \{ default \} from "\.\.\/imported\/components\/Badge"/.test(f["src/code/Badge.tsx"] ?? ""), f["src/code/Counter.tsx"]);
  const pkg = JSON.parse(f["package.json"]);
  check("the app's packages are in package.json", pkg.dependencies.clsx === "^2.1.0" && !!pkg.dependencies["react-router-dom"]);
  check("@/ imports keep working", /alias: \{ "@": imported/.test(f["vite.config.ts"] ?? ""));
});

await step("a Wren export comes back exactly", async () => {
  const out = await st((p) => window.__wrenCodeFilesFor(p), meridian);
  const zipLike = Object.fromEntries(Object.entries(out.files).map(([k, v]) => [`meridian-studio/${k}`, v]));
  await st((files) => window.__wrenImport(files, ""), zipLike); await studio.waitForTimeout(1200);
  const p = await st(() => window.__nbStudio.getState().project);
  const strip = (x) => JSON.stringify({ pages: x.pages, components: x.components, theme: x.theme, logic: x.logic, data: x.data, site: x.site, styles: x.styles });
  check("identical project (pages, components, theme, logic, data, site)", strip(p) === strip(meridian) && p.id !== meridian.id && p.importReport?.kind === "wren");
  check("the report says so", /exactly as it was/.test(await studio.locator(".import-report").innerText().catch(() => "")));
});

check("no page errors", errors.length === 0, errors.slice(0, 3).join(" | "));
await browser.close(); studioSrv.close();
const failed = results.filter((x) => !x).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
