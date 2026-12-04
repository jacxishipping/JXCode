import type { Project } from "../../../../packages/core/src/index.ts";
import { WREN_LOGIC_JS } from "../../../../packages/native-logic/src/bundle.ts";
import { WREN_APP_JS } from "./site-js.ts";
import { esc, prepareSite, renderComponentTemplates } from "./html.ts";
import { componentTemplate, nativeTemplate, type CompTpl, type NativeStats } from "./native-template.ts";
import { componentizable, propDefault } from "../runtime/Renderer.tsx";

/**
 * v1.1o: Vue 3, Svelte 5 + Angular 19 projects from the same drawn pages. Each page is a real component of the
 * framework (a route in its router) holding the page's markup as its template; Wren's site runtime (wren-app.js) brings
 * it to life on mount (motion, widgets, forms, the project's actions + variables) and moves links through the router.
 * Vite builds Vue + Svelte, the Angular CLI builds Angular; a GitHub Actions workflow checks the build.
 */
export type Framework = "vue" | "svelte" | "angular";
export interface FrameworkSite { files: Record<string, string>; notes: string[]; pages: string[] }
export const FRAMEWORK_LABEL: Record<Framework, string> = { vue: "Vue", svelte: "Svelte", angular: "Angular" };

const RUNTIME_DTS = `// Types for wren-app.js (Wren's site runtime).
export interface PageData { root: string; nodes: Record<string, { type: string; props: Record<string, unknown>; bind?: Record<string, string>; visibleIf?: unknown[]; visibleMatch?: "all" | "any"; rows?: unknown[] }>; load?: string[] }
export interface WrenApp {
  /** Bring a drawn page to life; returns the clean-up for when it leaves the screen. */
  mount(root: HTMLElement, data: PageData): () => void;
  /** Run one of the project's actions by id. */
  run(actionId: string, event?: unknown): void;
  /** Called whenever variables change. */
  onChange(fn: () => void): () => void;
  /** Does this layer's Show when pass (in a list row: for that row)? */
  show(id: string, item?: unknown, index?: number): boolean;
  /** A bound prop's current value as text. */
  value(id: string, key: string, item?: unknown, index?: number): string;
  /** The rows a list layer shows now. */
  rows(id: string): unknown[];
  /** "/blog/:slug" filled from a row. */
  route(pattern: string, item?: unknown): string;
}
export declare function createWrenApp(o?: { bundle?: string | null; navigate?: (to: string) => void; nodes?: Record<string, PageData["nodes"][string]> }): WrenApp;
`;

const PAGE_CSS = `\n/* Page wrappers from the framework stay out of the layout. */\n.wren-page { display: contents; }\n`;

/** PascalCase component names from routes ("/" → Home, "/blog/first-post" → BlogFirstPost), unique. */
function namesFor(paths: string[]): Record<string, string> {
  const used = new Set<string>(["NotFound", "App"]);
  const out: Record<string, string> = {};
  for (const p of paths) {
    const base = p === "/" ? "Home" : p.split("/").filter(Boolean).map((s) => s.replace(/[^A-Za-z0-9]+/g, " ").trim().split(/\s+/).map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join("")).join("") || "Page";
    let n = /^[0-9]/.test(base) ? `Page${base}` : base, i = 2;
    while (used.has(n)) n = `${base}${i++}`;
    used.add(n); out[p] = n;
  }
  return out;
}
const RESERVED_PROP = new Set(["class", "style", "key", "ref", "is", "slot", "cls", "attrs", "rest", "children", "item", "i", "w", "default", "new", "delete", "for", "if", "in", "do", "var", "let", "const", "this", "true", "false", "null", "void", "with", "case", "else", "enum", "export", "import", "return", "switch", "throw", "try", "while", "yield", "await", "typeof", "instanceof", "function", "class", "super", "extends", "static", "public", "private", "protected", "package", "interface", "implements", "arguments", "eval", "constructor"]);
/** Prop keys as identifiers the three frameworks all accept, unique within a component. */
function identsFor(keys: string[]): string[] {
  const used = new Set<string>();
  return keys.map((k) => {
    let b = k.replace(/[^A-Za-z0-9_$]+(.)?/g, (_m, c: string | undefined) => (c ? c.toUpperCase() : "")) || "prop";
    if (/^[0-9]/.test(b)) b = `p${b}`;
    if (RESERVED_PROP.has(b)) b = `${b}Prop`;
    let n = b, i = 2;
    while (used.has(n)) n = `${b}${i++}`;
    used.add(n); return n;
  });
}
const BUILTIN = new Set(["Transition", "TransitionGroup", "KeepAlive", "Teleport", "Suspense", "Component", "RouterView", "RouterLink", "Slot", "Template", "App", "NotFound", "Page"]);
const kebab = (s: string) => s.replace(/([a-z0-9])([A-Z])/g, "$1-$2").replace(/([A-Z])([A-Z][a-z])/g, "$1-$2").toLowerCase();

const titleOf = (head: string) => (/<title>([\s\S]*?)<\/title>/.exec(head)?.[1] ?? "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
const descOf = (head: string) => (/<meta name="description" content="([^"]*)"/.exec(head)?.[1] ?? "").replace(/&amp;/g, "&").replace(/&quot;/g, '"');

export function buildFrameworkSite(input: Project, fw: Framework): FrameworkSite {
  const s = prepareSite(input, { native: true });
  const notes = [...s.notes];
  const slug = input.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "site";
  const routes = s.routes.filter((r) => !s.routes.some((o) => o !== r && o.path === r.path && s.routes.indexOf(o) < s.routes.indexOf(r)));
  const names = namesFor(routes.map((r) => r.path));
  const files: Record<string, string> = {};
  const jsOk = !!s.bundle;

  // Shared: the runtime, page data, heads, the logic bundle, styles, public files.
  const shared = fw === "angular" ? "src/app/wren" : "src/wren";
  files[`${shared}/wren-app.js`] = WREN_APP_JS;
  files[`${shared}/wren-app.d.ts`] = RUNTIME_DTS;
  files[`${shared}/pages.ts`] = `// The layers Wren's runtime brings to life on each page (generated by Wren).\nimport type { PageData } from "./wren-app.js";\n\nexport const PAGES: Record<string, PageData> = ${JSON.stringify(Object.fromEntries(routes.map((r) => [r.path, { root: "/", nodes: s.draw(r.ids), load: r.triggers }])), null, 1)};\n\n/** Every layer above in one map: the templates' Show when, values + lists look them up before a page mounts. */\nexport const NODES: PageData["nodes"] = Object.assign({}, ...Object.values(PAGES).map((p) => p.nodes));\n`;
  const allNodes = Object.assign({}, ...routes.map((r) => s.draw(r.ids))) as Record<string, import("./app.ts").NodeSpec>;
  const stats: NativeStats = { conditions: 0, values: 0, loops: 0, kept: 0, components: 0, inlined: 0, approx: 0 };

  // v1.1u framework round three: project components the pages use, as the framework's own components with props.
  const usedIds = [...new Set(routes.flatMap((r) => [...r.html.matchAll(/<wren-c data-c="([^"]+)"/g)].map((m) => m[1]!)))];
  const defs = usedIds.map((id) => s.project.components?.find((c) => c.id === id)).filter((d): d is NonNullable<typeof d> => !!d && componentizable(d));
  const tokenOf = new Map<string, string>();
  let tk = 0;
  for (const d of defs) for (const p of d.props) tokenOf.set(`${d.id}:${p.key}`, `xWrenProp${tk++}x`);
  const drawnComps = renderComponentTemplates(s.project, defs.map((d) => d.id), (id, key) => tokenOf.get(`${id}:${key}`)!, s.lang0);
  const comps = new Map<string, CompTpl>();
  const taken = new Set([...Object.values(names), ...BUILTIN]);
  for (const d of defs) {
    const drawn = drawnComps.get(d.id);
    if (!drawn || !/<wren-c /.test(drawn.markup)) continue;
    const base0 = d.name.replace(/[^A-Za-z0-9]+/g, " ").trim().split(/\s+/).map((x) => x.charAt(0).toUpperCase() + x.slice(1)).join("") || "Part";
    const base = /^[0-9]/.test(base0) ? `Part${base0}` : BUILTIN.has(base0) ? `${base0}Part` : base0;
    let name = base, i = 2;
    while (taken.has(name)) name = `${base}${i++}`;
    taken.add(name);
    const idents = identsFor(d.props.map((p) => p.key));
    const props = d.props.map((p, k) => { const v = propDefault(d, p.key); return { key: p.key, ident: idents[k]!, fallback: v == null ? "" : String(v) }; });
    const sel = kebab(name);
    comps.set(d.id, { id: d.id, name, selector: `wren-${sel.startsWith("page-") ? `c-${sel}` : sel}`, props, markup: drawn.markup, tokens: new Map(d.props.map((p, k) => [tokenOf.get(`${d.id}:${p.key}`)!, idents[k]!])) });
    Object.assign(allNodes, s.draw(drawn.ids));
  }
  const partNodes = Object.assign({}, ...[...comps.keys()].map((id) => s.draw(drawnComps.get(id)!.ids))) as Record<string, unknown>;
  if (comps.size) files[`${shared}/pages.ts`] = files[`${shared}/pages.ts`]!.replace(`export const NODES: PageData["nodes"] = Object.assign({}, `, `/** The layers inside the project's components (src/${fw === "angular" ? "app/" : ""}components). */\nexport const PARTS: PageData["nodes"] = ${JSON.stringify(partNodes, null, 1)};\n\nexport const NODES: PageData["nodes"] = Object.assign({}, PARTS, `);
  let used = new Set<string>();
  const tpl = (html: string) => { used = new Set(); return nativeTemplate(html, fw, allNodes, stats, { comps, used }); };
  const HELPERS = (tickRead: string) => `  show(id: string, item?: unknown, i?: number): boolean { ${tickRead}; return wren.show(id, item, i); },\n  value(id: string, key: string, item?: unknown, i?: number): string { ${tickRead}; return wren.value(id, key, item, i); },\n  rows(id: string): unknown[] { ${tickRead}; return wren.rows(id); },\n  route(pattern: string, item?: unknown): string { return wren.route(pattern, item); },\n`;
  files[`${shared}/head.ts`] = `// Page titles + descriptions (generated by Wren). Set on every route change.\nexport const HEADS: Record<string, { title: string; description: string }> = ${JSON.stringify(Object.fromEntries(routes.map((r) => { const h = s.heads.get(r.path) ?? ""; return [r.path, { title: titleOf(h) || input.name, description: descOf(h) }]; })), null, 1)};\n
export function setHead(path: string): void {
  const p = path.replace(/\\/+$/, "") || "/";
  const h = HEADS[p] ?? { title: ${JSON.stringify(`Not found | ${input.name}`)}, description: "" };
  document.title = h.title;
  let m = document.querySelector<HTMLMetaElement>('meta[name="description"]');
  if (!m) { m = document.createElement("meta"); m.name = "description"; document.head.appendChild(m); }
  m.content = h.description;
}
`;
  files[`${shared}/bundle.ts`] = `// Variables, actions + data for Wren's logic engine (generated by Wren).\nexport const BUNDLE: string | null = ${jsOk ? JSON.stringify(JSON.stringify(s.bundle)) : "null"};\n`;
  if (jsOk) files["public/wren-logic.js"] = WREN_LOGIC_JS;
  files[fw === "angular" ? "src/styles.css" : "src/styles.css"] = s.css + PAGE_CSS;
  for (const k of ["public/robots.txt", "public/sitemap.xml"]) if (s.react[k]) files[k] = s.react[k]!;
  files["public/_redirects"] = `${(s.react["public/_redirects"] ?? "").trim()}\n/*    /index.html   200\n`.trimStart();
  files["vercel.json"] = JSON.stringify({ rewrites: [{ source: "/(.*)", destination: "/index.html" }] }, null, 2) + "\n";
  files[".gitignore"] = "node_modules\ndist\n.angular\n";
  files[".github/workflows/build.yml"] = `name: Build\non: [push, pull_request, workflow_dispatch]\njobs:\n  build:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n      - uses: actions/setup-node@v4\n        with:\n          node-version: 22\n      - run: npm install\n      - run: npm run build\n      - uses: actions/upload-artifact@v4\n        with:\n          name: site\n          path: dist\n`;

  const home = s.heads.get("/") ?? `<title>${esc(input.name)}</title>`;
  const headLines = `${home}\n    ${s.common}${jsOk ? `\n    <script src="/wren-logic.js"></script>` : ""}`;
  const nfMarkup = `<main style="min-height:70vh;display:grid;place-items:center;text-align:center;padding:48px 24px"><div><h1 class="el-heading el-h1">Page not found</h1><p class="el-text"><a class="el-link" href="/">Go to the home page</a></p></div></main>`;
  const nfPage = s.site.notFound ? s.project.pages.find((p) => p.id === s.site.notFound) : undefined;
  const nfHtml = (nfPage ? routes.find((r) => r.path === nfPage.route)?.html : undefined) ?? nfMarkup;
  const pageKey = (p: string) => JSON.stringify(p);

  if (fw === "vue") {
    files["package.json"] = JSON.stringify({ name: slug, private: true, version: "0.0.0", type: "module", scripts: { dev: "vite", build: "vite build", preview: "vite preview" }, dependencies: { vue: "^3.5.13", "vue-router": "^4.5.0" }, devDependencies: { "@vitejs/plugin-vue": "^5.2.1", typescript: "^5.7.2", vite: "^6.0.7" } }, null, 2) + "\n";
    files["vite.config.ts"] = `import { defineConfig } from "vite";\nimport vue from "@vitejs/plugin-vue";\n\nexport default defineConfig({\n  // <wren-if> wraps layers with Show when rules (a plain element, not a Vue component).\n  plugins: [vue({ template: { compilerOptions: { isCustomElement: (tag) => tag.startsWith("wren-") } } })],\n});\n`;
    files["tsconfig.json"] = JSON.stringify({ compilerOptions: { target: "ES2020", module: "ESNext", moduleResolution: "bundler", strict: true, jsx: "preserve", noEmit: true, skipLibCheck: true, isolatedModules: true, lib: ["ES2020", "DOM", "DOM.Iterable"], types: ["vite/client"] }, include: ["src/**/*.ts", "src/**/*.vue"] }, null, 2) + "\n";
    files["src/env.d.ts"] = `/// <reference types="vite/client" />\ndeclare module "*.vue" {\n  import type { DefineComponent } from "vue";\n  const component: DefineComponent<object, object, unknown>;\n  export default component;\n}\n`;
    files["index.html"] = `<!doctype html>\n<html lang="${esc(s.lang0)}">\n  <head>\n    <meta charset="UTF-8" />\n    <meta name="viewport" content="width=device-width, initial-scale=1.0" />\n    ${headLines}\n  </head>\n  <body>\n    <div id="app"></div>\n    <script type="module" src="/src/main.ts"></script>\n  </body>\n</html>\n`;
    files["src/main.ts"] = `import { createApp } from "vue";\nimport App from "./App.vue";\nimport { router } from "./router";\nimport "./styles.css";\n\ncreateApp(App).use(router).mount("#app");\n`;
    files["src/App.vue"] = `<template>\n  <RouterView />\n</template>\n`;
    files["src/router.ts"] = `import { createRouter, createWebHistory } from "vue-router";\nimport { setHead } from "./wren/head";\n\nexport const router = createRouter({\n  history: createWebHistory(),\n  routes: [\n${routes.map((r) => `    { path: ${pageKey(r.path)}, component: () => import("./pages/${names[r.path]}.vue") },`).join("\n")}\n    { path: "/:pathMatch(.*)*", component: () => import("./pages/NotFound.vue") },\n  ],\n  scrollBehavior: (_to, _from, saved) => saved ?? { top: 0 },\n});\nrouter.afterEach((to) => setHead(to.path));\n`;
    files["src/wren/app.ts"] = `import { createWrenApp } from "./wren-app.js";\nimport { BUNDLE } from "./bundle";\nimport { NODES } from "./pages";\n\n/** One per site: variables live across pages; links + navigate steps go through Vue Router. */\nexport const wren = createWrenApp({ bundle: BUNDLE, nodes: NODES, navigate: (to) => { void import("../router").then((m) => m.router.push(to)); } });\n`;
    files["src/wren/use.ts"] = `import { ref } from "vue";\nimport { wren } from "./app";\n\n/** Template helpers: reading \`tick\` makes Vue re-render the page whenever Wren's variables change. */\nconst tick = ref(0);\nwren.onChange(() => { tick.value++; });\n\nexport const w = {\n${HELPERS("void tick.value")}};\n`;
    const vuePage = (key: string, html: string) => { const body = tpl(html); return `<template>\n  <div ref="root" class="wren-page">${body}</div>\n</template>\n\n<script setup lang="ts">\nimport { onBeforeUnmount, onMounted, ref } from "vue";\nimport { wren } from "../wren/app";\nimport { w } from "../wren/use";\nimport { PAGES } from "../wren/pages";\n${[...used].map((id) => `import ${comps.get(id)!.name} from "../components/${comps.get(id)!.name}.vue";\n`).join("")}\nconst root = ref<HTMLElement>();\nlet stop = () => {};\nonMounted(() => { stop = wren.mount(root.value!, PAGES[${pageKey(key)}] ?? { root: "/", nodes: {} }); });\nonBeforeUnmount(() => stop());\n</script>\n`; };
    for (const r of routes) files[`src/pages/${names[r.path]}.vue`] = vuePage(r.path, r.html);
    files["src/pages/NotFound.vue"] = vuePage("/404", nfHtml);
  }

  if (fw === "svelte") {
    files["package.json"] = JSON.stringify({ name: slug, private: true, version: "0.0.0", type: "module", scripts: { dev: "vite", build: "vite build", preview: "vite preview" }, devDependencies: { "@sveltejs/vite-plugin-svelte": "^5.0.3", svelte: "^5.16.0", typescript: "^5.7.2", vite: "^6.0.7" } }, null, 2) + "\n";
    files["vite.config.ts"] = `import { defineConfig } from "vite";\nimport { svelte } from "@sveltejs/vite-plugin-svelte";\n\nexport default defineConfig({ plugins: [svelte()] });\n`;
    files["svelte.config.js"] = `// Pages hold Wren's drawn markup as is: its accessibility is checked in Wren, so Svelte's a11y hints stay quiet.\nexport default { onwarn: (w, handler) => { if (w.code?.startsWith("a11y")) return; handler(w); } };\n`;
    files["tsconfig.json"] = JSON.stringify({ compilerOptions: { target: "ES2020", module: "ESNext", moduleResolution: "bundler", strict: true, noEmit: true, skipLibCheck: true, isolatedModules: true, verbatimModuleSyntax: true, lib: ["ES2020", "DOM", "DOM.Iterable"], types: ["vite/client", "svelte"] }, include: ["src/**/*.ts", "src/**/*.svelte"] }, null, 2) + "\n";
    files["index.html"] = files["index.html"] = `<!doctype html>\n<html lang="${esc(s.lang0)}">\n  <head>\n    <meta charset="UTF-8" />\n    <meta name="viewport" content="width=device-width, initial-scale=1.0" />\n    ${headLines}\n  </head>\n  <body>\n    <div id="app"></div>\n    <script type="module" src="/src/main.ts"></script>\n  </body>\n</html>\n`;
    files["src/main.ts"] = `import { mount } from "svelte";\nimport App from "./App.svelte";\nimport "./styles.css";\n\nmount(App, { target: document.getElementById("app")! });\n`;
    files["src/router.ts"] = `import { writable } from "svelte/store";\n\n/** A tiny router: the current path, pushState navigation, Back/Forward. */\nexport const path = writable(location.pathname);\nexport function navigate(to: string): void {\n  const url = new URL(to, location.href);\n  if (url.origin !== location.origin) { location.href = to; return; }\n  if (url.pathname + url.search + url.hash !== location.pathname + location.search + location.hash) history.pushState({}, "", url);\n  path.set(location.pathname);\n  if (url.hash) document.getElementById(url.hash.slice(1))?.scrollIntoView(); else scrollTo(0, 0);\n}\naddEventListener("popstate", () => path.set(location.pathname));\n`;
    files["src/routes.ts"] = `import type { Component } from "svelte";\n${routes.map((r) => `import ${names[r.path]} from "./pages/${names[r.path]}.svelte";`).join("\n")}\n\nexport const ROUTES: Record<string, Component> = {\n${routes.map((r) => `  ${pageKey(r.path)}: ${names[r.path]},`).join("\n")}\n};\n`;
    files["src/App.svelte"] = `<script lang="ts">\n  import { path } from "./router";\n  import { ROUTES } from "./routes";\n  import NotFound from "./pages/NotFound.svelte";\n  import { setHead } from "./wren/head";\n\n  const norm = (p: string) => p.replace(/\\/+$/, "") || "/";\n  const Page = $derived(ROUTES[norm($path)] ?? NotFound);\n  $effect(() => setHead(norm($path)));\n</script>\n\n{#key $path}\n  <Page />\n{/key}\n`;
    files["src/wren/app.ts"] = `import { createWrenApp } from "./wren-app.js";\nimport { BUNDLE } from "./bundle";\nimport { NODES } from "./pages";\nimport { navigate } from "../router";\n\n/** One per site: variables live across pages; links + navigate steps go through the router. */\nexport const wren = createWrenApp({ bundle: BUNDLE, nodes: NODES, navigate });\n`;
    files["src/wren/use.svelte.ts"] = `import { wren } from "./app";\n\n/** Template helpers: reading \`tick\` makes Svelte re-render whatever uses them when Wren's variables change. */\nlet tick = $state(0);\nwren.onChange(() => { tick++; });\n\nexport const w = {\n${HELPERS("void tick")}};\n`;
    const sveltePage = (key: string, html: string) => { const body = tpl(html); return `<script lang="ts">\n  import { onMount } from "svelte";\n  import { wren } from "../wren/app";\n  import { w } from "../wren/use.svelte";\n  import { PAGES } from "../wren/pages";\n${[...used].map((id) => `  import ${comps.get(id)!.name} from "../components/${comps.get(id)!.name}.svelte";\n`).join("")}\n  let root: HTMLElement;\n  onMount(() => wren.mount(root, PAGES[${pageKey(key)}] ?? { root: "/", nodes: {} }));\n</script>\n\n<div bind:this={root} class="wren-page">${body}</div>\n`; };
    for (const r of routes) files[`src/pages/${names[r.path]}.svelte`] = sveltePage(r.path, r.html);
    files["src/pages/NotFound.svelte"] = sveltePage("/404", nfHtml);
  }

  if (fw === "angular") {
    const v = "^19.0.0";
    files["package.json"] = JSON.stringify({ name: slug, private: true, version: "0.0.0", scripts: { start: "ng serve", build: "ng build" }, dependencies: { "@angular/common": v, "@angular/compiler": v, "@angular/core": v, "@angular/platform-browser": v, "@angular/router": v, rxjs: "~7.8.0", tslib: "^2.8.0", "zone.js": "~0.15.0" }, devDependencies: { "@angular/build": v, "@angular/cli": v, "@angular/compiler-cli": v, typescript: "~5.6.2" } }, null, 2) + "\n";
    files["angular.json"] = JSON.stringify({ $schema: "./node_modules/@angular/cli/lib/config/schema.json", version: 1, newProjectRoot: "projects", cli: { analytics: false }, projects: { site: { projectType: "application", root: "", sourceRoot: "src", architect: {
      build: { builder: "@angular/build:application", options: { outputPath: { base: "dist", browser: "" }, index: "src/index.html", browser: "src/main.ts", polyfills: ["zone.js"], tsConfig: "tsconfig.app.json", assets: [{ glob: "**/*", input: "public" }], styles: ["src/styles.css"] }, configurations: { production: { outputHashing: "all" }, development: { optimization: false, extractLicenses: false, sourceMap: true } }, defaultConfiguration: "production" },
      serve: { builder: "@angular/build:dev-server", configurations: { production: { buildTarget: "site:build:production" }, development: { buildTarget: "site:build:development" } }, defaultConfiguration: "development" },
    } } } }, null, 2) + "\n";
    files["tsconfig.json"] = JSON.stringify({ compileOnSave: false, compilerOptions: { outDir: "./dist/out-tsc", strict: true, noImplicitOverride: true, noPropertyAccessFromIndexSignature: false, noImplicitReturns: true, skipLibCheck: true, isolatedModules: true, esModuleInterop: true, experimentalDecorators: true, moduleResolution: "bundler", importHelpers: true, target: "ES2022", module: "ES2022", lib: ["ES2022", "dom", "dom.iterable"], allowJs: false }, angularCompilerOptions: { strictInjectionParameters: true, strictInputAccessModifiers: true, strictTemplates: true } }, null, 2) + "\n";
    files["tsconfig.app.json"] = JSON.stringify({ extends: "./tsconfig.json", compilerOptions: { outDir: "./out-tsc/app", types: [] }, files: ["src/main.ts"], include: ["src/**/*.d.ts"] }, null, 2) + "\n";
    files["src/index.html"] = `<!doctype html>\n<html lang="${esc(s.lang0)}">\n  <head>\n    <meta charset="UTF-8" />\n    <meta name="viewport" content="width=device-width, initial-scale=1.0" />\n    <base href="/" />\n    ${headLines}\n  </head>\n  <body>\n    <app-root></app-root>\n  </body>\n</html>\n`;
    files["src/main.ts"] = `import { bootstrapApplication } from "@angular/platform-browser";\nimport { AppComponent } from "./app/app.component";\nimport { appConfig } from "./app/app.config";\n\nbootstrapApplication(AppComponent, appConfig).catch((err) => console.error(err));\n`;
    files["src/app/app.config.ts"] = `import { ApplicationConfig, provideZoneChangeDetection } from "@angular/core";\nimport { provideRouter, withInMemoryScrolling } from "@angular/router";\nimport { routes } from "./app.routes";\n\nexport const appConfig: ApplicationConfig = {\n  providers: [provideZoneChangeDetection({ eventCoalescing: true }), provideRouter(routes, withInMemoryScrolling({ scrollPositionRestoration: "top", anchorScrolling: "enabled" }))],\n};\n`;
    files["src/app/app.routes.ts"] = `import { Routes } from "@angular/router";\n\nexport const routes: Routes = [\n${routes.map((r) => `  { path: ${JSON.stringify(r.path.replace(/^\/+/, ""))}, pathMatch: "full", loadComponent: () => import("./pages/${kebab(names[r.path]!)}.component").then((m) => m.${names[r.path]}Component) },`).join("\n")}\n  { path: "**", loadComponent: () => import("./pages/not-found.component").then((m) => m.NotFoundComponent) },\n];\n`;
    files["src/app/app.component.ts"] = `import { Component, inject } from "@angular/core";\nimport { NavigationEnd, Router, RouterOutlet } from "@angular/router";\nimport { setHead } from "./wren/head";\nimport { setNavigator } from "./wren/app";\n\n@Component({\n  selector: "app-root",\n  standalone: true,\n  imports: [RouterOutlet],\n  template: "<router-outlet />",\n})\nexport class AppComponent {\n  private router = inject(Router);\n  constructor() {\n    setNavigator((to) => { void this.router.navigateByUrl(to); });\n    this.router.events.subscribe((e) => { if (e instanceof NavigationEnd) setHead(e.urlAfterRedirects.split(/[?#]/)[0] ?? "/"); });\n  }\n}\n`;
    files["src/app/wren/use.ts"] = `import { signal } from "@angular/core";\nimport { wren } from "./app";\n\n/** Template helpers: they read the \`tick\` signal, so Angular re-renders whatever uses them when Wren's variables change. */\nconst tick = signal(0);\nwren.onChange(() => tick.update((n) => n + 1));\n\nexport const w = {\n${HELPERS("tick()")}};\n`;
    files["src/app/wren/app.ts"] = `import { createWrenApp } from "./wren-app.js";\nimport { BUNDLE } from "./bundle";\nimport { NODES } from "./pages";\n\nlet go: ((to: string) => void) | null = null;\n/** The app component hands over Angular's router: links + navigate steps go through it. */\nexport function setNavigator(fn: (to: string) => void): void { go = fn; }\n\n/** One per site: variables live across pages. */\nexport const wren = createWrenApp({ bundle: BUNDLE, nodes: NODES, navigate: (to) => (go ? go(to) : location.assign(to)) });\n`;
    const ngPage = (key: string, name: string, html: string) => {
      const file = kebab(name);
      files[`src/app/pages/${file}.component.html`] = `<div class="wren-page">${tpl(html)}</div>\n`;
      const parts = [...used].map((id) => comps.get(id)!);
      files[`src/app/pages/${file}.component.ts`] = `import { AfterViewInit, Component, CUSTOM_ELEMENTS_SCHEMA, ElementRef, OnDestroy, ViewEncapsulation, inject } from "@angular/core";\nimport { wren } from "../wren/app";\nimport { w as helpers } from "../wren/use";\nimport { PAGES } from "../wren/pages";\n${parts.map((c) => `import { ${c.name}Component } from "../components/${kebab(c.name)}.component";\n`).join("")}\n@Component({\n  selector: "wren-page-${file}",\n  standalone: true,\n${parts.length ? `  imports: [${parts.map((c) => `${c.name}Component`).join(", ")}],\n` : ""}  templateUrl: "./${file}.component.html",\n  // Styles come from the site stylesheet; <wren-if> wraps layers with Show when rules.\n  encapsulation: ViewEncapsulation.None,\n  schemas: [CUSTOM_ELEMENTS_SCHEMA],\n  host: { class: "wren-page" },\n})\nexport class ${name}Component implements AfterViewInit, OnDestroy {\n  /** Show when, live values + lists in the template read Wren's engine through this. */\n  protected readonly w = helpers;\n  private el = inject<ElementRef<HTMLElement>>(ElementRef);\n  private stop = () => {};\n  ngAfterViewInit(): void { this.stop = wren.mount(this.el.nativeElement, PAGES[${pageKey(key)}] ?? { root: "/", nodes: {} }); }\n  ngOnDestroy(): void { this.stop(); }\n}\n`;
    };
    for (const r of routes) ngPage(r.path, names[r.path]!, r.html);
    ngPage("/404", "NotFound", nfHtml);
  }

  if (stats.conditions + stats.values + stats.loops) notes.push(`Written as ${FRAMEWORK_LABEL[fw]} templates: ${[stats.conditions && `${stats.conditions} Show when rule${stats.conditions === 1 ? "" : "s"}`, stats.values && `${stats.values} live value${stats.values === 1 ? "" : "s"}`, stats.loops && `${stats.loops} list${stats.loops === 1 ? "" : "s"}`].filter(Boolean).join(", ")}`);
  // v1.1u: the components themselves.
  for (const c of comps.values()) {
    const body = componentTemplate(c, fw, allNodes, stats);
    const usesW = /\bw\.(show|value|rows|route)\(/.test(body);
    const lit = (v: string) => JSON.stringify(v);
    if (fw === "vue") {
      const decl = c.props.length ? `withDefaults(defineProps<{ ${c.props.map((p) => `${p.ident}?: string`).join("; ")} }>(), { ${c.props.map((p) => `${p.ident}: ${lit(p.fallback)}`).join(", ")} });\n` : "";
      files[`src/components/${c.name}.vue`] = `<template>\n  ${body}\n</template>\n${decl || usesW ? `\n<script setup lang="ts">\n${usesW ? `import { w } from "../wren/use";\n` : ""}${decl}</script>\n` : ""}`;
    }
    if (fw === "svelte") {
      files[`src/components/${c.name}.svelte`] = `<script lang="ts">\n${usesW ? `  import { w } from "../wren/use.svelte";\n\n` : ""}  let { ${c.props.map((p) => `${p.ident} = ${lit(p.fallback)}, `).join("")}cls = "", ...rest }: { ${c.props.map((p) => `${p.ident}?: string; `).join("")}cls?: string; [attr: string]: unknown } = $props();\n</script>\n\n${body}\n`;
    }
    if (fw === "angular") {
      const file = kebab(c.name);
      files[`src/app/components/${file}.component.html`] = `${body}\n`;
      files[`src/app/components/${file}.component.ts`] = `import { AfterViewInit, Component, CUSTOM_ELEMENTS_SCHEMA, ElementRef, Input, ViewEncapsulation, inject } from "@angular/core";\n${usesW ? `import { w as helpers } from "../wren/use";\n` : ""}\n/** ${c.name.replace(/\*\//g, "")}: a component from the Wren project. */\n@Component({\n  selector: ${lit(c.selector)},\n  standalone: true,\n  templateUrl: "./${file}.component.html",\n  encapsulation: ViewEncapsulation.None,\n  schemas: [CUSTOM_ELEMENTS_SCHEMA],\n  // The tag itself stays out of the layout: the component's root is what the page's styles see.\n  host: { style: "display: contents" },\n})\nexport class ${c.name}Component implements AfterViewInit {\n${c.props.map((p) => `  @Input() ${p.ident} = ${lit(p.fallback)};\n`).join("")}  /** Classes this copy adds (its variant, its own styles + effects). */\n  @Input() cls = "";\n  /** Attributes this copy adds on the root (motion, active / disabled). */\n  @Input() attrs: Record<string, string> = {};\n${usesW ? "  protected readonly w = helpers;\n" : ""}  private el = inject<ElementRef<HTMLElement>>(ElementRef);\n  ngAfterViewInit(): void {\n    const root = this.el.nativeElement.firstElementChild;\n    if (root) for (const [k, v] of Object.entries(this.attrs)) root.setAttribute(k, v);\n  }\n}\n`;
    }
  }
  if (comps.size) notes.push(`${comps.size} component${comps.size === 1 ? "" : "s"} written as ${FRAMEWORK_LABEL[fw]} components with props (${stats.components} cop${stats.components === 1 ? "y" : "ies"}${stats.inlined ? `; ${stats.inlined} that differ from their component stay as drawn` : ""})`);
  if (stats.kept) notes.push(`${stats.kept} Show when rule${stats.kept === 1 ? "" : "s"} on form answers or the signed-in person stay with Wren's runtime`);
  files["README.md"] = `# ${input.name}

Exported from Wren as a ${FRAMEWORK_LABEL[fw]} project.

## Run it
\`\`\`
npm install
npm run ${fw === "angular" ? "start" : "dev"}
\`\`\`
\`npm run build\` puts the finished site in \`dist/\`: upload it to any static host (\`_redirects\` + \`vercel.json\` send every address to the app).

## How it's put together
- One component per page (\`${fw === "angular" ? "src/app/pages" : "src/pages"}\`), each a route in ${fw === "vue" ? "Vue Router" : fw === "angular" ? "Angular's router" : "a small router (src/router.ts)"}. The template is the page as Wren draws it, written in ${FRAMEWORK_LABEL[fw]}'s own syntax wherever it changes: Show when rules are ${fw === "vue" ? "`v-if`" : fw === "svelte" ? "`{#if}`" : "`@if`"}, values bound to variables or formulas are ${fw === "svelte" ? "`{…}`" : "`{{ }}`"} bindings, lists loop with ${fw === "vue" ? "`v-for`" : fw === "svelte" ? "`{#each}`" : "`@for`"}. They read Wren's engine through \`w\` (\`${shared}/use${fw === "svelte" ? ".svelte" : ""}.ts\`) and update the moment a variable changes.
${comps.size ? `- Your components (\`${fw === "angular" ? "src/app/components" : "src/components"}\`): each is a ${FRAMEWORK_LABEL[fw]} component with its text, image + link props, used with \`${fw === "angular" ? `<${[...comps.values()][0]!.selector} ${[...comps.values()][0]!.props[0]?.ident ?? "cls"}="…">` : `<${[...comps.values()][0]!.name} ${[...comps.values()][0]!.props[0]?.ident ?? "class"}="…" />`}\` and fed from the row inside lists.\n` : ""}- \`styles.css\`: the theme, every layer's styles + breakpoints, uploaded fonts.
- \`${shared}/wren-app.js\`: Wren's site runtime. It brings each page to life when it mounts: motion (appear on scroll, parallax, hover + cursor effects), tabs, FAQs, carousels, counters, typewriters, countdowns, modals, forms, live values + Show when rules, and your actions${jsOk ? " (with \`public/wren-logic.js\`, the engine Wren's iOS + Android apps run)" : ""}. Links move through the router.
- \`${shared}/head.ts\`: each page's title + description, set on every route change.
- \`public/\`: uploaded files, robots.txt, sitemap.xml.
${notes.length ? `\n## Notes\n${notes.map((n) => `- ${n}`).join("\n")}\n` : ""}`;
  return { files, notes, pages: routes.map((r) => r.path) };
}
