// v1.2d: import verification (original vs Wren side by side): /blog/:slug routes → CMS pages over a collection made from the app's data (lists over it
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
let v1 = null;
await step("verify", async () => {
  await st((files) => window.__wrenImport(files, ""), APP); await studio.waitForTimeout(1500);
  await st(() => window.__nbStudio.getState().setSheet(null)); await studio.waitForTimeout(200);
  const t0 = Date.now();
  v1 = await st(() => window.__wrenVerify([1280, 390]));
  console.log("verify took", Date.now() - t0, "ms; score", v1 && v1.score);
  for (const pg of v1.pages) console.log(" ", pg.path, pg.error ?? "", pg.widths.map((w) => `${w.w}: t${w.text.toFixed(2)} a${w.a11y.toFixed(2)} l${w.layout.toFixed(2)} s${w.styles.toFixed(2)} miss[${w.missing.join("|")}] extra[${w.extra.join("|")}] a11y[${w.a11yMissing.join("|")}] ${w.styleDiffs.slice(0, 3).join(" ; ")}`).join("  "), "\n    steps:", pg.steps.map((s) => `${s.ok ? "ok" : "XX"} ${s.what} (${s.detail})`).join(" | "));
  const paths = v1.pages.map((p) => p.path);
  check("every page checked (CMS items by their address)", ["/", "/blog/hello-world", "/blog/second-post", "/signup", "/feed", "/stats"].every((x) => paths.includes(x)), paths.join(","));
  check("the original code ran for every page (router + Link stand-ins)", v1.pages.every((p) => !p.error), v1.pages.map((p) => p.error).filter(Boolean).join(" / "));
  check("two widths per page", v1.pages.every((p) => p.widths.length === 2 && p.widths[0].w === 1280 && p.widths[1].w === 390));
  const home = v1.pages.find((p) => p.path === "/");
  check("home: the text matches", home.widths[0].text >= 0.95, home.widths[0].text);
  check("home: the accessibility tree matches", home.widths[0].a11y >= 0.9, home.widths[0].a11y);
  const post = v1.pages.find((p) => p.path === "/blog/hello-world");
  check("CMS page: the item's text matches the original's", post.widths[0].text >= 0.9, post.widths[0].text);
  check("links: clicking a post opens the same page in both", home.steps.some((s) => s.ok && /blog\/hello-world/.test(s.detail ?? "")), home.steps.map((s) => s.detail).join(" | "));
  const su = v1.pages.find((p) => p.path === "/signup");
  check("typing in the field does the same in both", su.steps.some((s) => s.ok && /^Type in/.test(s.what)), su.steps.map((s) => `${s.what}: ${s.detail}`).join(" | "));
  check("ticking the box does the same in both", su.steps.some((s) => s.ok && /^Tick/.test(s.what)), su.steps.map((s) => `${s.what}: ${s.detail}`).join(" | "));
  const feed = v1.pages.find((p) => p.path === "/feed");
  check("page-load data: the fetched list matches", feed.widths[0].text >= 0.95, `${feed.widths[0].text} miss ${feed.widths[0].missing}`);
  check("an overall score", v1.score > 0.7 && v1.score <= 1, v1.score);
  const kept = await st(() => window.__nbStudio.getState().project.importReport.verify);
  check("kept in the import report", kept && kept.score === v1.score);
});
await step("catches a difference", async () => {
  // Change Wren's home heading: the check has to notice.
  await st(() => {
    const s = window.__nbStudio.getState();
    s.commit((p) => { const walk = (n) => ({ ...n, props: typeof n.props.text === "string" && /latest|blog|posts/i.test(n.props.text) && n.props.tag && /^h[1-3]$/.test(n.props.tag) ? { ...n.props, text: "Totally different words" } : n.props, ...(n.children ? { children: n.children.map(walk) } : {}) }); return { ...p, pages: p.pages.map((pg, i) => (i === 0 ? { ...pg, root: walk(pg.root) } : pg)) }; });
  });
  const v2 = await st(() => window.__wrenVerify([1280]));
  const h1 = v1.pages.find((p) => p.path === "/").widths[0], h2 = v2.pages.find((p) => p.path === "/").widths[0];
  check("an edited heading lowers the match + is named", h2.text < h1.text && h2.extra.includes("totally"), `${h1.text} → ${h2.text}; missing ${h2.missing} extra ${h2.extra}`);
});
await step("the sheet", async () => {
  await st(() => window.__nbStudio.getState().setSheet("import")); await studio.waitForTimeout(400);
  const btn = studio.locator(".import-report__head button");
  check("the import report offers the check with its score", /Matches the original: \d+%/.test(await btn.innerText()), await btn.innerText());
  await btn.click(); await studio.waitForTimeout(400);
  check("the check sheet lists the pages", (await studio.locator(".verify__pages > li").count()) >= 6);
  await studio.locator(".verify__row").first().click(); await studio.waitForTimeout(200);
  check("a page opens to its details", await studio.locator(".verify__detail").isVisible());
  await studio.screenshot({ path: `${shots}/verify-sheet.png` });
  // Run it from the sheet: both frames show side by side while it works.
  await studio.locator(".verify__top button", { hasText: /Check again/ }).click(); await studio.waitForTimeout(2500);
  check("running: original + Wren side by side", (await studio.locator(".verify__stage iframe").count()) === 2 && await studio.locator(".verify__stage").isVisible());
  await studio.screenshot({ path: `${shots}/verify-running.png` });
  await studio.locator(".verify__top button", { hasText: "Stop" }).click();
  await studio.waitForSelector(".verify__score", { timeout: 60000 });
  check("stopping finishes with a result", await studio.locator(".verify__score").isVisible());
});
check("no page errors", errors.length === 0, errors.join(" | "));
console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
await browser.close(); studioSrv.close(); process.exit(results.every(Boolean) ? 0 : 1);
