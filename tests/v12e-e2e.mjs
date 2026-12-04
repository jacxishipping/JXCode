// v1.2e: imported projects on iOS + Android (site CSS → native style tokens, bound text, links, fields): /blog/:slug routes → CMS pages over a collection made from the app's data (lists over it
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
const LONG = "This is the full story of the first post. ".repeat(6).trim();
const APP = {
  "blog/package.json": JSON.stringify({ name: "blog", dependencies: { react: "^19.0.0", "react-dom": "^19.0.0", "react-router-dom": "^7.0.0" }, devDependencies: { tailwindcss: "^3.4.0" } }),
  "blog/tailwind.config.js": `/** @type {import('tailwindcss').Config} */\nmodule.exports = {\n  content: ["./index.html", "./src/**/*.{ts,tsx}"],\n  theme: { extend: { colors: { brand: { DEFAULT: "#ff5500", dark: "#aa3300" } } } },\n  plugins: [],\n};\n`,
  "blog/src/index.css": `@tailwind base;\n@tailwind components;\n@tailwind utilities;\n\n.btn { @apply px-4 py-2 rounded-lg; }\n`,
  "blog/src/main.tsx": `import { createRoot } from "react-dom/client";\nimport "./index.css";\nimport App from "./App";\ncreateRoot(document.getElementById("root")!).render(<App />);\n`,
  "blog/src/data/posts.ts": `export const posts = [\n  { slug: "hello-world", title: "Hello world", excerpt: "The first post", body: ${JSON.stringify(LONG)}, cover: "/img/hello.jpg" },\n  { slug: "second-post", title: "Second post", excerpt: "Another one", body: "Short body.", cover: "/img/second.jpg" },\n];\n`,
  "blog/src/App.tsx": `import { BrowserRouter, Routes, Route, Link } from "react-router-dom";\nimport Home from "./pages/Home";\nimport Post from "./pages/Post";\nimport Signup from "./pages/Signup";\nimport Feed from "./pages/Feed";\nimport Stats from "./pages/Stats";\n\nexport default function App() {\n  return (\n    <BrowserRouter>\n      <nav className="nav flex gap-4 p-4 bg-gray-100">\n        <Link to="/">Home</Link>\n        <Link to="/signup" className="to-signup">Sign up</Link>\n        <Link to="/feed" className="to-feed">Feed</Link>\n        <Link to="/stats" className="to-stats">Stats</Link>\n      </nav>\n      <Routes>\n        <Route path="/" element={<Home />} />\n        <Route path="/blog/:slug" element={<Post />} />\n        <Route path="/signup" element={<Signup />} />\n        <Route path="/feed" element={<Feed />} />\n        <Route path="/stats" element={<Stats />} />\n      </Routes>\n    </BrowserRouter>\n  );\n}\n`,
  "blog/src/pages/Home.tsx": `import { Link } from "react-router-dom";\nimport { posts } from "../data/posts";\n\nexport default function Home() {\n  return (\n    <main className="max-w-3xl mx-auto p-4 space-y-4">\n      <h1 className="text-3xl font-bold">Blog</h1>\n      {posts.map((p) => (\n        <article key={p.slug} className="post-card p-4 rounded-lg shadow-md md:p-8">\n          <Link to={\`/blog/\${p.slug}\`} className="post-link text-brand font-bold hover:underline">{p.title}</Link>\n          <p className="text-gray-500">{p.excerpt}</p>\n        </article>\n      ))}\n    </main>\n  );\n}\n`,
  "blog/src/pages/Post.tsx": `import { Link, useParams } from "react-router-dom";\nimport { posts } from "../data/posts";\n\nexport default function Post() {\n  const { slug } = useParams();\n  const post = posts.find((p) => p.slug === slug);\n  if (!post) return <p>Not found</p>;\n  return (\n    <article className="max-w-2xl mx-auto p-4">\n      <h1 className="post-title text-4xl font-bold">{post.title}</h1>\n      <img className="cover" src={post.cover} alt={post.title} />\n      <p className="post-body leading-relaxed">{post.body}</p>\n      <Link to="/" className="back btn bg-brand text-white">Back</Link>\n    </article>\n  );\n}\n`,
  "blog/src/pages/Signup.tsx": `import { useState } from "react";\n\nexport default function Signup() {\n  const [name, setName] = useState("");\n  const [agree, setAgree] = useState(false);\n  return (\n    <form className="p-4 space-y-2">\n      <input className="name border p-2" value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" />\n      <label><input type="checkbox" className="agree" checked={agree} onChange={(e) => setAgree(e.target.checked)} /> I agree</label>\n      <p className="hello">{\`Hello \${name}\`}</p>\n      {agree && <p className="thanks">Thanks!</p>}\n      <button type="button" className="go btn" disabled={!agree}>Go</button>\n    </form>\n  );\n}\n`,
  "blog/src/pages/Feed.tsx": `import { useEffect, useState } from "react";\n\ntype Item = { id: number; name: string };\nexport default function Feed() {\n  const [items, setItems] = useState<Item[]>([]);\n  const [loading, setLoading] = useState(true);\n  useEffect(() => {\n    fetch("https://api.example.test/items")\n      .then((r) => r.json())\n      .then((d) => {\n        setItems(d.items);\n        setLoading(false);\n      });\n  }, []);\n  return (\n    <section className="p-4">\n      {loading && <p className="loading">Loading…</p>}\n      <ul>{items.map((it) => <li key={it.id} className="feed-item">{it.name}</li>)}</ul>\n    </section>\n  );\n}\n`,
  "blog/src/pages/Stats.tsx": `import { useEffect, useState } from "react";\n\nexport default function Stats() {\n  const [total, setTotal] = useState(0);\n  const [error, setError] = useState(false);\n  useEffect(() => {\n    async function load() {\n      try {\n        const res = await fetch("https://api.example.test/stats");\n        if (!res.ok) throw new Error("bad");\n        const data = await res.json();\n        setTotal(data.total);\n      } catch {\n        setError(true);\n      }\n    }\n    load();\n  }, []);\n  return (\n    <section className="p-4">\n      <p className="total">{\`Total: \${total}\`}</p>\n      {error && <p className="err">Failed</p>}\n    </section>\n  );\n}\n`,
};
const st = (fn, arg) => studio.evaluate(fn, arg);

const pick = (files, re) => Object.entries(files).find(([k]) => re.test(k)) ?? ["", ""];
await step("native", async () => {
  await st((files) => window.__wrenImport(files, ""), APP); await studio.waitForTimeout(1500);
  await st(() => window.__nbStudio.getState().setSheet(null));
  const out = await st(() => { const p = window.__nbStudio.getState().project; const f = (language) => Object.fromEntries(Object.entries((() => { const r = window.__wrenCodeFilesFor({ ...p, targets: { ...p.targets, language } }); if (r.error) console.log("compile error", language, r.error); return r.files; })()).map(([k, v]) => [k, typeof v === "string" ? v : ""])); return { rn: f("react-native"), swift: f("swift"), kotlin: f("kotlin") }; });
  const [hk, home] = pick(out.rn, /^app\/index\.tsx$/), [pk, post] = pick(out.rn, /^app\/blog\/\[[^\]]+\]\.tsx$/), [sk, signup] = pick(out.rn, /^app\/signup\.tsx$/);
  console.log("RN files:", Object.keys(out.rn).filter((k) => k.startsWith("app/")).join(", "));
  console.log("--- home\n" + home.slice(0, 2600));
  console.log("--- signup\n" + signup.slice(0, 2200));
  console.log("--- post\n" + post.slice(0, 1800));
  const sw = Object.entries(out.swift).filter(([k]) => /\.swift$/.test(k) && /Home|Index|Post|Signup|Item/i.test(k)).map(([k, v]) => `// ${k}\n${v}`).join("\n").slice(0, 2500);
  const kt = Object.entries(out.kotlin).filter(([k]) => /\.kt$/.test(k) && /Home|Index|Post|Signup|Item/i.test(k)).map(([k, v]) => `// ${k}\n${v}`).join("\n").slice(0, 2500);
  console.log("--- swift\n" + sw); console.log("--- kotlin\n" + kt);
  writeFileSync(`${shots}/native.json`, JSON.stringify(out));
  check("RN: home, the CMS screen + sign-up exist", hk && pk && sk, [hk, pk, sk].join(","));
  check("RN: Tailwind spacing on the post card, desktop + phone (md:p-8 / p-4)", /padding: 32/.test(home) && /padding: 16/.test(home));
  check("RN: text-3xl font-bold heading", /fontSize: 30/.test(home) && /fontWeight: "700"/.test(home));
  check("RN: the brand colour from tailwind.config", /#ff5500/i.test(home + post));
  check("RN: shadow-md as a native shadow", /boxShadow/.test(home));
  check("RN: the CMS item's title + cover are bound", /item[^\n]*title/.test(post) && /<Img src=\{String\(/.test(post), "");
  check("RN: row links open the post's screen", /follow\(String\(/.test(home));
  check("RN: the field is saved to its variable both ways", /<Input value=\{String\(state\["name"\] \?\? ""\)\} onChange=\{\(v\) => update\(\(s\) => \(\{ \.\.\.s, "name": v \}\)\)\}/.test(signup));
  check("RN: the checkbox too", /<Check value=\{!!state\["agree"\]\} onChange=/.test(signup));
  check("RN: the greeting follows the variable", /formula\(|text\(state/.test(signup));
  const untouched = await st(() => { const p = window.__nbStudio.getState().project; let n = 0; const walk = (x) => { if (x.type === "html.element" && x.style && Object.keys(x.style).some((k) => k !== "css")) n++; (x.children ?? []).forEach(walk); }; p.pages.forEach((pg) => walk(pg.root)); return n === 0 && /md\\:p-8/.test(p.site.css); });
  check("the project + its website CSS stay as imported (tokens only on the phone copy)", untouched);
  let bad = [];
  for (const [k, v] of Object.entries(out.rn)) if (/^(app|src)\/.*\.tsx?$/.test(k)) { try { esbuild.transformSync(v, { loader: k.endsWith("x") ? "tsx" : "ts" }); } catch (e) { bad.push(`${k}: ${String(e.message).split("\n")[0]}`); } }
  check("RN: every screen + runtime file parses", !bad.length, bad.join(" | "));
  check("iOS: the CMS title is bound + brand colour", /app\.formula\(\\"item\.title\\"/.test(JSON.stringify(out.swift)) && /ff5500|1\.0, green: 0\.33/i.test(JSON.stringify(out.swift)));
  const SW = JSON.stringify(out.swift), KT = JSON.stringify(out.kotlin);
  check("iOS: the field + checkbox are saved to their variables", /TextField\(\\"Your name\\", text: app\.bound\(\\"name\\"\)\)/.test(SW) && /Toggle\(isOn: app\.boundFlag\(\\"agree\\"\)\)/.test(SW));
  check("iOS: row links + Back open screens", /Button \{ app\.go\(app\.formula\(/.test(SW) && /Button \{ app\.go\(\\"\/\\"\) \}/.test(SW));
  check("Android: the field + checkbox are saved to their variables", /WBoundInput\(key = \\"name\\", placeholder = \\"Your name\\"\)/.test(KT) && /WBoundCheck\(key = \\"agree\\"\)/.test(KT));
  check("Android: row links + Back open screens", /Tap\(onClick = \{ app\.go\(app\.formula\(/.test(KT) && /Tap\(onClick = \{ app\.go\(\\"\/\\"\) \}\)/.test(KT));
  check("Android: the CMS title is bound + brand colour", /app\.formula\(\\"item\.title\\"/.test(JSON.stringify(out.kotlin)) && /FF5500/i.test(JSON.stringify(out.kotlin)));
});
check("no page errors", errors.length === 0, errors.join(" | "));
console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
await browser.close(); studioSrv.close(); process.exit(results.every(Boolean) ? 0 : 1);
