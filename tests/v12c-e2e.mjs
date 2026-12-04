// v1.2c React import, round three: /blog/:slug routes → CMS pages over a collection made from the app's data (lists over it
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
// takes children, a CSS module and an alert.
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
const walk = (n, f) => { f(n); (n.children ?? []).forEach((c) => walk(c, f)); };
const find = (root, pred) => { let hit = null; walk(root, (n) => { if (!hit && pred(n)) hit = n; }); return hit; };
const cls = (c) => (n) => (n.props?.attrs?.class ?? "").split(" ").includes(c);
const page = (p, route) => p.pages.find((x) => x.route === route);

await step("import", async () => {
  await st((files) => window.__wrenImport(files, ""), APP); await studio.waitForTimeout(1500);
  const p = await st(() => window.__nbStudio.getState().project);
  console.log("routes", p.pages.map((x) => `${x.route}${x.collection ? "*" : ""}`).join(" "));
  const col = p.data.collections.find((c) => c.name === "Posts");
  check("the posts data → a CMS collection with typed fields + its rows", !!col && col.seed.length === 2 && col.fields.map((f) => `${f.key}:${f.type}`).join(",") === "slug:text,title:text,excerpt:text,body:longText,cover:image", JSON.stringify(col?.fields));
  const post = page(p, "/blog/:slug");
  check("/blog/:slug → a CMS page over it", !!post && post.collection === col?.id && post.name === "Blog item" && post.meta?.title === "{title} | blog", JSON.stringify({ r: post?.route, c: post?.collection, n: post?.name, t: post?.meta }));
  check("post.title / post.body → the item's fields", find(post.root, cls("post-title"))?.bind?.text === "item.title" && find(post.root, cls("post-body"))?.bind?.text === "item.body", JSON.stringify(find(post.root, cls("post-title"))?.bind));
  check("src={post.cover} → an attribute binding", find(post.root, cls("cover"))?.bind?.["attr.src"] === "item.cover" && find(post.root, cls("cover"))?.bind?.["attr.alt"] === "item.title", JSON.stringify(find(post.root, cls("cover"))?.bind));
  check("the frame is around the CMS page too", !!find(post.root, cls("nav")));
  const home = page(p, "/");
  const list = find(home.root, (n) => n.type === "layout.collectionList");
  check("posts.map on another page → a collection list over the same collection", list?.props.collection === col?.id && !!find(list, cls("post-card")), JSON.stringify(list?.props));
  const link = find(list ?? { children: [] }, cls("post-link"));
  check("Link to={`/blog/${p.slug}`} → a bound href per row", link?.props.tag === "a" && link.bind?.["attr.href"] === "=concat('/blog/', item.slug)" && link.bind?.text === "item.title", JSON.stringify(link?.bind));
  const su = page(p, "/signup");
  check("value + onChange → the input saves to its variable", find(su.root, cls("name"))?.bind?.value === "state.name" && find(su.root, cls("name"))?.props.attrs.value === undefined, JSON.stringify(find(su.root, cls("name"))?.bind));
  check("checked + onChange → a checkbox bound both ways", find(su.root, cls("agree"))?.bind?.checked === "state.agree", JSON.stringify(find(su.root, cls("agree"))?.bind));
  check("disabled={!agree} → an attribute formula", find(su.root, cls("go"))?.bind?.["attr.disabled"] === "=!agree", JSON.stringify(find(su.root, cls("go"))?.bind));
  const feed = page(p, "/feed");
  const loadAct = p.logic.actions.find((a) => a.id === feed?.triggers?.[0]?.action);
  check("useEffect + fetch().then → a page-load action", feed?.triggers?.[0]?.kind === "load" && JSON.stringify(loadAct?.steps) === JSON.stringify([{ kind: "apiRequest", method: "GET", url: "https://api.example.test/items", map: [{ path: "items", key: "items" }] }, { kind: "setState", key: "loading", value: false }]), JSON.stringify(loadAct));
  const stats = page(p, "/stats");
  const sAct = p.logic.actions.find((a) => a.id === stats?.triggers?.[0]?.action);
  const req = sAct?.steps?.[0];
  check("async/await + try/catch → request, response map, on error", req?.kind === "apiRequest" && req.map?.[0]?.path === "total" && req.map[0].key === "total" && req.onError?.[0]?.kind === "setState" && req.onError[0].key === "error" && req.onError[0].value === true, JSON.stringify(sAct));
  const css = p.site?.css ?? "";
  check("Tailwind → utilities generated, theme colour included", /\.p-4 \{ padding: 1rem; \}/.test(css) && /\.text-brand \{ color: #ff5500; \}/.test(css) && /\.bg-brand \{ background-color: #ff5500; \}/.test(css) && /@media \(min-width: 768px\) \{\n  \.md\\:p-8 \{ padding: 2rem; \}/.test(css) && /\.hover\\:underline:hover/.test(css), css.slice(css.indexOf("Tailwind utilities"), css.indexOf("Tailwind utilities") + 300));
  check("…preflight in, @apply expanded, no directives left", /box-sizing: border-box/.test(css) && /\.btn \{ padding-left: 1rem; padding-right: 1rem; padding-top: 0.5rem; padding-bottom: 0.5rem; border-radius: 0.5rem; \}/.test(css) && !/@tailwind|@apply/.test(css));
  const r = p.importReport;
  check("the report: every page is layers, no code components", r.counts.code === 0 && /CMS page over posts/.test(r.items.find((i) => i.name === "Post")?.note ?? "") && /Tailwind: \d+ utility classes/.test(JSON.stringify(r.items)), JSON.stringify(r.items.filter((i) => i.outcome !== "asset").map((i) => `${i.name ?? i.path}:${i.outcome}:${i.note}`)).slice(0, 600));
});

const f = studio.frameLocator("iframe[title=Canvas]");
const txt = () => f.locator("body").innerText();
await step("it works in Preview", async () => {
  // The import report sheet opens after an import: close it first.
  for (let i = 0; i < 3 && (await studio.locator(".sheet-dim").count()); i++) { await studio.keyboard.press("Escape"); await studio.waitForTimeout(300); }
  if (await studio.locator(".sheet-dim").count()) await studio.locator(".sheet-dim").click({ position: { x: 5, y: 5 } });
  check("the import report sheet closes", (await studio.locator(".sheet-dim").count()) === 0);
  await st(() => { const s = window.__nbStudio.getState(); s.setPage(s.project.pages.find((x) => x.route === "/").id); }); await studio.waitForTimeout(400);
  await st(() => window.__nbStudio.getState().setMode("preview")); await studio.waitForTimeout(1200);
  check("the collection list shows every post", /Hello world/.test(await txt()) && /Second post/.test(await txt()) && /The first post/.test(await txt()), (await txt()).slice(0, 200));
  const pad = await f.locator(".post-card").first().evaluate((el) => getComputedStyle(el).paddingTop);
  check("Tailwind classes style the layers (md:p-8 at desktop)", pad === "32px", pad);
  check("row links point at each post", (await f.locator(".post-link").first().getAttribute("href")) === "/blog/hello-world");
  await f.locator(".post-link", { hasText: "Second post" }).click(); await studio.waitForTimeout(800);
  check("clicking a post opens its CMS page with its fields", /Short body\./.test(await txt()) && (await f.locator(".post-title").innerText()) === "Second post" && (await f.locator(".cover").getAttribute("src")) === "/img/second.jpg", (await txt()).slice(0, 200));
  await f.locator("a.to-signup").click(); await studio.waitForTimeout(800);
  check("plain links between pages work", (await f.locator("input.name").count()) === 1);
  check("the button starts disabled", await f.locator("button.go").isDisabled());
  await f.locator("input.name").fill("Ada"); await studio.waitForTimeout(300);
  check("typing writes the variable (text follows)", (await f.locator(".hello").innerText()) === "Hello Ada" && (await f.locator("input.name").inputValue()) === "Ada");
  await f.locator("input.agree").check(); await studio.waitForTimeout(300);
  check("ticking writes the boolean (Show when + disabled follow)", /Thanks!/.test(await txt()) && !(await f.locator("button.go").isDisabled()));
  await f.locator("a.to-feed").click(); await studio.waitForTimeout(1200);
  check("the page-load fetch fills the list + clears loading", (await f.locator(".feed-item").count()) === 3 && /Gamma/.test(await txt()) && !/Loading/.test(await txt()), (await txt()).slice(0, 200));
  await f.locator("a.to-stats").click(); await studio.waitForTimeout(1200);
  check("async/await version too", /Total: 42/.test(await txt()) && !/Failed/.test(await txt()), (await txt()).slice(0, 200));
  await st(() => window.__nbStudio.getState().setMode("edit"));
});

await step("export", async () => {
  const out = await st(() => window.__wrenCodeFilesFor(window.__nbStudio.getState().project));
  check("exports without errors", !out.error && !!out.files["package.json"], out.error);
  const all = Object.entries(out.files).filter(([k]) => /src\/(pages|components)\//.test(k)).map(([, v]) => v).join("\n");
  check("React: the input is controlled by its variable", /value=\{String\(state\.name \?\? ""\)\} onChange=\{\(e: \{ target: \{ value: string \} \}\) => update\(\(s\) => \(\{ \.\.\.s, "name": e\.target\.value \}\)\)\}/.test(all), (all.match(/<input[^\n]*/) ?? [""])[0].slice(0, 300));
  check("React: the checkbox + bound attributes", /checked=\{!!state\.agree\}/.test(all) && /disabled=\{!!\(formula\("!agree"/.test(all) && /href=\{String\(formula\("concat\('\/blog\/', item\.slug\)"/.test(all), [(all.match(/disabled=[^\n]{0,80}/) ?? [""])[0], (all.match(/href=\{String[^\n]{0,80}/) ?? [""])[0]].join(" | "));
  const tsx = Object.entries(out.files).filter(([k]) => /\.tsx$/.test(k));
  const esbuild2 = require("esbuild");
  let bad = "";
  for (const [k, v] of tsx) { try { esbuild2.transformSync(v, { loader: "tsx" }); } catch (e) { bad = `${k}: ${e.message.split("\n")[0]}`; break; } }
  check("every exported .tsx parses", !bad, bad);
});

await step("plain HTML export", async () => {
  const files = await st(() => window.__wrenHtmlSite(window.__nbStudio.getState().project));
  const dir = "/tmp/wren-v12c-site";
  rmSync(dir, { recursive: true, force: true });
  for (const [k, v] of Object.entries(files)) { mkdirSync(dirname(join(dir, k)), { recursive: true }); writeFileSync(join(dir, k), v); }
  check("a page per post (CMS) + the other pages", ["index.html", "blog/hello-world/index.html", "blog/second-post/index.html", "signup/index.html", "feed/index.html"].every((k) => files[k]), Object.keys(files).filter((k) => k.endsWith(".html")).join(" "));
  check("row hrefs + item fields drawn into the HTML", files["index.html"].includes('href="./blog/hello-world/"') && /Short body\./.test(files["blog/second-post/index.html"]) && files["blog/second-post/index.html"].includes('src="../../img/second.jpg"'), (files["index.html"].match(/<a[^>]*post-link[^>]*>/) ?? [""])[0]);
  const T = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript" };
  const srv = http.createServer((q, r) => { let fp = join(dir, decodeURIComponent(q.url.split("?")[0])); if (existsSync(fp) && statSync(fp).isDirectory()) fp = join(fp, "index.html"); if (!existsSync(fp)) { r.writeHead(404); return r.end(""); } r.writeHead(200, { "content-type": T[extname(fp)] ?? "application/octet-stream" }); r.end(readFileSync(fp)); }).listen(4404);
  const c = await browser.newContext({ viewport: { width: 1200, height: 800 } }); await stub(c);
  await c.route(/api\.example\.test\/items/, (r) => r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ items: [{ id: 1, name: "Alpha" }] }) }));
  const pg = await c.newPage(); pg.on("pageerror", (e) => errors.push(`site: ${e.message}`));
  await pg.goto("http://localhost:4404/signup/"); await pg.waitForTimeout(800);
  check("the button starts disabled on the site", await pg.locator("button.go").isDisabled());
  await pg.locator("input.name").fill("Lin"); await pg.waitForTimeout(300);
  check("typing writes the variable on the site", (await pg.locator(".hello").innerText()) === "Hello Lin", await pg.locator(".hello").innerText());
  await pg.locator("input.agree").check(); await pg.waitForTimeout(300);
  check("ticking enables the button + shows the rule on the site", !(await pg.locator("button.go").isDisabled()) && (await pg.locator(".thanks").isVisible()));
  await c.close(); srv.close();
});

check("no page errors", errors.length === 0, errors.slice(0, 3).join(" | "));
await browser.close(); studioSrv.close();
const failed = results.filter((x) => !x).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
