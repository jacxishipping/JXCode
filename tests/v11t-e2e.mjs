// v1.1t framework round two: Vue / Svelte / Angular pages written in the framework's own syntax where they change.
// A project with a counter variable, a formula text, a Show when badge, a repeater over a list variable (row text +
// a per-row Show when + an empty state) and a CMS collection list with row links. Checks each framework's syntax,
// type-checks the code + every template expression (against stubs), then runs the Vue page through a tiny
// interpreter of exactly the constructs Wren writes (v-if / v-for / {{ }} / :attr) wired to the real runtime:
// clicking the button re-renders the text + badge, clearing the list shows the empty state.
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
const STUDIO = 4391, SMOKE = 4392;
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
await studio.evaluate(() => {
  const s = window.__nbStudio.getState();
  s.commit((p) => {
    const home = p.pages.find((x) => x.route === "/");
    const t = (id, type, props, extra = {}) => ({ id, type, props, ...extra });
    const sec = t("t_sec", "layout.stack", {}, { children: [
      t("t_btn", "element.button", { label: "Add one", variant: "primary", size: "md", onClick: "t_inc" }),
      t("t_txt", "element.text", { text: "Clicked 0 times" }, { bind: { text: "=concat('Clicked ', count, ' times')" } }),
      t("t_badge", "element.badge", { text: "Over two!" }, { visibleIf: [{ source: "state.count", op: "gt", value: "2" }] }),
      t("t_rep", "layout.repeat", { emptyText: "Nothing to do" }, { bind: { source: "state.todos" }, children: [
        t("t_row", "element.text", { text: "" }, { bind: { text: "item.title" } }),
        t("t_done", "element.badge", { text: "done" }, { visibleIf: [{ source: "item.done", op: "isTrue" }] }),
      ] }),
      t("t_clear", "element.button", { label: "Clear list", variant: "outline", size: "md", onClick: "t_empty" }),
      t("t_list", "layout.collectionList", { collection: "posts" }, { children: [t("t_card", "layout.card", { to: "/posts/:slug" }, { children: [t("t_ct", "element.heading", { text: "", level: 3 }, { bind: { text: "item.name" } })] })] }),
    ] });
    home.root = { ...home.root, children: [sec, ...(home.root.children ?? [])] };
    return {
      ...p,
      logic: { ...p.logic,
        state: [...p.logic.state, { key: "count", type: "number", initial: 0 }, { key: "todos", type: "list", initial: [{ title: "Write brief", done: true }, { title: "Pick fonts", done: false }] }],
        actions: [...p.logic.actions, { id: "t_inc", name: "Add one", steps: [{ kind: "increment", key: "count", by: 1 }] }, { id: "t_empty", name: "Clear list", steps: [{ kind: "setState", key: "todos", value: [] }] }] },
      data: { ...p.data, collections: [...p.data.collections, { id: "posts", name: "Posts", fields: [{ key: "name", label: "Name", type: "text" }, { key: "slug", label: "Slug", type: "slug", from: "name" }], seed: [{ id: "a", name: "First post", slug: "first" }, { id: "b", name: "Second post", slug: "second" }] }] },
    };
  });
  window.__nbStudio.getState().newCmsPage("posts");
});
await studio.waitForTimeout(500);

const base = "/tmp/wren-v11t"; rmSync(base, { recursive: true, force: true });
const write = (dir, files) => { for (const [k, v] of Object.entries(files)) { mkdirSync(dirname(join(dir, k)), { recursive: true }); writeFileSync(join(dir, k), v); } };
const PAGE = { vue: "src/pages/Home.vue", svelte: "src/pages/Home.svelte", angular: "src/app/pages/home.component.html" };
const USE = { vue: "src/wren/use", svelte: "src/wren/use.svelte", angular: "src/app/wren/use" };
const sites = {};
for (const fw of ["vue", "svelte", "angular"]) {
  await step(`${fw} files`, async () => {
    const files = await studio.evaluate((f) => window.__wrenFrameworkSite(window.__nbStudio.getState().project, f), fw);
    sites[fw] = files; write(join(base, fw), files);
    const page = files[PAGE[fw]];
    const has = (s) => page.includes(s);
    const want = {
      vue: [`<template v-if="w.show('t_badge')">`, `{{ w.value('t_txt', 'text') }}`, `<template v-for="(item, i) in w.rows('t_rep')" :key="i">`, `{{ w.value('t_row', 'text', item, i) }}`, `<template v-if="w.show('t_done', item, i)">`, `<template v-if="!w.rows('t_rep').length">`, `:href="w.route('/posts/:slug', item)"`, `{{ w.value('t_ct', 'text', item, i) }}`],
      svelte: [`{#if w.show('t_badge')}`, `{w.value('t_txt', 'text')}`, `{#each w.rows('t_rep') as item, i}`, `{w.value('t_row', 'text', item, i)}`, `{#if w.show('t_done', item, i)}`, `{#if !w.rows('t_rep').length}`, `href={w.route('/posts/:slug', item)}`, `{w.value('t_ct', 'text', item, i)}`, `{/each}`],
      angular: [`@if (w.show('t_badge')) {`, `{{ w.value('t_txt', 'text') }}`, `@for (item of w.rows('t_rep'); track $index; let i = $index) {`, `{{ w.value('t_row', 'text', item, i) }}`, `@if (w.show('t_done', item, i)) {`, `@if (!w.rows('t_rep').length) {`, `[attr.href]="w.route('/posts/:slug', item)"`, `{{ w.value('t_ct', 'text', item, i) }}`],
    }[fw];
    const missing = want.filter((s) => !has(s));
    check(`${fw}: Show when, live values, loops + row links in ${fw}'s syntax`, missing.length === 0, missing.join(" | "));
    check(`${fw}: drawn values are gone where the framework shows them`, !has("Clicked 0 times") && !has("Pick fonts") && !has("Second post"));
    check(`${fw}: bound layers marked for the runtime to leave alone`, (page.match(/ data-wn/g) ?? []).length >= 3);
    check(`${fw}: one row drawn as the template, not every row`, (page.match(/data-wid="t_row"/g) ?? []).length === 1 && (page.match(/data-wid="t_ct"/g) ?? []).length === 1 && !has("<wren-row") && !has("data-each="));
    check(`${fw}: helpers re-render on change`, { vue: /ref\(0\)[\s\S]*onChange\(\(\) => \{ tick\.value\+\+; \}\)/, svelte: /\$state\(0\)[\s\S]*onChange\(\(\) => \{ tick\+\+; \}\)/, angular: /signal\(0\)[\s\S]*tick\.update/ }[fw].test(files[`${USE[fw]}.ts`]));
    const pages = files[fw === "angular" ? "src/app/wren/pages.ts" : "src/wren/pages.ts"];
    check(`${fw}: the list's rows + specs ship with the pages`, /"t_list"[\s\S]*"rows"[\s\S]*"First post"/.test(pages) && /export const NODES/.test(pages));
    const notes = await studio.evaluate((f) => window.__lastFrameworkNotes?.[f] ?? null, fw);
    if (notes) check(`${fw}: notes count what went native`, notes.some((n) => /Show when rule/.test(n) && /list/.test(n)), notes.join(" | "));
  });
}

// Type-check: the code + every expression the templates use, against the framework stubs.
function typecheck(dir, fw, files) {
  const tc = join(dir, ".tc"); mkdirSync(tc, { recursive: true });
  writeFileSync(join(dir, "tests-stubs.d.ts"), readFileSync(join(ROOT, "tests/fw-stubs/stubs.d.ts")));
  const include = ["../tests-stubs.d.ts"];
  for (const k of Object.keys(files)) if (k.endsWith(".ts") && !k.endsWith(".d.ts") && !k.startsWith("vite.config") && !/routes\.ts$|main\.ts$|router\.ts$|app\.(routes|config|component)\.ts$|pages\/.*\.ts$/.test(k)) include.push(`../${k}`);
  const tpls = Object.entries(files).filter(([k]) => k.endsWith(".vue") || k.endsWith(".svelte") || k.endsWith(".component.html"));
  const exprs = new Set();
  for (const [, v] of tpls) for (const m of v.matchAll(/!?w\.(?:show|value|rows|route)\((?:[^()]|\([^()]*\))*\)(?:\.length)?/g)) exprs.add(m[0]);
  const use = `../${USE[fw]}`;
  writeFileSync(join(dir, "exprs.check.ts"), `import { w } from "./${USE[fw]}";\ndeclare const item: unknown;\ndeclare const i: number;\n${[...exprs].map((e, n) => `export const e${n} = ${e};`).join("\n")}\n`);
  include.push("../exprs.check.ts");
  writeFileSync(join(tc, "tsconfig.json"), JSON.stringify({ compilerOptions: { target: "ES2022", module: "ESNext", moduleResolution: "bundler", strict: true, noEmit: true, skipLibCheck: true, experimentalDecorators: true, lib: ["ES2022", "DOM", "DOM.Iterable"], types: [] }, files: include }));
  const r = spawnSync(process.execPath, ["/opt/sd-artifact/node_modules/typescript/bin/tsc", "-p", tc], { encoding: "utf8" });
  return { out: (r.stdout + r.stderr).trim(), n: exprs.size, use };
}
for (const fw of ["vue", "svelte", "angular"]) {
  await step(`${fw} types`, async () => {
    const { out, n } = typecheck(join(base, fw), fw, sites[fw]);
    check(`${fw}: helpers + ${n} template expressions type-check`, out === "" && n >= 8, out.split("\n").slice(0, 3).join(" | "));
  });
}

// The Vue page under a tiny interpreter of the constructs Wren writes, on the real runtime + engine.
await step("vue page runs", async () => {
  const dir = join(base, "vue");
  const tplSrc = sites.vue[PAGE.vue].split("<script")[0].replace(/^<template>\s*/, "").replace(/\s*<\/template>\s*$/, "");
  writeFileSync(join(dir, "mini-entry.ts"), `import { wren } from "./src/wren/app";
import { w } from "./src/wren/use";
import { PAGES } from "./src/wren/pages";
const TPL = ${JSON.stringify(tplSrc)};
// Evaluates Wren's template expressions with w, item + i in scope.
const ev = (e: string, sc: Record<string, unknown>) => new Function("w", "item", "i", \`return (\${e});\`)(w, sc.item, sc.i);
function render(node: Node, sc: Record<string, unknown>, out: Node) {
  if (node.nodeType === 3) { out.appendChild(document.createTextNode((node.textContent ?? "").replace(/\\{\\{ ([\\s\\S]*?) \\}\\}/g, (_m, e) => String(ev(e, sc))))); return; }
  if (node.nodeType !== 1) return;
  const el = node as Element;
  if (el.localName === "template") {
    const content = (el as HTMLTemplateElement).content;
    const vif = el.getAttribute("v-if"), vfor = el.getAttribute("v-for");
    if (vif !== null) { if (ev(vif, sc)) content.childNodes.forEach((c) => render(c, sc, out)); return; }
    if (vfor !== null) { const m = /^\\(item, i\\) in (.+)$/.exec(vfor)!; (ev(m[1]!, sc) as unknown[]).forEach((item, i) => content.childNodes.forEach((c) => render(c, { ...sc, item, i }, out))); return; }
  }
  const copy = document.createElement(el.localName);
  for (const a of Array.from(el.attributes)) { if (a.name.startsWith(":")) { if (a.name !== ":key") copy.setAttribute(a.name.slice(1), String(ev(a.value, sc))); } else copy.setAttribute(a.name, a.value); }
  el.childNodes.forEach((c) => render(c, sc, copy));
  out.appendChild(copy);
}
const holder = document.createElement("template"); holder.innerHTML = TPL;
const host = document.getElementById("page")!;
function draw() { host.textContent = ""; holder.content.childNodes.forEach((c) => render(c, {}, host)); (window as any).__draws = ((window as any).__draws ?? 0) + 1; }
draw();
// Like a framework: a change re-renders the template; the page stays mounted (clicks are delegated).
let drawing = false;
wren.onChange(() => { if (drawing) return; drawing = true; try { draw(); } finally { drawing = false; } });
wren.mount(host, PAGES["/"]!);
`);
  // vue → a stand-in ref (the interpreter redraws on every change itself); the router + .vue files stay out.
  writeFileSync(join(dir, "vue-shim.ts"), "export const ref = <T>(value: T) => ({ value });\n");
  await esbuild.build({ entryPoints: [join(dir, "mini-entry.ts")], bundle: true, outfile: join(dir, "mini.js"), format: "esm", logLevel: "error", alias: { vue: join(dir, "vue-shim.ts") }, external: ["vue-router", "*.vue", "../router"] });
  writeFileSync(join(dir, "mini.html"), `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="/src/styles.css"><script src="/public/wren-logic.js"></script></head><body><div id="page"></div><script type="module" src="/mini.js"></script></body></html>`);
  const types = { ".js": "text/javascript", ".css": "text/css", ".html": "text/html" };
  const srv = http.createServer((q, r) => { const f = join(dir, decodeURIComponent(q.url.split("?")[0])); try { const b = readFileSync(f); r.writeHead(200, { "content-type": types[extname(f)] ?? "application/octet-stream" }); r.end(b); } catch { r.writeHead(404); r.end(); } }).listen(SMOKE);
  const c = await browser.newContext({ viewport: { width: 1440, height: 900 } }); await stub(c);
  const p = await c.newPage(); p.on("pageerror", (e) => errors.push(`mini: ${e.message}`));
  await p.goto(`http://localhost:${SMOKE}/mini.html`); await p.waitForTimeout(1200);
  const txt = () => p.evaluate(() => document.querySelector("[data-wid=t_txt]")?.textContent?.trim());
  const badge = () => p.locator("text=Over two!").count();
  check("starts: formula text from the engine, badge hidden", (await txt()) === "Clicked 0 times" && (await badge()) === 0, await txt());
  const rows = await p.evaluate(() => [...document.querySelectorAll("[data-wid=t_row]")].map((e) => e.textContent?.trim()));
  check("list rows from the list variable, per-row Show when", rows.join(",") === "Write brief,Pick fonts" && (await p.locator("text=done").count()) === 1, rows.join(","));
  const links = await p.evaluate(() => [...document.querySelectorAll("a[data-route]") ].length + "|" + [...document.querySelectorAll("a")].filter((a) => /\/posts\//.test(a.getAttribute("href") ?? "")).map((a) => a.getAttribute("href") + "=" + a.textContent?.trim()).join(","));
  check("CMS rows with their own links + names", links.endsWith("/posts/first=First post,/posts/second=Second post") && links.startsWith("0|"), links);
  for (let k = 0; k < 3; k++) { await p.locator("button", { hasText: "Add one" }).click(); await p.waitForTimeout(150); }
  check("clicks re-render the text + show the badge", (await txt()) === "Clicked 3 times" && (await badge()) === 1, await txt());
  await p.locator("button", { hasText: "Clear list" }).click(); await p.waitForTimeout(200);
  check("clearing the list shows its empty state", (await p.locator("[data-wid=t_row]").count()) === 0 && (await p.locator("text=Nothing to do").count()) === 1);
  await p.screenshot({ path: `${shots}/vue-mini.png` });
  await c.close(); srv.close();
});

check("no page errors", errors.length === 0, errors.slice(0, 3).join(" | "));
await browser.close(); studioSrv.close();
const failed = results.filter((x) => !x).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
