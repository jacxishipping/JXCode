import { fillSlugs, isMultilingual, liveRows, localesOf, localizedPath, splitLocale } from "./v08b.ts";
import type { Page, PageMeta, Project, Redirect, SiteSettings } from "./types.ts";
import { fillRoute, routeParams, rowsOf, type Row } from "./cms.ts";
import { walkNode } from "./walk.ts";

/** v0.8 SEO: page titles + share cards, structured data, sitemap, robots, redirects, the 404 page. Shared by the canvas previews and the compiler. */

export const siteOf = (p: Project): SiteSettings => p.site ?? {};

const prune = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== "" && !(Array.isArray(v) && !v.length))) as T;

export function updateSite(p: Project, patch: Partial<SiteSettings>): Project {
  const site = prune({ ...siteOf(p), ...patch });
  return { ...p, version: p.version + 1, site: Object.keys(site).length ? site : undefined };
}

export function updatePageMeta(p: Project, pageId: string, patch: Partial<PageMeta>): Project {
  return { ...p, version: p.version + 1, pages: p.pages.map((pg) => (pg.id === pageId ? { ...pg, meta: prune({ ...pg.meta, ...patch }) } : pg)) };
}

/** {field} placeholders from a CMS item. Unknown fields become "". */
export function fillFields(text: string, item?: Record<string, unknown> | null, escape: (s: string) => string = (s) => s): string {
  if (!item) return text;
  return text.replace(/\{([a-zA-Z_][\w]*)\}/g, (_m, k: string) => (item[k] === undefined || item[k] === null ? "" : escape(String(item[k]))));
}

/** Text fields of the CMS page's collection, for placeholder chips. */
export function placeholderFields(p: Project, pg: Page): { key: string; label: string; type: string }[] {
  const col = pg.collection ? p.data.collections.find((c) => c.id === pg.collection) : undefined;
  return col ? col.fields.map((f) => ({ key: f.key, label: f.label, type: f.type })) : [];
}

const firstText = (p: Project, pg: Page, prefer: string[]): string | undefined => {
  const fields = placeholderFields(p, pg);
  return (prefer.map((k) => fields.find((f) => f.key === k)).find(Boolean) ?? fields.find((f) => f.type === "text"))?.key;
};

/**
 * Browser tab + search result title.
 * - An explicit page title wins ({field} placeholders filled on CMS pages); the site template wraps it (not on the home page).
 * - Otherwise: the CMS item's title field or the page name, then "| <project>" (the v0.7 behaviour) or the template.
 */
export function pageTitle(p: Project, pg: Page, item?: Record<string, unknown> | null): string {
  const template = siteOf(p).titleTemplate?.trim();
  const explicit = fillFields(pg.meta?.title?.trim() ?? "", item).trim();
  let base = explicit;
  if (!base && item) { const k = firstText(p, pg, ["title", "name", "headline"]); if (k) base = String(item[k] ?? "").trim(); }
  base ||= pg.name;
  if (pg.route === "/") return explicit || (template ? p.name : `${pg.name} | ${p.name}`);
  if (!template) return explicit || `${base} | ${p.name}`;
  return template.includes("%s") ? template.replace("%s", base) : `${base} ${template}`;
}

export function pageDescription(p: Project, pg: Page, item?: Record<string, unknown> | null): string {
  return fillFields(pg.meta?.description ?? "", item).trim() || (siteOf(p).description ?? "").trim();
}

export function pageImage(p: Project, pg: Page, item?: Record<string, unknown> | null): string {
  return fillFields(pg.meta?.ogImage ?? "", item).trim() || (siteOf(p).ogImage ?? "").trim();
}

export function absoluteUrl(base: string | undefined, path: string): string {
  if (/^https?:\/\//i.test(path) || !base) return path;
  return base.replace(/\/+$/, "") + (path.startsWith("/") ? path : `/${path}`);
}

export interface HeadTag { tag: "meta" | "link" | "script"; attrs: Record<string, string>; content?: string }
export interface HeadData { title: string; tags: HeadTag[] }

const jsonEscape = (s: string) => JSON.stringify(s).slice(1, -1);

/** JSON-LD with {field} placeholders filled (JSON-escaped). null when it isn't valid JSON. */
export function structuredData(schema: string | undefined, item?: Record<string, unknown> | null): string | null {
  const raw = (schema ?? "").trim();
  if (!raw) return null;
  try { return JSON.stringify(JSON.parse(fillFields(raw, item ?? { __: "" }, jsonEscape))); } catch { return null; }
}

/** Everything that goes in a page's <head>: title, description, canonical, robots, Open Graph, Twitter, JSON-LD. */
export function headFor(p: Project, pg: Page, opts: { item?: Record<string, unknown> | null; path?: string; url?: (src: string) => string } = {}): HeadData {
  const site = siteOf(p);
  const item = opts.item ?? null;
  const title = pageTitle(p, pg, item);
  const desc = pageDescription(p, pg, item);
  const rawImg = pageImage(p, pg, item);
  // "{image}" stays a placeholder (filled + made absolute at runtime); real paths become absolute URLs now.
  const img = !rawImg ? "" : /^\{\w+\}$/.test(rawImg) ? rawImg : absoluteUrl(site.url, opts.url ? opts.url(rawImg) : rawImg);
  const path = opts.path ?? fillRoute(pg.route, item);
  const url = site.url ? absoluteUrl(site.url, path) : "";
  const tags: HeadTag[] = [];
  const meta = (attrs: Record<string, string>) => tags.push({ tag: "meta", attrs });
  if (desc) meta({ name: "description", content: desc });
  const canonical = pg.meta?.canonical?.trim() || url;
  if (canonical) tags.push({ tag: "link", attrs: { rel: "canonical", href: canonical } });
  if (pg.meta?.noindex || pg.id === site.notFound) meta({ name: "robots", content: "noindex" });
  meta({ property: "og:title", content: title });
  if (desc) meta({ property: "og:description", content: desc });
  meta({ property: "og:type", content: pg.collection ? "article" : "website" });
  if (url) meta({ property: "og:url", content: url });
  if (img) meta({ property: "og:image", content: img });
  meta({ property: "og:site_name", content: p.name });
  meta({ name: "twitter:card", content: img ? "summary_large_image" : "summary" });
  const ld = structuredData(pg.meta?.schema, item);
  if (ld) tags.push({ tag: "script", attrs: { type: "application/ld+json" }, content: ld });
  // Multilingual: the same page in every language (hreflang), so search engines send people to theirs.
  if (isMultilingual(p) && site.url) {
    const bare = splitLocale(p, path).path;
    for (const l of localesOf(p)) tags.push({ tag: "link", attrs: { rel: "alternate", hreflang: l.code, href: absoluteUrl(site.url, localizedPath(p, bare, l.code)) } });
    tags.push({ tag: "link", attrs: { rel: "alternate", hreflang: "x-default", href: absoluteUrl(site.url, bare) } });
  }
  return { title, tags };
}

const escAttr = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escText = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Static HTML for a HeadData (prerendered pages, index.html). Managed tags carry data-head so the runtime can swap them. */
export function headHtml(h: HeadData, indent = "    "): string {
  const tag = (t: HeadTag) => {
    const a = Object.entries(t.attrs).map(([k, v]) => ` ${k}="${escAttr(v)}"`).join("");
    return t.tag === "script" ? `<script${a} data-head>${(t.content ?? "").replace(/<\/script/gi, "<\\/script")}</script>` : `<${t.tag}${a} data-head />`;
  };
  return [`<title>${escText(h.title)}</title>`, ...h.tags.map(tag)].map((l) => indent + l).join("\n");
}

/** Every concrete URL: static pages plus one per CMS item (from the collection's rows). */
export function concreteRoutes(p: Project): { path: string; page: Page; item: Row | null }[] {
  const out: { path: string; page: Page; item: Row | null }[] = [];
  for (const pg of p.pages) {
    if (!pg.collection) { if (!routeParams(pg.route).length) out.push({ path: pg.route, page: pg, item: null }); continue; }
    const key = routeParams(pg.route)[0];
    if (!key) continue;
    const col = p.data.collections.find((c) => c.id === pg.collection);
    // Published items only: drafts never get a page, scheduled ones join after their time (next build).
    for (const row of liveRows(rowsOf(col ? fillSlugs(col) : col))) {
      if (String(row[key] ?? "").trim()) out.push({ path: fillRoute(pg.route, row), page: pg, item: row });
    }
  }
  return out;
}

/** URLs that belong in the sitemap: not noindex, not members-only, not the 404 page. */
export function sitemapRoutes(p: Project) {
  const site = siteOf(p);
  return concreteRoutes(p).filter((r) => !r.page.meta?.noindex && !r.page.access && r.page.id !== site.notFound);
}

export function sitemapXml(p: Project, today = new Date().toISOString().slice(0, 10)): string | null {
  const site = siteOf(p);
  if (!site.url || site.sitemap === false) return null;
  if (isMultilingual(p)) {
    const urls = sitemapRoutes(p).flatMap((r) => {
      const alts = localesOf(p).map((l) => `<xhtml:link rel="alternate" hreflang="${l.code}" href="${escAttr(absoluteUrl(site.url, localizedPath(p, r.path, l.code)))}"/>`).join("");
      return localesOf(p).map((l) => `  <url><loc>${escText(absoluteUrl(site.url, localizedPath(p, r.path, l.code)))}</loc><lastmod>${today}</lastmod>${alts}</url>`);
    });
    return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls.join("\n")}\n</urlset>\n`;
  }
  const urls = sitemapRoutes(p).map((r) => `  <url><loc>${escText(absoluteUrl(site.url, r.path))}</loc><lastmod>${today}</lastmod></url>`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`;
}

export function robotsTxt(p: Project): string {
  const site = siteOf(p);
  const extra = (site.robots ?? "").trim();
  const lines = ["User-agent: *", "Allow: /", ...(extra ? [extra] : [])];
  if (site.url && site.sitemap !== false) lines.push("", `Sitemap: ${absoluteUrl(site.url, "/sitemap.xml")}`);
  return lines.join("\n") + "\n";
}

// ---------- redirects ----------

const wildcard = (from: string) => from.endsWith("/*");

/** Netlify _redirects: your redirects first, then the single-page-app fallback. */
export function netlifyRedirects(p: Project): string {
  const rules = (siteOf(p).redirects ?? []).map((r) => `${r.from}  ${wildcard(r.from) ? r.to.replace(/\*$/, ":splat") : r.to}  ${r.permanent === false ? 302 : 301}`);
  return [...rules, "/*  /index.html  200"].join("\n") + "\n";
}

/** vercel.json: redirects + the single-page-app rewrite (files like /about/index.html still win). */
export function vercelConfig(p: Project): Record<string, unknown> {
  const redirects = (siteOf(p).redirects ?? []).map((r) => ({
    source: wildcard(r.from) ? r.from.replace(/\/\*$/, "/:path*") : r.from,
    destination: wildcard(r.from) ? r.to.replace(/\*$/, ":path*") : r.to,
    permanent: r.permanent !== false,
  }));
  return { ...(redirects.length ? { redirects } : {}), rewrites: [{ source: "/(.*)", destination: "/index.html" }] };
}

export function addRedirect(p: Project, r: Redirect): Project {
  return updateSite(p, { redirects: [...(siteOf(p).redirects ?? []), r] });
}
export function updateRedirect(p: Project, index: number, patch: Partial<Redirect>): Project {
  return updateSite(p, { redirects: (siteOf(p).redirects ?? []).map((r, i) => (i === index ? { ...r, ...patch } : r)) });
}
export function removeRedirect(p: Project, index: number): Project {
  return updateSite(p, { redirects: (siteOf(p).redirects ?? []).filter((_, i) => i !== index) });
}

// ---------- structured data presets ----------

const CTX = "https://schema.org";
const ph = (k: string | undefined) => (k ? `{${k}}` : "");

export const SCHEMA_PRESETS: { id: string; label: string; build: (p: Project, pg: Page) => Record<string, unknown> }[] = [
  { id: "organization", label: "Organization", build: (p) => ({ "@context": CTX, "@type": "Organization", name: p.name, url: siteOf(p).url ?? "", logo: "" }) },
  { id: "localBusiness", label: "Local business", build: (p) => ({ "@context": CTX, "@type": "LocalBusiness", name: p.name, url: siteOf(p).url ?? "", telephone: "", address: { "@type": "PostalAddress", streetAddress: "", addressLocality: "", postalCode: "", addressCountry: "" }, openingHours: "Mo-Fr 09:00-18:00" }) },
  { id: "article", label: "Article / blog post", build: (p, pg) => ({ "@context": CTX, "@type": "BlogPosting", headline: pg.collection ? ph(firstText(p, pg, ["title", "name"])) : pg.name, datePublished: pg.collection ? ph(placeholderFields(p, pg).find((f) => f.type === "date")?.key) : "", image: pg.collection ? ph(placeholderFields(p, pg).find((f) => f.type === "image")?.key) : "", author: { "@type": "Person", name: "" } }) },
  { id: "product", label: "Product", build: (p, pg) => ({ "@context": CTX, "@type": "Product", name: pg.collection ? ph(firstText(p, pg, ["name", "title"])) : pg.name, description: "", image: pg.collection ? ph(placeholderFields(p, pg).find((f) => f.type === "image")?.key) : "", offers: { "@type": "Offer", price: pg.collection ? ph(placeholderFields(p, pg).find((f) => f.type === "currency" || f.type === "number")?.key) : "", priceCurrency: "INR", availability: "https://schema.org/InStock" } }) },
  { id: "event", label: "Event", build: (p, pg) => ({ "@context": CTX, "@type": "Event", name: pg.name === "Home" ? p.name : pg.name, startDate: "", endDate: "", eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode", location: { "@type": "Place", name: "", address: "" } }) },
  { id: "faq", label: "FAQ (from this page's FAQ blocks)", build: (_p, pg) => {
    const qa: { q: string; a: string }[] = [];
    for (const v of walkNode(pg.root, pg.id, "")) if (v.node.type === "block.faq") for (const it of (v.node.props.items as { q?: string; a?: string }[] | undefined) ?? []) if (it.q) qa.push({ q: it.q, a: it.a ?? "" });
    return { "@context": CTX, "@type": "FAQPage", mainEntity: qa.map((x) => ({ "@type": "Question", name: x.q, acceptedAnswer: { "@type": "Answer", text: x.a } })) };
  } },
  { id: "website", label: "Website", build: (p) => ({ "@context": CTX, "@type": "WebSite", name: p.name, url: siteOf(p).url ?? "" }) },
];

/** Search snippet lengths Google shows before cutting off. */
export const TITLE_MAX = 60;
export const DESCRIPTION_MAX = 160;

const LANG_RE = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/;
const URL_RE = /^https?:\/\/[^\s/$.?#][^\s]*$/i;
const PATH_RE = /^\/[^\s]*$/;

/** SEO + site checks, fed into validateProject. */
export function seoIssues(p: Project): { level: "error" | "warning"; path: string; message: string }[] {
  const out: { level: "error" | "warning"; path: string; message: string }[] = [];
  const err = (path: string, message: string) => out.push({ level: "error", path, message });
  const warn = (path: string, message: string) => out.push({ level: "warning", path, message });
  const site = siteOf(p);
  if (site.url && !URL_RE.test(site.url)) err("site.url", `Site URL "${site.url}" should look like https://example.com`);
  if (site.lang && !LANG_RE.test(site.lang)) err("site.lang", `"${site.lang}" isn't a language code (try en, hi or en-IN)`);
  if (site.themeColor && !/^#[0-9a-f]{3,8}$/i.test(site.themeColor)) warn("site.themeColor", "Theme color should be a hex color");
  if (site.titleTemplate && !site.titleTemplate.includes("%s")) warn("site.titleTemplate", 'Title template has no "%s", so every page gets the same ending without its own title in front');
  if (site.notFound) {
    const pg = p.pages.find((x) => x.id === site.notFound);
    if (!pg) err("site.notFound", "The 404 page was deleted: pick another in Settings → SEO");
    else if (pg.collection) err("site.notFound", "A CMS page can't be the 404 page");
    else if (pg.route === "/") err("site.notFound", "The home page can't be the 404 page");
  }
  const seen = new Set<string>();
  for (const [i, r] of (site.redirects ?? []).entries()) {
    const at = `site.redirects[${i}]`;
    if (!PATH_RE.test(r.from)) err(at, `Redirect "${r.from}" must start with /`);
    else if (r.from.includes("*") && !wildcard(r.from)) err(at, `Use * only at the end of a redirect, like /blog/*`);
    if (!PATH_RE.test(r.to) && !URL_RE.test(r.to)) err(at, `Redirect target "${r.to}" must start with / or http(s)://`);
    if (r.from === r.to) err(at, `Redirect ${r.from} points at itself`);
    if (seen.has(r.from)) err(at, `Two redirects start at ${r.from}`);
    seen.add(r.from);
    if (p.pages.some((pg) => pg.route === r.from)) warn(at, `Redirect ${r.from} hides the page at that address`);
  }
  for (const r of site.redirects ?? []) if (seen.has(r.to) && r.to !== r.from) warn("site.redirects", `${r.from} → ${r.to} → … is a redirect chain; point it at the final page`);
  if ((site.ogImage || p.pages.some((pg) => pg.meta?.ogImage)) && !site.url) warn("site.url", "Share images need your site URL (Settings → SEO) so links show a preview");
  for (const [i, pg] of p.pages.entries()) {
    const at = `pages[${i}].meta`;
    const m = pg.meta ?? {};
    if (m.schema?.trim() && !structuredData(m.schema)) err(`${at}.schema`, `Structured data on "${pg.name}" isn't valid JSON`);
    if (m.canonical && !URL_RE.test(m.canonical)) err(`${at}.canonical`, `Canonical URL on "${pg.name}" must be a full https:// address`);
    if (!pg.collection && pageTitle(p, pg).length > TITLE_MAX) warn(`${at}.title`, `"${pg.name}" title is over ${TITLE_MAX} characters, search results will cut it off`);
    if (!pg.collection && (m.description ?? "").length > DESCRIPTION_MAX) warn(`${at}.description`, `"${pg.name}" description is over ${DESCRIPTION_MAX} characters`);
    if (pg.route === "/" && m.noindex) warn(`${at}.noindex`, "The home page is hidden from search engines");
  }
  return out;
}
