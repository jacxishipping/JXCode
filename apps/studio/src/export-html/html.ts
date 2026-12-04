import { assetPaths, customFontFaces, dbTarget, defaultLocale, liveListsOf, findNode, rowsOf, siteOf, type Node, type Project } from "../../../../packages/core/src/index.ts";
import { compileReact } from "../../../../packages/compiler-react/src/index.ts";
import { BASE_CSS, BLOCK_TEMPLATES } from "../../../../packages/compiler-react/src/blocks.ts";
import { themeCss } from "../../../../packages/compiler-react/src/style.ts";
import { projectNodeCss } from "../../../../packages/compiler-react/src/css.ts";
import { AUTH_CSS } from "../../../../packages/compiler-react/src/css-v07b.ts";
import { WREN_LOGIC_JS } from "../../../../packages/native-logic/src/bundle.ts";
import { WREN_SITE_JS } from "./site-js.ts";
import { renderComponentMarkup, renderSite } from "./render.tsx";
import { STYLED_SHEET } from "../code/libs.ts";

/**
 * v1.1n: the project as a plain HTML / CSS site. One folder per page (index.html inside, so any static host or a
 * double-click opens it), one stylesheet, the uploaded files, SEO tags, sitemap + robots. wren.js adds motion,
 * widgets, forms + the actions (Wren's logic engine). No build step, no framework.
 */
export interface HtmlSite { files: Record<string, string>; notes: string[]; pages: string[] }

export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const jsonTag = (id: string, v: unknown) => `<script type="application/json" id="${id}">${JSON.stringify(v).replace(/</g, "\\u003c")}</script>`;

const EXTRA_CSS = `
/* wren.js: toasts + modals */
.wren-toasts { position: fixed; left: 50%; bottom: 24px; translate: -50% 0; display: grid; gap: 8px; z-index: 10000; pointer-events: none; }
.wren-toast { background: rgba(28,28,30,.92); color: #fff; font: 600 14px/1.3 system-ui, sans-serif; padding: 10px 16px; border-radius: 12px; box-shadow: 0 8px 24px rgba(0,0,0,.18); animation: wren-toast .25s ease-out; }
@keyframes wren-toast { from { opacity: 0; translate: 0 8px; } }
.l-modal__backdrop[hidden], .l-tabs__pane[hidden], .b-faq__a[hidden], wren-if[hidden] { display: none !important; }
wren-if { display: contents; }
html.wren-modal-open { overflow: hidden; }
.form__success { font-weight: 600; }
`;

/** Relative links + file paths, so the site works from any folder (and from disk). */
function relativize(html: string, root: string): string {
  const fix = (url: string) => {
    if (!url.startsWith("/") || url.startsWith("//")) return url;
    const m = /^([^?#]*)(.*)$/.exec(url)!;
    const path = m[1]!.replace(/^\/+/, "");
    const last = path.split("/").pop() ?? "";
    const file = /\.[a-z0-9]{1,6}$/i.test(last);
    return `${root}${path && !file && !path.endsWith("/") ? `${path}/` : path}${m[2]}`;
  };
  return html
    .replace(/\b(href|src|poster|action|data-src)="([^"]*)"/g, (_m, a: string, v: string) => `${a}="${fix(v)}"`)
    .replace(/\bsrcset="([^"]*)"/g, (_m, v: string) => `srcset="${v.split(",").map((part) => { const [u, ...d] = part.trim().split(/\s+/); return [fix(u ?? ""), ...d].join(" "); }).join(", ")}"`)
    .replace(/url\((&quot;|["']?)\/(?!\/)/g, (_m, q: string) => `url(${q}${root}`);
}

/** The project with every "asset:<id>" swapped for its file path. */
export function withPaths(p: Project, paths: Record<string, string>): Project {
  return JSON.parse(JSON.stringify(p).replace(/asset:([A-Za-z0-9_-]+)/g, (m, id: string) => paths[id] ?? m)) as Project;
}

/** Head lines shared by every page (icons, theme colour, fonts, analytics, custom head code): from the React export's index.html. */
function sharedHead(index: string): string {
  const m = /<!--\/head-->([\s\S]*?)<\/head>/.exec(index);
  return (m?.[1] ?? "").replace(/^\s+|\s+$/g, "");
}

/** Everything an export needs from the drawn site: routes with markup + the layers wren.js needs, heads, CSS, logic. */
export function prepareSite(input: Project, opts: { variants?: Record<string, { w: number; path: string }[]>; icons?: Record<number, string>; server?: boolean; native?: boolean } = {}) {
  const notes: string[] = [];
  const paths = assetPaths(input);
  const project = withPaths(input, paths);
  const react = compileReact(input, undefined, { variants: opts.variants ?? {}, icons: opts.icons ?? {} }).files;
  const seo = /const ROUTES = (\[[\s\S]*?\n\]);\nconst NOT_FOUND = ("(?:[^"\\]|\\.)*");/.exec(react["scripts/seo.mjs"] ?? "");
  const heads = new Map<string, string>();
  let notFoundHead = `<title>Not found | ${esc(input.name)}</title>`;
  if (seo) { for (const r of JSON.parse(seo[1]!) as { path: string; head: string }[]) heads.set(r.path, r.head); notFoundHead = JSON.parse(seo[2]!) as string; }
  const common = sharedHead(react["index.html"] ?? "");
  const site = siteOf(input);

  // One stylesheet: theme, base + block styles, every layer's own styles, uploaded fonts, then the site stylesheet.
  const css = [
    themeCss(project.theme), BASE_CSS, "wren-row, wren-empty { display: contents; }\nwren-row[hidden], wren-empty[hidden] { display: none; }", AUTH_CSS, Object.values(BLOCK_TEMPLATES).map((t) => t.css).join("\n"),
    customFontFaces(input, (id) => paths[id]), projectNodeCss(project, {}), EXTRA_CSS, (project.site?.css ?? "").trim(),
  ].join("\n");

  // The logic engine's bundle (only when the site has actions).
  const data: Record<string, Record<string, unknown>[]> = {};
  for (const c of project.data.collections) data[c.id] = rowsOf(c) as Record<string, unknown>[];
  const open: Record<string, unknown> = {};
  for (const conn of project.integrations ?? []) {
    const a = conn.api;
    if (!a || a.auth !== "none" || !a.baseUrl) continue;
    open[conn.id] = { baseUrl: a.baseUrl, endpoints: Object.fromEntries((a.endpoints ?? []).map((e) => [e.id, { method: e.method ?? "GET", path: e.path ?? "", ...(e.headers ? { headers: e.headers } : {}), ...(e.body ? { body: e.body } : {}) }])) };
  }
  // Framework exports (v1.1t) always run the engine: their Show when, live values + lists read from it.
  // v2.5b lists on live Wren Database collections load their records through the engine too.
  const liveLists = liveListsOf(project);
  const hasLogic = project.logic.actions.length > 0 || !!opts.native || !!liveLists;
  const bundle = hasLogic ? { state: project.logic.state, actions: project.logic.actions, data, apiUrl: "", open, persistKey: `wren:${input.id}`, ...(dbTarget(project) ? { db: dbTarget(project) } : {}), ...(liveLists ? { liveLists } : {}) } : null;
  if (!opts.server && (input.integrations ?? []).some((c) => c.api && c.api.auth !== "none")) notes.push("Saved requests with keys need a server: they're skipped in the HTML export (use the React export or Wren Hosting)");
  if (input.store?.enabled) notes.push("The store's checkout needs a server: use the React export or Wren Hosting");
  if (input.auth?.enabled) notes.push("Sign-in needs a server: members-only pages are shown to everyone in the HTML export");

  const findIn = (id: string): Node | undefined => findNode(project, id)?.node;
  const lang0 = defaultLocale(project);
  STYLED_SHEET.clear();
  const routes = renderSiteWithIds(project, !!opts.native);
  // v1.2g: CSS made while drawing code components (styled-components / Emotion) goes into the site stylesheet.
  const styledRun = [...STYLED_SHEET.values()];
  const rowsOfList: Record<string, unknown[]> = Object.assign({}, ...routes.map((r) => r.rows));
  const draw = (ids: Set<string>) => Object.fromEntries([...ids].map((id) => [id, findIn(id)]).filter(([, n]) => !!n).map(([id, n]) => {
    const x = n as Node;
    return [id, { type: x.type, props: x.props, ...(x.bind && Object.keys(x.bind).length ? { bind: x.bind } : {}), ...(x.visibleIf?.length ? { visibleIf: x.visibleIf, visibleMatch: x.visibleMatch ?? "all" } : {}), ...(rowsOfList[id] ? { rows: rowsOfList[id] } : {}), ...(liveLists?.[liveKey(id)] ? { live: liveKey(id) } : {}) }];
  }));

  return { project, paths, react, heads, notFoundHead, common, site, css: styledRun.length ? `${css}\n\n/* CSS-in-JS from code components */\n${styledRun.join("\n")}` : css, bundle, notes, routes, draw, lang0 };
}

const liveKey = (id: string) => `list_${id.replace(/\W/g, "_")}`;

export function buildHtmlSite(input: Project, opts: { variants?: Record<string, { w: number; path: string }[]>; icons?: Record<number, string>; server?: boolean } = {}): HtmlSite {
  const { project, react, heads, notFoundHead, common, site, css, bundle, notes, routes, draw, lang0 } = prepareSite(input, opts);
  const files: Record<string, string> = {};
  const pages: string[] = [];
  for (const r of routes) {
    const segs = r.path.split("/").filter(Boolean);
    const root = segs.length ? "../".repeat(segs.length) : "./";
    const head = heads.get(r.path) ?? `<title>${esc(input.name)}</title>`;
    const pageData = { root, ...(opts.server ? { server: true } : {}), nodes: draw(r.ids), load: r.triggers };
    const doc = `<!doctype html>
<html lang="${esc(r.lang || lang0)}"${r.dir === "rtl" ? ' dir="rtl"' : ""}>
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="generator" content="JXCode" />
${relativize(head, root)}
    ${relativize(common, root)}
    <link rel="stylesheet" href="${root}styles.css" />
  </head>
  <body>
    <div id="root">${relativize(r.html, root)}</div>
    ${jsonTag("wren-page", pageData)}${bundle ? `\n    ${jsonTag("wren-bundle", bundle)}\n    <script src="${root}wren-logic.js" defer></script>` : ""}
    <script src="${root}wren.js" defer></script>${site.bodyCode?.trim() ? `\n    ${site.bodyCode.trim()}` : ""}
  </body>
</html>
`;
    files[segs.length ? `${segs.map((s) => decodeURIComponentSafe(s).replace(/[\\/:*?"<>|]/g, "-")).join("/")}/index.html` : "index.html"] = doc;
    pages.push(r.path);
  }
  // Not found: the project's own 404 page when it has one.
  const nfPage = site.notFound ? project.pages.find((p) => p.id === site.notFound) : undefined;
  const nfHtml = nfPage ? routes.find((r) => r.path === nfPage.route)?.html : undefined;
  files["404.html"] = `<!doctype html>
<html lang="${esc(lang0)}">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
${relativize(notFoundHead, "/")}
    ${common}
    <link rel="stylesheet" href="/styles.css" />
  </head>
  <body>
    <div id="root">${nfHtml ?? `<main style="min-height:70vh;display:grid;place-items:center;text-align:center;padding:48px 24px"><div><h1 class="el-heading el-h1">Page not found</h1><p class="el-text"><a class="el-link" href="/">Go to the home page</a></p></div></main>`}</div>
    ${jsonTag("wren-page", { root: "/", nodes: {}, load: [] })}
    <script src="/wren.js" defer></script>
  </body>
</html>
`;
  // styles.css sits at the top of the site: its file links are relative to it.
  files["styles.css"] = css.replace(/url\((["']?)\/(?!\/)/g, "url($1");
  files["wren.js"] = WREN_SITE_JS;
  if (bundle) files["wren-logic.js"] = WREN_LOGIC_JS;
  for (const k of ["public/robots.txt", "public/sitemap.xml", "public/_redirects", "public/manifest.webmanifest"]) if (react[k]) files[k.slice(7)] = react[k]!;
  files["README.md"] = readme(input, pages, notes);
  return { files, notes, pages };
}

function decodeURIComponentSafe(s: string) { try { return decodeURIComponent(s); } catch { return s; } }

/** Draw every route, collecting the layers wren.js needs per page + the page's load / timer triggers. */
export function renderSiteWithIds(project: Project, native = false) {
  const g = globalThis as { __wrenStatic?: { ids: Set<string>; native?: boolean; rows?: Record<string, unknown[]> } };
  const out: { path: string; html: string; lang: string; dir: string; ids: Set<string>; triggers: string[]; rows: Record<string, unknown[]> }[] = [];
  g.__wrenStatic = { ids: new Set(), native, rows: {} };
  try {
    for (const r of renderSite(project)) {
      out.push({ path: r.path, html: r.html, lang: r.lang, dir: r.dir, ids: new Set(r.ids ?? []), triggers: (r.page.triggers ?? []).filter((t) => t.kind === "load").map((t) => t.action), rows: r.rows ?? {} });
    }
  } finally { delete g.__wrenStatic; }
  return out;
}

/** v1.1u: component masters drawn once in native mode, with a token where each prop goes; plus the layers they need. */
export function renderComponentTemplates(project: Project, ids: string[], tokenOf: (id: string, key: string) => string, locale: string) {
  const g = globalThis as { __wrenStatic?: { ids: Set<string>; native?: boolean; rows?: Record<string, unknown[]> } };
  const out = new Map<string, { markup: string; ids: Set<string> }>();
  try {
    for (const id of ids) {
      const def = project.components?.find((c) => c.id === id);
      if (!def) continue;
      g.__wrenStatic = { ids: new Set(), native: true, rows: {} };
      const markup = renderComponentMarkup(project, id, Object.fromEntries(def.props.map((p) => [p.key, tokenOf(id, p.key)])), locale);
      const used = new Set([...g.__wrenStatic.ids].filter((x) => x !== "__wren_tpl"));
      out.set(id, { markup, ids: used });
    }
  } finally { delete g.__wrenStatic; }
  return out;
}

function readme(p: Project, pages: string[], notes: string[]): string {
  return `# ${p.name}

Exported from Wren as a plain HTML / CSS site: no build step, no framework.

## Open it
- Double-click \`index.html\`, or serve the folder: \`npx serve .\` (or \`python3 -m http.server\`).
- Put it online by uploading the folder to any static host: Netlify (drag and drop), GitHub Pages, Cloudflare Pages, S3, your own server.

## What's inside
- One folder per page with an \`index.html\` (${pages.length} page${pages.length === 1 ? "" : "s"}), each with its own title, description and share card.
- \`styles.css\`: the theme, every layer's styles and breakpoints, uploaded fonts.
- \`assets/\`: your uploaded images, fonts and files.
- \`wren.js\`: motion (appear on scroll, parallax, hover + cursor effects), tabs, FAQs, carousels, counters, typewriters, countdowns, modals and forms.${p.logic.actions.length ? "\n- `wren-logic.js`: your actions, variables and formulas (the same engine Wren's iOS + Android apps use)." : ""}
- \`sitemap.xml\`, \`robots.txt\`, \`_redirects\` (Netlify), \`404.html\`.

Pages work without JavaScript too: links, menus and accordions are plain HTML.

## Forms
Forms send JSON to the endpoint set on them in Wren (Formspree, Basin, a webhook…). Without one they just say thanks.
${notes.length ? `\n## Notes\n${notes.map((n) => `- ${n}`).join("\n")}\n` : ""}`;
}
