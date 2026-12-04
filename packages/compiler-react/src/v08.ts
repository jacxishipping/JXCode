import {
  assetPaths, concreteRoutes, customFontFaces, googleFontUrls, headFor, headHtml, isMultilingual, localeDir, localesOf, localizedPath, netlifyRedirects, replaceAssetRefs, robotsTxt, siteOf, sitemapXml, translateProject, vercelConfig,
  type HeadData, type Node, type Project,
} from "../../core/src/index.ts";

/** v0.8 export: uploaded assets (+ responsive copies), fonts, per-page <head>, prerendered SEO pages, sitemap, robots, redirects, icons. */

export interface CompileOptions {
  /** Public path per asset id. Defaults to /assets/<file name> (see assetPaths). */
  assetPaths?: Record<string, string>;
  /** Resized WebP copies made at export, per asset id. Used for srcset. */
  variants?: Record<string, { w: number; path: string }[]>;
  /** PNG icons made from the favicon at export: size → public path. */
  icons?: Record<number, string>;
  /** Sitemap lastmod (YYYY-MM-DD). Defaults to today. */
  today?: string;
  /** Internal: compiling the translated copy for this language. */
  locale?: string;
}

interface AssetState { paths: Record<string, string>; byPath: Map<string, { w: number; path: string }[]>; widthOf: Map<string, number> }
let STATE: AssetState = { paths: {}, byPath: new Map(), widthOf: new Map() };

/** Swap every "asset:<id>" for its public path and remember the responsive copies for srcset. Compilation is synchronous, so module state is safe. */
export function prepareAssets(p: Project, opts: CompileOptions): Project {
  const paths = { ...assetPaths(p), ...(opts.assetPaths ?? {}) };
  const byPath = new Map<string, { w: number; path: string }[]>();
  const widthOf = new Map<string, number>();
  for (const a of p.assets ?? []) {
    const path = paths[a.id];
    if (!path) continue;
    if (a.width) widthOf.set(path, a.width);
    const v = opts.variants?.[a.id];
    if (v?.length) byPath.set(path, [...v].sort((x, y) => x.w - y.w));
  }
  STATE = { paths, byPath, widthOf };
  return replaceAssetRefs(p, (id) => paths[id]);
}

export const assetPathOf = (id: string) => STATE.paths[id];

/** "a-480w.webp 480w, a-960w.webp 960w, a.jpg 2400w" for an uploaded image with responsive copies, else null. */
export function srcSetOf(src: unknown): string | null {
  if (typeof src !== "string") return null;
  const v = STATE.byPath.get(src);
  if (!v?.length) return null;
  const w = STATE.widthOf.get(src);
  return [...v.map((x) => `${x.path} ${x.w}w`), ...(w ? [`${src} ${w}w`] : [])].join(", ");
}

/** How wide the image shows: its fixed width, or the viewport. */
export function sizesOf(node: Node): string {
  const w = node.style?.width;
  return typeof w === "number" && w > 0 ? `${w}px` : "100vw";
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const iconType = (path: string) => (/\.svg$/i.test(path) ? "image/svg+xml" : /\.ico$/i.test(path) ? "image/x-icon" : /\.jpe?g$/i.test(path) ? "image/jpeg" : /\.webp$/i.test(path) ? "image/webp" : "image/png");

/** index.html: the home page's <head> between markers (scripts/seo.mjs swaps it per page), icons, fonts, analytics, custom code. */
export function indexHtml(p: Project, opts: CompileOptions, extraHead: string): string {
  const site = siteOf(p);
  const home = p.pages.find((x) => x.route === "/") ?? p.pages[0]!;
  const head = headHtml(headFor(p, home, { path: "/" }));
  const pageHead = home.meta?.head?.trim() ? `\n    ${home.meta.head.trim()}` : "";
  const lines: string[] = [];
  if (site.favicon) {
    if (opts.icons?.[32]) lines.push(`<link rel="icon" type="image/png" sizes="32x32" href="${esc(opts.icons[32])}" />`);
    if (!opts.icons?.[32] || /\.svg$/i.test(site.favicon)) lines.push(`<link rel="icon" type="${iconType(site.favicon)}" href="${esc(site.favicon)}" />`);
    if (opts.icons?.[180]) lines.push(`<link rel="apple-touch-icon" href="${esc(opts.icons[180])}" />`);
    if (opts.icons?.[192] && opts.icons?.[512]) lines.push(`<link rel="manifest" href="/manifest.webmanifest" />`);
  }
  lines.push(`<meta name="theme-color" content="${esc(site.themeColor ?? p.theme.colors.background)}" />`);
  const fonts = googleFontUrls(p);
  if (fonts.length) lines.push(`<link rel="preconnect" href="https://fonts.googleapis.com" />`, `<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />`, ...fonts.map((u) => `<link rel="stylesheet" href="${esc(u)}" />`));
  return `<!doctype html>
<html lang="${esc(site.lang ?? "en")}">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <!--head-->
${head}${pageHead}
    <!--/head-->
${lines.map((l) => `    ${l}`).join("\n")}${extraHead}${site.headCode?.trim() ? `\n    ${site.headCode.trim()}` : ""}
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>${site.bodyCode?.trim() ? `\n    ${site.bodyCode.trim()}` : ""}
  </body>
</html>
`;
}

/** Placeholder item for CMS page head templates: every field maps to "{field}", filled at runtime. */
export function placeholderItem(p: Project, collection: string | undefined): Record<string, string> {
  const col = p.data.collections.find((c) => c.id === collection);
  return Object.fromEntries((col?.fields ?? []).map((f) => [f.key, `{${f.key}}`]));
}

/** The head a page component passes to useHead (CMS pages keep {field} placeholders). */
let COMPILE_LOCALE = "";
/** The language being compiled (per-language copies of pages get localized URLs). */
export const setCompileLocale = (code: string) => { COMPILE_LOCALE = code; };

export function pageHeadData(p: Project, pg: Project["pages"][number]): HeadData {
  const at = (route: string) => (COMPILE_LOCALE ? localizedPath(p, route, COMPILE_LOCALE) : route);
  if (!pg.collection) return headFor(p, pg, { path: at(pg.route) });
  return headFor(p, pg, { item: placeholderItem(p, pg.collection), path: at(pg.route.replace(/:([A-Za-z_]\w*)/g, "{$1}")) });
}

const SEO_SCRIPT = `// After \`vite build\`: one HTML file per page with that page's <head> (title, description, share card, structured data),
// so search engines and link previews see the right tags before any JavaScript runs. Generated by Wren.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const ROUTES = __ROUTES__;
const NOT_FOUND = __NOT_FOUND__;

const dist = join(process.cwd(), "dist");
const html = readFileSync(join(dist, "index.html"), "utf8");
const MARK = /<!--head-->[\\s\\S]*?<!--\\/head-->/;
if (!MARK.test(html)) {
  console.warn("seo: dist/index.html has no <!--head--> markers, skipping");
  process.exit(0);
}
const withHead = (head, lang, dir) => {
  const out = html.replace(MARK, () => \`<!--head-->\\n\${head}\\n    <!--/head-->\`);
  return lang ? out.replace(/<html[^>]*>/, \`<html lang="\${lang}"\${dir === "rtl" ? ' dir="rtl"' : ""}>\`) : out;
};
const safe = (seg) => decodeURIComponent(seg).replace(/[\\\\/:*?"<>|]/g, "-");
for (const r of ROUTES) {
  const parts = r.path.split("/").filter((s) => s && s !== "." && s !== "..").map(safe);
  const file = parts.length ? join(dist, ...parts, "index.html") : join(dist, "index.html");
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, withHead(r.head, r.lang, r.dir));
}
writeFileSync(join(dist, "404.html"), withHead(NOT_FOUND));
console.log(\`seo: wrote \${ROUTES.length} page\${ROUTES.length === 1 ? "" : "s"} + 404.html\`);
`;

/** Prerender script, robots.txt, sitemap.xml, Netlify _redirects, vercel.json, web manifest. */
export function seoFiles(p: Project, opts: CompileOptions): Record<string, string> {
  const files: Record<string, string> = {};
  const site = siteOf(p);
  const routes: { path: string; head: string; lang?: string; dir?: string }[] = concreteRoutes(p).map((r) => {
    const own = r.page.meta?.head?.trim();
    return { path: r.path, head: headHtml(headFor(p, r.page, { item: r.item, path: r.path })) + (own ? `\n    ${own}` : ""), ...(isMultilingual(p) ? { lang: localesOf(p)[0]!.code, dir: localeDir(p, localesOf(p)[0]!.code) } : {}) };
  });
  // Every other language: the translated page at /<code>/…, with its own <head> and <html lang/dir>.
  if (isMultilingual(p)) for (const l of localesOf(p).slice(1)) {
    const tp = translateProject(p, l.code);
    for (const r of concreteRoutes(tp)) {
      const own = r.page.meta?.head?.trim();
      const path = localizedPath(p, r.path, l.code);
      routes.push({ path, head: headHtml(headFor(tp, r.page, { item: r.item, path })) + (own ? `\n    ${own}` : ""), lang: l.code, dir: localeDir(p, l.code) });
    }
  }
  const nf = site.notFound ? p.pages.find((x) => x.id === site.notFound) : undefined;
  const notFound = headHtml(nf ? headFor(p, nf, { path: nf.route }) : { title: `Not found | ${p.name}`, tags: [{ tag: "meta", attrs: { name: "robots", content: "noindex" } }] });
  files["scripts/seo.mjs"] = SEO_SCRIPT.replace("__ROUTES__", () => JSON.stringify(routes, null, 2)).replace("__NOT_FOUND__", () => JSON.stringify(notFound));
  files["public/robots.txt"] = robotsTxt(p);
  // Phone apps: email sign-in links (Firebase only links to web addresses) land here and are handed to the app.
  if (p.auth?.enabled) files["public/__wren/app-link.html"] = APP_LINK_HTML;
  const sm = sitemapXml(p, opts.today);
  if (sm) files["public/sitemap.xml"] = sm;
  files["public/_redirects"] = netlifyRedirects(p);
  files["vercel.json"] = JSON.stringify(vercelConfig(p), null, 2) + "\n";
  if (site.favicon && opts.icons?.[192] && opts.icons?.[512]) {
    files["public/manifest.webmanifest"] = JSON.stringify({
      name: p.name, short_name: p.name.slice(0, 12), start_url: "/", display: "standalone",
      background_color: p.theme.colors.background, theme_color: site.themeColor ?? p.theme.colors.background,
      icons: [{ src: opts.icons[192], sizes: "192x192", type: "image/png" }, { src: opts.icons[512], sizes: "512x512", type: "image/png", purpose: "any" }],
    }, null, 2) + "\n";
  }
  return files;
}

/** @font-face rules for uploaded fonts (theme.css). */
export const fontFaceCss = (p: Project) => customFontFaces(p, (id) => STATE.paths[id]);

export const V08_CSS = `
.el-picture { display: contents; }
.el-svg { display: inline-flex; line-height: 0; flex-shrink: 0; }
.el-svg > svg { width: 100%; height: 100%; display: block; }
.el-html { display: block; }
.el-html-frame { display: block; width: 100%; border: 0; }

/* v0.8b: photo gallery + language switcher */
.el-gallery { display: grid; grid-template-columns: repeat(var(--g-cols, 3), minmax(0, 1fr)); gap: var(--g-gap, 12px); }
.el-gallery__item { display: block; padding: 0; margin: 0; border: 0; background: var(--color-surface); border-radius: var(--radius-md); overflow: hidden; cursor: zoom-in; }
.el-gallery__item img { display: block; width: 100%; height: 100%; object-fit: cover; transition: transform .35s cubic-bezier(.2,.8,.2,1); }
.el-gallery__item:hover img { transform: scale(1.04); }
.el-gallery__item:focus-visible { outline: 3px solid var(--color-primary); outline-offset: 2px; }
.el-gallery__viewer { position: fixed; inset: 0; z-index: 1000; display: grid; place-items: center; background: rgba(0,0,0,.88); backdrop-filter: blur(6px); cursor: zoom-out; animation: g-in .18s ease-out; }
.el-gallery__viewer img { max-width: min(92vw, 1600px); max-height: 86vh; border-radius: 10px; box-shadow: 0 24px 80px rgba(0,0,0,.5); }
.el-gallery__nav { position: absolute; top: 50%; translate: 0 -50%; width: 48px; height: 48px; border-radius: 999px; border: 0; background: rgba(255,255,255,.14); color: #fff; font-size: 30px; line-height: 1; cursor: pointer; }
.el-gallery__nav:hover { background: rgba(255,255,255,.26); }
.el-gallery__nav.is-prev { left: 18px; }
.el-gallery__nav.is-next { right: 18px; }
.el-gallery__count { position: absolute; bottom: 18px; left: 50%; translate: -50% 0; color: rgba(255,255,255,.85); font: 600 13px/1 var(--font-body, system-ui); letter-spacing: .04em; }
@keyframes g-in { from { opacity: 0; } to { opacity: 1; } }
@media (max-width: 599px) { .el-gallery { grid-template-columns: repeat(var(--g-cols-sm, 2), minmax(0, 1fr)); } }
.locale-switch { display: inline-flex; gap: 4px; padding: 3px; border-radius: 999px; background: var(--color-surface); border: 1px solid var(--color-border); }
.locale-switch a { padding: 6px 12px; border-radius: 999px; color: var(--color-muted); font-weight: 600; font-size: 14px; text-decoration: none; }
.locale-switch a[aria-current="true"] { background: var(--color-primary); color: var(--color-onPrimary, #fff); }
.locale-select { appearance: none; padding: 8px 32px 8px 12px; border-radius: var(--radius-md); border: 1px solid var(--color-border); background: var(--color-surface) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%23888' stroke-width='3'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E") no-repeat right 10px center; color: var(--color-text); font: inherit; font-weight: 600; }
[dir="rtl"] .el-gallery__nav.is-prev { left: auto; right: 18px; }
[dir="rtl"] .el-gallery__nav.is-next { right: auto; left: 18px; }
`;

export function readmeSeo(p: Project): string {
  const site = siteOf(p);
  const assets = p.assets?.length ?? 0;
  return `
## SEO + sharing

- \`npm run build\` also runs \`scripts/seo.mjs\`: every page (and every CMS item) gets its own \`dist/<page>/index.html\` with the right title, description, share card and structured data, so crawlers and link previews see them without running JavaScript. \`dist/404.html\` is the not-found page.
- \`public/robots.txt\`${site.url ? " and `public/sitemap.xml`" : ""} ship as-is.${site.url ? "" : " Add your site URL in the builder (Settings → SEO) to get a sitemap and absolute share links."}
- Redirects + the single-page fallback: \`vercel.json\` (Vercel) and \`public/_redirects\` (Netlify).
${assets ? `\n## Assets\n\n${assets} uploaded file${assets === 1 ? "" : "s"} in \`public/assets/\`. Large photos also have WebP copies (\`-480w\`, \`-960w\`, \`-1600w\`) used through \`srcset\`, so phones download smaller files.\n` : ""}`;
}

/** Hands an email sign-in link to the phone app (<app>://auth?…); a plain link to the website if it isn't installed. */
export const APP_LINK_HTML = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Opening the app…</title>
<style>body{font:16px/1.5 system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;margin:0;padding:24px;text-align:center;color:#222}a{color:inherit;font-weight:600}</style></head>
<body><main><p>Opening the app…</p><p id="m" hidden>If nothing happens, <a id="a" href="#">tap here to open it</a>, or <a href="/">continue on the website</a>.</p></main>
<script>(function(){var q=new URLSearchParams(location.search),app=q.get("app")||"";if(!/^[a-z][a-z0-9+.-]{1,40}$/.test(app)){location.replace("/");return}q.delete("app");var to=app+"://auth?"+q.toString();document.getElementById("a").href=to;location.replace(to);setTimeout(function(){document.getElementById("m").hidden=false},1200)})();</script></body></html>
`;
