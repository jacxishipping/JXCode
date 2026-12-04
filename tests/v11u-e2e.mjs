// v1.1u framework round three: project components become Vue / Svelte / Angular components with props.
// A "Feature card" component (image, heading, text, a button running an action, a link; props title, body, photo,
// link) used three ways on the home page: plain values, a title bound to a formula + marked active, and inside a
// repeater with title + body from the row. A "Banner" with a show/hide prop doesn't qualify and stays as drawn.
// Checks the component files + the copies' tags per framework, type-checks, then runs the Vue page (components
// included) through a tiny interpreter on the real runtime: values, per-row props, the inner button's action and
// the live title all work.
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
const STUDIO = 4393, SMOKE = 4394;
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
    const card = {
      id: "fcard", name: "Feature card", variants: [],
      root: t("fc_root", "layout.stack", {}, { children: [
        t("fc_img", "element.image", { src: "https://picsum.photos/seed/wren/400/240", alt: "" }),
        t("fc_title", "element.heading", { text: "Default title", level: 3 }),
        t("fc_body", "element.text", { text: "Default body" }),
        t("fc_btn", "element.button", { label: "Say hi", variant: "primary", size: "md", onClick: "u_inc" }),
        t("fc_link", "element.link", { label: "Read more", to: "/" }),
      ] }),
      props: [
        { key: "title", label: "Title", type: "text", targets: [{ nodeId: "fc_title", kind: "prop", path: "text" }] },
        { key: "body", label: "Body", type: "text", targets: [{ nodeId: "fc_body", kind: "prop", path: "text" }] },
        { key: "photo", label: "Photo", type: "image", targets: [{ nodeId: "fc_img", kind: "prop", path: "src" }] },
        { key: "link", label: "Link", type: "link", targets: [{ nodeId: "fc_link", kind: "prop", path: "to" }] },
      ],
    };
    const banner = {
      id: "banner", name: "Banner", variants: [],
      root: t("bn_root", "layout.stack", {}, { children: [t("bn_txt", "element.text", { text: "Banner text here" })] }),
      props: [{ key: "show", label: "Show", type: "boolean", default: true, targets: [{ nodeId: "bn_txt", kind: "visible", path: "" }] }],
    };
    const sec = t("u_sec", "layout.stack", {}, { children: [
      t("u_count", "element.text", { text: "" }, { bind: { text: "=concat('Hi count ', count)" } }),
      t("u_c1", "component.instance", { component: "fcard", values: { title: "Fast", body: "Ships in a day", link: "/work" } }),
      t("u_c2", "component.instance", { component: "fcard", active: true, values: { title: "Live", body: "Second card" } }, { bind: { "values.title": "=concat('Count ', count)" } }),
      t("u_rep", "layout.repeat", { emptyText: "No features" }, { bind: { source: "state.features" }, children: [
        t("u_ci", "component.instance", { component: "fcard", values: { link: "/studio" } }, { bind: { "values.title": "item.name", "values.body": "item.blurb" } }),
      ] }),
      t("u_bn", "component.instance", { component: "banner", values: {} }),
    ] });
    home.root = { ...home.root, children: [sec, ...(home.root.children ?? [])] };
    return {
      ...p,
      components: [...(p.components ?? []), card, banner],
      logic: { ...p.logic,
        state: [...p.logic.state, { key: "count", type: "number", initial: 0 }, { key: "features", type: "list", initial: [{ name: "Alpha", blurb: "First row" }, { name: "Beta", blurb: "Second row" }] }],
        actions: [...p.logic.actions, { id: "u_inc", name: "Say hi", steps: [{ kind: "increment", key: "count", by: 1 }] }] },
    };
  });
});
await studio.waitForTimeout(500);

const base = "/tmp/wren-v11u"; rmSync(base, { recursive: true, force: true });
const write = (dir, files) => { for (const [k, v] of Object.entries(files)) { mkdirSync(dirname(join(dir, k)), { recursive: true }); writeFileSync(join(dir, k), v); } };
const PAGE = { vue: "src/pages/Home.vue", svelte: "src/pages/Home.svelte", angular: "src/app/pages/home.component.html" };
const COMP = { vue: "src/components/FeatureCard.vue", svelte: "src/components/FeatureCard.svelte", angular: "src/app/components/feature-card.component.html" };
const USE = { vue: "src/wren/use", svelte: "src/wren/use.svelte", angular: "src/app/wren/use" };
const sites = {};
for (const fw of ["vue", "svelte", "angular"]) {
  await step(`${fw} files`, async () => {
    const files = await studio.evaluate((f) => window.__wrenFrameworkSite(window.__nbStudio.getState().project, f), fw);
    sites[fw] = files; write(join(base, fw), files);
    const page = files[PAGE[fw]], comp = files[COMP[fw]] ?? "";
    check(`${fw}: the component has its own file`, !!files[COMP[fw]], Object.keys(files).filter((k) => /component/i.test(k)).join(","));
    const wantC = {
      vue: ["{{ title }}", "{{ body }}", `:src="photo"`, `:href="link"`],
      svelte: ["{title}", "{body}", "src={photo}", "href={link}", "{...rest}", "{cls}"],
      angular: ["{{ title }}", "{{ body }}", `[attr.src]="photo"`, `[attr.href]="link"`, `[class]="cls"`],
    }[fw];
    const missC = wantC.filter((x) => !comp.includes(x));
    check(`${fw}: props go where the master shows them`, missC.length === 0, missC.join(" | ") + " :: " + comp.slice(0, 300));
    const markup = fw === "vue" ? comp.split("<script")[0] : fw === "svelte" ? comp.split("</script>").pop() : comp;
    check(`${fw}: the component keeps the master's look + its button's action`, /c-fcard/.test(markup) && /data-wid="fc_btn"/.test(markup) && !markup.includes("Default title") && !comp.includes("xWrenProp"), markup.slice(0, 200));
    const decl = fw === "vue" ? files[COMP.vue] : fw === "svelte" ? files[COMP.svelte] : files["src/app/components/feature-card.component.ts"];
    check(`${fw}: defaults are the master's own values`, /"Default title"/.test(decl) && /"Default body"/.test(decl) && /picsum/.test(decl), decl.slice(-500));
    const wantP = {
      vue: [`<FeatureCard title="Fast" body="Ships in a day"`, `link="/work"`, `:title="w.value('u_c2', 'values.title')"`, `data-active="true"`, `:title="w.value('u_ci', 'values.title', item, i)"`, `:body="w.value('u_ci', 'values.body', item, i)"`, `import FeatureCard from "../components/FeatureCard.vue";`],
      svelte: [`<FeatureCard title="Fast" body="Ships in a day"`, `title={w.value('u_c2', 'values.title')}`, `data-active="true"`, `title={w.value('u_ci', 'values.title', item, i)}`, `body={w.value('u_ci', 'values.body', item, i)}`, `import FeatureCard from "../components/FeatureCard.svelte";`],
      angular: [`<wren-feature-card title="Fast" body="Ships in a day"`, `[title]="w.value('u_c2', 'values.title')"`, `[attrs]="{ 'data-active': 'true' }"`, `[title]="w.value('u_ci', 'values.title', item, i)"`, `[body]="w.value('u_ci', 'values.body', item, i)"`, `></wren-feature-card>`],
    }[fw];
    const all = page + (fw === "angular" ? files["src/app/pages/home.component.ts"] : "");
    const missP = wantP.filter((x) => !all.includes(x));
    check(`${fw}: copies are component tags with their props (per row in the list)`, missP.length === 0, missP.join(" | "));
    if (fw === "angular") check("angular: the page imports the component", /imports: \[FeatureCardComponent\]/.test(files["src/app/pages/home.component.ts"]) && /@Input\(\) title = "Default title";/.test(files["src/app/components/feature-card.component.ts"]));
    check(`${fw}: the copies' drawn markup is gone from the page`, !page.includes("Ships in a day</p>") && !page.includes('data-wid="fc_btn"') && !page.includes("Alpha") && !page.includes("wren-c"));
    check(`${fw}: a component with a show/hide prop stays as drawn`, page.includes("Banner text here") && !Object.keys(files).some((k) => /Banner|banner\.component/.test(k)));
    const pages = files[fw === "angular" ? "src/app/wren/pages.ts" : "src/wren/pages.ts"];
    check(`${fw}: the component's layers ship for the runtime`, /export const PARTS/.test(pages) && /"fc_btn"/.test(pages.split("export const NODES")[0]) && /Object\.assign\(\{\}, PARTS,/.test(pages));
    const notes = await studio.evaluate((f) => window.__lastFrameworkNotes?.[f] ?? null, fw);
    if (notes) check(`${fw}: notes say what became a component`, notes.some((n) => /1 component written as/.test(n) && /3 copies/.test(n)), notes.join(" | "));
    check(`${fw}: README mentions the components`, /Your components/.test(files["README.md"]));
  });
}

function typecheck(dir, fw, files) {
  const tc = join(dir, ".tc"); mkdirSync(tc, { recursive: true });
  writeFileSync(join(dir, "tests-stubs.d.ts"), readFileSync(join(ROOT, "tests/fw-stubs/stubs.d.ts")));
  const include = ["../tests-stubs.d.ts"];
  for (const k of Object.keys(files)) if (k.endsWith(".ts") && !k.endsWith(".d.ts") && !k.startsWith("vite.config") && !/routes\.ts$|main\.ts$|router\.ts$|app\.(routes|config|component)\.ts$|pages\/.*\.ts$/.test(k)) include.push(`../${k}`);
  const tpls = Object.entries(files).filter(([k]) => k.endsWith(".vue") || k.endsWith(".svelte") || k.endsWith(".component.html"));
  const exprs = new Set();
  for (const [, v] of tpls) for (const m of v.matchAll(/!?w\.(?:show|value|rows|route)\((?:[^()]|\([^()]*\))*\)(?:\.length)?/g)) exprs.add(m[0]);
  writeFileSync(join(dir, "exprs.check.ts"), `import { w } from "./${USE[fw]}";\ndeclare const item: unknown;\ndeclare const i: number;\n${[...exprs].map((e, n) => `export const e${n}: string | boolean | number | unknown[] = ${e};`).join("\n")}\n`);
  include.push("../exprs.check.ts");
  writeFileSync(join(tc, "tsconfig.json"), JSON.stringify({ compilerOptions: { target: "ES2022", module: "ESNext", moduleResolution: "bundler", strict: true, noEmit: true, skipLibCheck: true, experimentalDecorators: true, lib: ["ES2022", "DOM", "DOM.Iterable"], types: [] }, files: include }));
  const r = spawnSync(process.execPath, ["/opt/sd-artifact/node_modules/typescript/bin/tsc", "-p", tc], { encoding: "utf8" });
  return { out: (r.stdout + r.stderr).trim(), n: exprs.size, include };
}
for (const fw of ["vue", "svelte", "angular"]) {
  await step(`${fw} types`, async () => {
    const { out, n, include } = typecheck(join(base, fw), fw, sites[fw]);
    check(`${fw}: code + ${n} template expressions type-check${fw === "angular" ? " (component class included)" : ""}`, out === "" && n >= 4 && (fw !== "angular" || include.some((x) => /feature-card\.component\.ts/.test(x))), out.split("\n").slice(0, 3).join(" | "));
  });
}

await step("vue page with components runs", async () => {
  const dir = join(base, "vue");
  const tplOf = (src) => src.split("<script")[0].replace(/^\s*<template>\s*/, "").replace(/\s*<\/template>\s*$/, "");
  const comps = {};
  for (const [k, v] of Object.entries(sites.vue)) if (k.startsWith("src/components/") && k.endsWith(".vue")) {
    const name = k.slice(15, -4);
    const defaults = {};
    const m = /withDefaults\(defineProps<\{([^}]*)\}>\(\), \{ ([\s\S]*?) \}\);/.exec(v);
    if (m) for (const kv of m[2].matchAll(/(\w+): ("(?:[^"\\]|\\.)*")/g)) defaults[kv[1]] = JSON.parse(kv[2]);
    comps[name.toLowerCase()] = { tpl: tplOf(v), defaults };
  }
  // HTML can't self-close a custom tag: open + close it for the interpreter's parser.
  const selfClose = (s) => s.replace(/<([A-Z][A-Za-z0-9]*)((?:\s+[^\s=>]+(?:="[^"]*")?)*)\s*\/>/g, "<$1$2></$1>");
  const page = selfClose(tplOf(sites.vue[PAGE.vue]));
  for (const c of Object.values(comps)) c.tpl = selfClose(c.tpl);
  writeFileSync(join(dir, "mini-entry.ts"), `import { wren } from "./src/wren/app";
import { w } from "./src/wren/use";
import { PAGES } from "./src/wren/pages";
const TPL = ${JSON.stringify(page)};
const COMPS: Record<string, { tpl: string; defaults: Record<string, string> }> = ${JSON.stringify(comps)};
// Evaluates template expressions with w, item, i + the component's props in scope (sloppy mode, so \`with\` works).
const ev = (e: string, sc: Record<string, any>) => new Function("w", "item", "i", "$p", \`with ($p) { return (\${e}); }\`)(w, sc.item, sc.i, sc.props ?? {});
const holders: Record<string, HTMLTemplateElement> = {};
const holder = (src: string) => { if (!holders[src]) { const t = document.createElement("template"); t.innerHTML = src; holders[src] = t; } return holders[src]!; };
function render(node: Node, sc: Record<string, any>, out: Node, fall?: Record<string, string>) {
  if (node.nodeType === 3) { out.appendChild(document.createTextNode((node.textContent ?? "").replace(/\\{\\{ ([\\s\\S]*?) \\}\\}/g, (_m, e) => String(ev(e, sc))))); return; }
  if (node.nodeType !== 1) return;
  const el = node as Element;
  if (el.localName === "template") {
    const content = (el as HTMLTemplateElement).content;
    const vif = el.getAttribute("v-if"), vfor = el.getAttribute("v-for");
    if (vif !== null) { if (ev(vif, sc)) content.childNodes.forEach((c) => render(c, sc, out)); return; }
    if (vfor !== null) { const m = /^\\(item, i\\) in (.+)$/.exec(vfor)!; (ev(m[1]!, sc) as unknown[]).forEach((item, i) => content.childNodes.forEach((c) => render(c, { ...sc, item, i }, out))); return; }
  }
  const comp = COMPS[el.localName];
  if (comp) {
    // A component: its props from literal + bound attributes (defaults otherwise), the rest falls through to its root.
    const props: Record<string, string> = { ...comp.defaults }; const through: Record<string, string> = {};
    for (const a of Array.from(el.attributes)) {
      const bound = a.name.startsWith(":"), name = bound ? a.name.slice(1) : a.name;
      const v = bound ? String(ev(a.value, sc)) : a.value;
      if (name in comp.defaults) props[name] = v; else through[name] = v;
    }
    const root = holder(comp.tpl).content.firstElementChild!;
    render(root, { props }, out, through);
    return;
  }
  const copy = document.createElement(el.localName);
  for (const a of Array.from(el.attributes)) { if (a.name.startsWith(":")) { if (a.name !== ":key") copy.setAttribute(a.name.slice(1), String(ev(a.value, sc))); } else copy.setAttribute(a.name, a.value); }
  if (fall) for (const [k, v] of Object.entries(fall)) { if (k === "class") copy.setAttribute("class", ((copy.getAttribute("class") ?? "") + " " + v).trim()); else copy.setAttribute(k, v); }
  el.childNodes.forEach((c) => render(c, sc, copy));
  out.appendChild(copy);
}
const host = document.getElementById("page")!;
function draw() { host.textContent = ""; holder(TPL).content.childNodes.forEach((c) => render(c, {}, host)); }
draw();
let drawing = false;
wren.onChange(() => { if (drawing) return; drawing = true; try { draw(); } finally { drawing = false; } });
wren.mount(host, PAGES["/"]!);
`);
  writeFileSync(join(dir, "vue-shim.ts"), "export const ref = <T>(value: T) => ({ value });\n");
  await esbuild.build({ entryPoints: [join(dir, "mini-entry.ts")], bundle: true, outfile: join(dir, "mini.js"), format: "iife", logLevel: "error", alias: { vue: join(dir, "vue-shim.ts") }, external: ["vue-router", "*.vue", "../router"] });
  writeFileSync(join(dir, "mini.html"), `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="/src/styles.css"><script src="/public/wren-logic.js"></script></head><body><div id="page"></div><script src="/mini.js"></script></body></html>`);
  const types = { ".js": "text/javascript", ".css": "text/css", ".html": "text/html" };
  const srv = http.createServer((q, r) => { const f = join(dir, decodeURIComponent(q.url.split("?")[0])); try { const b = readFileSync(f); r.writeHead(200, { "content-type": types[extname(f)] ?? "application/octet-stream" }); r.end(b); } catch { r.writeHead(404); r.end(); } }).listen(SMOKE);
  const c = await browser.newContext({ viewport: { width: 1440, height: 900 } }); await stub(c);
  const p = await c.newPage(); p.on("pageerror", (e) => errors.push(`mini: ${e.message}`));
  await p.goto(`http://localhost:${SMOKE}/mini.html`); await p.waitForTimeout(1200);
  const cards = () => p.evaluate(() => [...document.querySelectorAll(".c-fcard")].map((c) => ({ title: c.querySelector("h3")?.textContent?.trim(), body: c.querySelector("p")?.textContent?.trim(), href: c.querySelector("a")?.getAttribute("href"), src: c.querySelector("img")?.getAttribute("src"), active: c.getAttribute("data-active") })));
  const k0 = await cards();
  check("four cards drawn from one component", k0.length === 4, JSON.stringify(k0));
  check("plain copy: its own values, the default photo", k0[0]?.title === "Fast" && k0[0]?.body === "Ships in a day" && k0[0]?.href === "/work" && /picsum/.test(k0[0]?.src ?? ""), JSON.stringify(k0[0]));
  check("formula copy: live title + its active flag on the root", k0[1]?.title === "Count 0" && k0[1]?.body === "Second card" && k0[1]?.active === "true" && k0[1]?.href === "/", JSON.stringify(k0[1]));
  check("list copies: props from each row", k0[2]?.title === "Alpha" && k0[2]?.body === "First row" && k0[3]?.title === "Beta" && k0[3]?.body === "Second row" && k0[3]?.href === "/studio", JSON.stringify(k0.slice(2)));
  for (let n = 0; n < 2; n++) { await p.locator(".c-fcard button", { hasText: "Say hi" }).first().click(); await p.waitForTimeout(150); }
  const k1 = await cards();
  const cnt = await p.evaluate(() => document.querySelector("[data-wid=u_count]")?.textContent?.trim());
  check("the button inside the component runs its action; the live title follows", cnt === "Hi count 2" && k1[1]?.title === "Count 2", `${cnt} / ${k1[1]?.title}`);
  check("the banner stays drawn", (await p.locator("text=Banner text here").count()) === 1);
  await p.screenshot({ path: `${shots}/vue-components.png` });
  await c.close(); srv.close();
});

check("no page errors", errors.length === 0, errors.slice(0, 3).join(" | "));
await browser.close(); studioSrv.close();
const failed = results.filter((x) => !x).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
