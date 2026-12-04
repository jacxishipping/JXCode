import type { Asset, AssetFolder, AssetKind, Project } from "./types.ts";
import { newId } from "./walk.ts";

/**
 * v0.8 assets: images, SVGs, fonts, videos and files uploaded into a project.
 * Metadata lives in project.assets; the bytes live in the studio's asset store. Anything that takes a URL can hold "asset:<id>".
 */

export const ASSET_PREFIX = "asset:";
export const assetRef = (id: string) => `${ASSET_PREFIX}${id}`;
export const isAssetRef = (v: unknown): v is string => typeof v === "string" && v.startsWith(ASSET_PREFIX);
export const assetIdOf = (v: unknown): string | null => (isAssetRef(v) ? v.slice(ASSET_PREFIX.length) : null);
export const assetById = (p: Project, id: string | null | undefined): Asset | undefined => (id ? (p.assets ?? []).find((a) => a.id === id) : undefined);

export const ASSET_KINDS: { id: AssetKind; label: string; plural: string }[] = [
  { id: "image", label: "Image", plural: "Images" },
  { id: "svg", label: "SVG", plural: "SVGs" },
  { id: "font", label: "Font", plural: "Fonts" },
  { id: "video", label: "Video", plural: "Videos" },
  { id: "file", label: "File", plural: "Files" },
];

/** 25 MB per file keeps the on-device store healthy. */
export const MAX_ASSET_BYTES = 25 * 1024 * 1024;

const EXT_KIND: Record<string, AssetKind> = {
  svg: "svg", png: "image", jpg: "image", jpeg: "image", gif: "image", webp: "image", avif: "image", ico: "image",
  woff2: "font", woff: "font", ttf: "font", otf: "font",
  mp4: "video", webm: "video", mov: "video", m4v: "video",
  pdf: "file", zip: "file", txt: "file", csv: "file", json: "file", md: "file", doc: "file", docx: "file", xls: "file", xlsx: "file", ppt: "file", pptx: "file", mp3: "file", wav: "file", ogg: "file",
};
export const extOf = (name: string) => (/\.([a-z0-9]+)$/i.exec(name)?.[1] ?? "").toLowerCase();

/** What kind of asset a file is, or null when we don't take it. */
export function assetKindFor(mime: string, name: string): AssetKind | null {
  const ext = extOf(name);
  if (mime === "image/svg+xml" || ext === "svg") return "svg";
  if (EXT_KIND[ext]) return EXT_KIND[ext]!;
  if (mime.startsWith("image/")) return "image";
  if (mime.startsWith("font/")) return "font";
  if (mime.startsWith("video/")) return "video";
  if (mime.startsWith("audio/") || mime === "application/pdf") return "file";
  return null;
}

export const ACCEPT_ASSETS = "image/*,video/*,.svg,.woff2,.woff,.ttf,.otf,.pdf,.zip,.txt,.csv,.json,.md,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.mp3,.wav,.ogg";

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

const bump = (p: Project): Project => ({ ...p, version: p.version + 1 });

export function addAsset(p: Project, a: Omit<Asset, "id" | "created"> & { id?: string; created?: number }): { project: Project; id: string } {
  const id = a.id ?? newId("ast");
  const asset: Asset = { ...a, id, created: a.created ?? Date.now() };
  return { project: bump({ ...p, assets: [...(p.assets ?? []), asset] }), id };
}

export function updateAsset(p: Project, id: string, patch: Partial<Omit<Asset, "id">>): Project {
  if (!assetById(p, id)) return p;
  const clean = { ...patch };
  if (clean.name !== undefined) clean.name = clean.name.trim() || "file";
  return bump({ ...p, assets: (p.assets ?? []).map((a) => (a.id === id ? { ...a, ...clean } : a)) });
}

/** Removes the asset (and any font family made from it). Places that used it keep the dead reference so the issues panel can point at them. */
export function removeAsset(p: Project, id: string): Project {
  return bump({ ...p, assets: (p.assets ?? []).filter((a) => a.id !== id), fonts: (p.fonts ?? []).filter((f) => f.asset !== id) });
}

export function addAssetFolder(p: Project, name: string): { project: Project; id: string } {
  const id = newId("fld");
  const folder: AssetFolder = { id, name: name.trim() || "New folder" };
  return { project: bump({ ...p, assetFolders: [...(p.assetFolders ?? []), folder] }), id };
}
export function renameAssetFolder(p: Project, id: string, name: string): Project {
  return bump({ ...p, assetFolders: (p.assetFolders ?? []).map((f) => (f.id === id ? { ...f, name: name.trim() || f.name } : f)) });
}
/** Deleting a folder keeps its files: they move to the top level. */
export function removeAssetFolder(p: Project, id: string): Project {
  return bump({ ...p, assetFolders: (p.assetFolders ?? []).filter((f) => f.id !== id), assets: (p.assets ?? []).map((a) => (a.folder === id ? { ...a, folder: undefined } : a)) });
}

/** Find assets by name, kind and folder ("" = everything, null folder = top level only when filtering by folder). */
export function searchAssets(p: Project, q: { text?: string; kind?: AssetKind | ""; folder?: string | null }): Asset[] {
  const text = (q.text ?? "").trim().toLowerCase();
  return (p.assets ?? [])
    .filter((a) => !q.kind || a.kind === q.kind)
    .filter((a) => q.folder === undefined || (q.folder === null ? !a.folder : a.folder === q.folder))
    .filter((a) => !text || a.name.toLowerCase().includes(text) || (a.alt ?? "").toLowerCase().includes(text))
    .sort((a, b) => b.created - a.created);
}

// ---------- references ----------

const REF_RE = /asset:([A-Za-z0-9_-]+)/g;

/** Every asset id referenced anywhere in a value (props, styles, CMS rows, settings). */
export function collectAssetRefs(value: unknown, out: Set<string> = new Set()): Set<string> {
  if (typeof value === "string") { if (value.includes(ASSET_PREFIX)) for (const m of value.matchAll(REF_RE)) out.add(m[1]!); }
  else if (Array.isArray(value)) for (const v of value) collectAssetRefs(v, out);
  else if (value && typeof value === "object") for (const v of Object.values(value)) collectAssetRefs(v, out);
  return out;
}

/** Where an asset is used, for the asset manager and before deleting. */
export function assetUsage(p: Project, id: string): { where: string; nodeId?: string; pageId?: string }[] {
  const out: { where: string; nodeId?: string; pageId?: string }[] = [];
  const uses = (v: unknown) => collectAssetRefs(v).has(id);
  const visit = (node: Project["pages"][number]["root"], where: string, pageId: string) => {
    if (uses(node.props) || uses(node.style) || uses(node.responsive)) out.push({ where, nodeId: node.id, pageId });
    for (const c of node.children ?? []) visit(c, where, pageId);
  };
  for (const pg of p.pages) {
    visit(pg.root, `Page: ${pg.name}`, pg.id);
    if (uses(pg.meta)) out.push({ where: `SEO: ${pg.name}`, pageId: pg.id });
  }
  for (const c of p.components ?? []) { visit(c.root, `Component: ${c.name}`, `cmp:${c.id}`); if (uses(c.variants)) out.push({ where: `Component: ${c.name}`, pageId: `cmp:${c.id}` }); }
  for (const s of p.styles ?? []) if (uses(s)) out.push({ where: `Class: ${s.name}` });
  for (const c of p.data.collections) if (uses(c.seed)) out.push({ where: `Collection: ${c.name}` });
  if (uses(p.site)) out.push({ where: "Site settings" });
  if (uses(p.theme)) out.push({ where: "Theme" });
  for (const f of p.fonts ?? []) if (f.asset === id) out.push({ where: `Font: ${f.family}` });
  return out;
}

/**
 * Swap "asset:<id>" for a real URL everywhere in a value. Structural sharing: untouched branches keep their identity,
 * so the canvas can resolve the whole project on every edit cheaply.
 */
export function replaceAssetRefs<T>(value: T, urlFor: (id: string) => string | undefined): T {
  if (typeof value === "string") {
    if (!value.includes(ASSET_PREFIX)) return value;
    const next = value.replace(REF_RE, (m, id: string) => urlFor(id) ?? m);
    return (next === value ? value : next) as T;
  }
  if (Array.isArray(value)) {
    let changed = false;
    const out = value.map((v) => { const r = replaceAssetRefs(v, urlFor); if (r !== v) changed = true; return r; });
    return (changed ? out : value) as T;
  }
  if (value && typeof value === "object") {
    let changed = false;
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) { const r = replaceAssetRefs(v, urlFor); if (r !== v) changed = true; out[k] = r; }
    return (changed ? out : value) as T;
  }
  return value;
}

// ---------- export file names ----------

const slugBase = (name: string) => name.replace(/\.[^.]+$/, "").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "file";

/** Stable, unique public paths for every asset: /assets/<name>.<ext> (fonts in /assets/fonts/). */
export function assetPaths(p: Project): Record<string, string> {
  const taken = new Set<string>();
  const out: Record<string, string> = {};
  for (const a of [...(p.assets ?? [])].sort((x, y) => x.created - y.created || x.id.localeCompare(y.id))) {
    const ext = extOf(a.name) || (a.kind === "svg" ? "svg" : a.mime.split("/")[1]?.replace("jpeg", "jpg").replace(/[^a-z0-9]/g, "") || "bin");
    const dir = a.kind === "font" ? "assets/fonts" : "assets";
    let base = slugBase(a.name), n = 2;
    let file = `${dir}/${base}.${ext}`;
    while (taken.has(file)) file = `${dir}/${base}-${n++}.${ext}`;
    taken.add(file);
    out[a.id] = `/${file}`;
  }
  return out;
}

/** Responsive copies made at export (WebP), smaller than the original only. */
export const VARIANT_WIDTHS = [480, 960, 1600];
export function variantWidths(a: Asset | undefined): number[] {
  if (!a || a.kind !== "image" || !a.width || /gif|svg|ico/.test(a.mime)) return [];
  return VARIANT_WIDTHS.filter((w) => w < a.width! * 0.9);
}
export const variantPath = (path: string, w: number) => path.replace(/\.[^./]+$/, "") + `-${w}w.webp`;

/** Icon sizes made from the favicon at export: browser tab, Apple touch icon, Android/PWA. */
export const ICON_SIZES = [32, 180, 192, 512];

// ---------- SVG ----------

/** Strip anything that can run code from an SVG (scripts, event handlers, javascript: links, foreignObject). */
export function sanitizeSvg(raw: string): string {
  let s = String(raw ?? "");
  s = s.replace(/<\?xml[\s\S]*?\?>/gi, "").replace(/<!DOCTYPE[\s\S]*?>/gi, "").replace(/<!--[\s\S]*?-->/g, "");
  s = s.replace(/<script[\s\S]*?<\/script\s*>/gi, "").replace(/<script[^>]*\/>/gi, "");
  s = s.replace(/<foreignObject[\s\S]*?<\/foreignObject\s*>/gi, "");
  s = s.replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "");
  s = s.replace(/\s(href|xlink:href)\s*=\s*("\s*javascript:[^"]*"|'\s*javascript:[^']*')/gi, "");
  s = s.trim();
  const start = s.search(/<svg[\s>]/i);
  if (start < 0) return "";
  s = s.slice(start);
  const end = s.toLowerCase().lastIndexOf("</svg>");
  return end >= 0 ? s.slice(0, end + 6) : s;
}

export const isSvgMarkup = (s: unknown) => typeof s === "string" && /<svg[\s>]/i.test(s);

const NAMED: Record<string, string> = { black: "#000000", white: "#ffffff", red: "#ff0000", green: "#008000", blue: "#0000ff", yellow: "#ffff00", orange: "#ffa500", purple: "#800080", gray: "#808080", grey: "#808080", navy: "#000080", teal: "#008080", maroon: "#800000", silver: "#c0c0c0", lime: "#00ff00", aqua: "#00ffff", fuchsia: "#ff00ff", olive: "#808000" };

/** "#ABC" / "rgb(1,2,3)" / "red" → "#aabbcc". null for none/transparent/currentColor/url(...). */
export function normalizeColor(raw: string): string | null {
  const c = raw.trim().toLowerCase();
  if (!c || c === "none" || c === "transparent" || c === "currentcolor" || c === "inherit" || c.startsWith("url(") || c.startsWith("var(")) return null;
  if (/^#[0-9a-f]{3}$/.test(c)) return `#${c[1]}${c[1]}${c[2]}${c[2]}${c[3]}${c[3]}`;
  if (/^#[0-9a-f]{6}$/.test(c)) return c;
  if (/^#[0-9a-f]{8}$/.test(c)) return c.slice(0, 7);
  const m = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/.exec(c);
  if (m) return "#" + [m[1], m[2], m[3]].map((x) => Math.min(255, Number(x)).toString(16).padStart(2, "0")).join("");
  return NAMED[c] ?? null;
}

const COLOR_ATTR_RE = /(\s(?:fill|stroke|stop-color|flood-color|lighting-color|color)\s*=\s*)("([^"]*)"|'([^']*)')|((?:^|[;{\s"'])(?:fill|stroke|stop-color|flood-color|lighting-color|color)\s*:\s*)([^;}"']+)/gi;

/** Distinct colors an SVG uses, in order of first use. */
export function svgColors(svg: string): string[] {
  const out: string[] = [];
  for (const m of String(svg ?? "").matchAll(COLOR_ATTR_RE)) {
    const raw = m[3] ?? m[4] ?? m[6] ?? "";
    const c = normalizeColor(raw);
    if (c && !out.includes(c)) out.push(c);
  }
  return out;
}

/** Recolor an SVG: map original colors to new ones, or paint everything with the text color (currentColor). */
export function recolorSvg(svg: string, map: Record<string, string>, useTextColor = false): string {
  const swap = (raw: string): string | null => {
    const c = normalizeColor(raw);
    if (!c) return null;
    if (useTextColor) return "currentColor";
    const to = map[c];
    return to && to !== c ? to : null;
  };
  return String(svg ?? "").replace(COLOR_ATTR_RE, (whole, attrHead, quoted, dq, sq, propHead, propVal) => {
    if (attrHead) { const v = dq ?? sq ?? ""; const to = swap(v); return to ? `${attrHead}"${to}"` : whole; }
    const to = swap(String(propVal));
    return to ? `${propHead}${to}` : whole;
  });
}

/** Intrinsic size from width/height or the viewBox. */
export function svgSize(svg: string): { width: number; height: number } | null {
  const head = /<svg[^>]*>/i.exec(String(svg ?? ""))?.[0] ?? "";
  const num = (name: string) => { const m = new RegExp(`\\s${name}\\s*=\\s*["']?([\\d.]+)(px)?["']?`, "i").exec(head); return m ? Number(m[1]) : NaN; };
  const w = num("width"), h = num("height");
  if (w > 0 && h > 0) return { width: w, height: h };
  const vb = /viewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(head);
  return vb ? { width: Number(vb[1]), height: Number(vb[2]) } : null;
}

/** Make the SVG scale with its box: keep the viewBox, drop fixed width/height (adding a viewBox if needed). */
export function fluidSvg(svg: string): string {
  return String(svg ?? "").replace(/<svg([^>]*)>/i, (_m, attrs: string) => {
    let a = attrs;
    if (!/viewBox\s*=/i.test(a)) { const size = svgSize(`<svg${attrs}>`); if (size) a += ` viewBox="0 0 ${size.width} ${size.height}"`; }
    a = a.replace(/\s(width|height)\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "");
    return `<svg${a} width="100%" height="100%">`;
  });
}

/** What the canvas + export draw for an element.svg: sanitized, recolored, scaling with its box. */
export function svgMarkupFor(props: Record<string, unknown>, resolveColor: (v: string) => string = (v) => v): string {
  const colors = (props.colors && typeof props.colors === "object" ? props.colors : {}) as Record<string, string>;
  const map: Record<string, string> = {};
  for (const [from, to] of Object.entries(colors)) if (to) map[from] = resolveColor(to);
  return fluidSvg(recolorSvg(sanitizeSvg(String(props.svg ?? "")), map, !!props.useTextColor));
}
