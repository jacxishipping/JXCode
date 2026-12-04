import type { Collection, ComponentDef, ComponentEvent, Field, FieldType, LocaleDef, Node, Page, Project, Step } from "./types.ts";
import type { Issue } from "./validate.ts";
import { newId, walkNode } from "./walk.ts";
import { rowsOf, type Row } from "./cms.ts";
import { coreRegistry, type Registry } from "./registry.ts";

/* ============================================================
 * v0.8b: grid areas, fluid sizes, variable fonts, CMS field types,
 * drafts + scheduling, languages, component events, shared library, guides.
 * ============================================================ */

// ---------------- Named grid areas ----------------

/** "hero hero side / a b side" (or one row per line) → [["hero","hero","side"],["a","b","side"]] */
export function parseAreas(text: string | undefined): string[][] {
  return String(text ?? "").split(/\n|\//).map((r) => r.trim().replace(/["']/g, "")).filter(Boolean).map((r) => r.split(/\s+/));
}
export const areaNames = (text: string | undefined) => [...new Set(parseAreas(text).flat().filter((x) => x !== "."))];
export const areaColumns = (text: string | undefined) => parseAreas(text)[0]?.length ?? 0;
/** One area per row, in reading order: what phones get unless you set areas there. */
export const stackAreas = (text: string | undefined) => areaNames(text).join(" / ");
/** grid-template-areas value: "hero hero side" "a b side" */
export const areasCss = (text: string | undefined) => parseAreas(text).map((r) => `"${r.join(" ")}"`).join(" ");

/** Every row needs the same number of cells and every name must form one rectangle. */
export function gridAreaProblem(text: string | undefined): string | null {
  const rows = parseAreas(text);
  if (!rows.length) return null;
  if (rows.some((r) => r.length !== rows[0]!.length)) return "Every row of the grid areas needs the same number of cells";
  for (const r of rows) for (const c of r) if (c !== "." && !/^[A-Za-z_][\w-]*$/.test(c)) return `"${c}" isn't a valid area name (letters, numbers, - and _)`;
  for (const name of areaNames(text)) {
    const cells: [number, number][] = [];
    rows.forEach((r, y) => r.forEach((c, x) => { if (c === name) cells.push([x, y]); }));
    const xs = cells.map((c) => c[0]), ys = cells.map((c) => c[1]);
    const w = Math.max(...xs) - Math.min(...xs) + 1, h = Math.max(...ys) - Math.min(...ys) + 1;
    if (w * h !== cells.length) return `Area "${name}" must be a rectangle`;
  }
  return null;
}

// ---------------- Fluid sizes ----------------

/** "fluid(32,64)": grows from 32px on a 390px phone to 64px on a 1280px desktop. */
/** Optional 3rd + 4th numbers: the screen widths it grows between (else the theme's fluid range). */
export const FLUID_RE = /^fluid\(\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*(?:,\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*)?\)$/;
export const fluid = (min: number, max: number, from?: number, to?: number) => (from !== undefined && to !== undefined ? `fluid(${min},${max},${from},${to})` : `fluid(${min},${max})`);
export function parseFluid(v: unknown): { min: number; max: number; from?: number; to?: number } | null {
  const m = typeof v === "string" ? FLUID_RE.exec(v.trim()) : null;
  if (!m) return null;
  return { min: Number(m[1]), max: Number(m[2]), ...(m[3] !== undefined ? { from: Number(m[3]), to: Number(m[4]) } : {}) };
}
const r3 = (n: number) => Math.round(n * 1000) / 1000;
export function fluidCss(min: number, max: number, from = 390, to = 1280): string {
  if (min === max || to <= from) return `${max}px`;
  const slope = (max - min) / (to - from);
  const intercept = min - slope * from;
  return `clamp(${Math.min(min, max)}px, ${r3(intercept)}px + ${r3(slope * 100)}vw, ${Math.max(min, max)}px)`;
}
/** Size at a viewport width (canvas previews, tests). */
export const fluidAt = (min: number, max: number, width: number, from = 390, to = 1280) => Math.min(Math.max(min, max), Math.max(Math.min(min, max), min + ((max - min) * (width - from)) / (to - from)));

// ---------------- Variable fonts ----------------

export interface FontAxis { tag: string; label: string; min: number; max: number; default: number; step?: number }
const AXIS_LABEL: Record<string, string> = { wght: "Weight", wdth: "Width", slnt: "Slant", opsz: "Optical size", ital: "Italic", GRAD: "Grade", SOFT: "Softness", WONK: "Wonky", CASL: "Casual", MONO: "Monospace", CRSV: "Cursive", YTLC: "Lowercase height" };
const ax = (tag: string, min: number, max: number, def: number, step?: number): FontAxis => ({ tag, label: AXIS_LABEL[tag] ?? tag, min, max, default: def, ...(step ? { step } : {}) });
const W = (min: number, max: number) => [ax("wght", min, max, 400)];

/** Google fonts with variable axes (ranges as Google serves them). */
export const VARIABLE_FONTS: Record<string, FontAxis[]> = {
  "Inter": [ax("opsz", 14, 32, 14), ax("wght", 100, 900, 400)],
  "Roboto": [ax("wdth", 75, 100, 100), ax("wght", 100, 900, 400)],
  "Roboto Flex": [ax("opsz", 8, 144, 14), ax("slnt", -10, 0, 0), ax("wdth", 25, 151, 100), ax("wght", 100, 1000, 400), ax("GRAD", -200, 150, 0)],
  "Open Sans": [ax("wdth", 75, 100, 100), ax("wght", 300, 800, 400)],
  "Noto Sans": [ax("wdth", 62.5, 100, 100), ax("wght", 100, 900, 400)],
  "Nunito Sans": [ax("opsz", 6, 12, 12), ax("wdth", 75, 125, 100), ax("wght", 200, 1000, 400), ax("YTLC", 440, 540, 500)],
  "DM Sans": [ax("opsz", 9, 40, 14), ax("wght", 100, 1000, 400)],
  "Archivo": [ax("wdth", 62, 125, 100), ax("wght", 100, 900, 400)],
  "Bricolage Grotesque": [ax("opsz", 12, 96, 14), ax("wdth", 75, 100, 100), ax("wght", 200, 800, 400)],
  "Fredoka": [ax("wdth", 75, 125, 100), ax("wght", 300, 700, 400)],
  "Instrument Sans": [ax("wdth", 75, 100, 100), ax("wght", 400, 700, 400)],
  "Cabin": [ax("wdth", 75, 100, 100), ax("wght", 400, 700, 400)],
  "Cairo": [ax("slnt", -11, 11, 0), ax("wght", 200, 1000, 400)],
  "Fraunces": [ax("opsz", 9, 144, 14), ax("wght", 100, 900, 400), ax("SOFT", 0, 100, 0), ax("WONK", 0, 1, 0, 1)],
  "Recursive": [ax("slnt", -15, 0, 0), ax("wght", 300, 1000, 400), ax("CASL", 0, 1, 0, 0.01), ax("CRSV", 0, 1, 0.5, 0.5), ax("MONO", 0, 1, 0, 0.01)],
  "Montserrat": W(100, 900), "Raleway": W(100, 900), "Work Sans": W(100, 900), "Manrope": W(200, 800), "Rubik": W(300, 900), "Outfit": W(100, 900),
  "Plus Jakarta Sans": W(200, 800), "Sora": W(100, 800), "Urbanist": W(100, 900), "Lexend": W(100, 900), "Figtree": W(300, 900), "Onest": W(100, 900),
  "Albert Sans": W(100, 900), "Red Hat Display": W(300, 900), "Libre Franklin": W(100, 900), "Chivo": W(100, 900), "Exo 2": W(100, 900), "Karla": W(200, 800),
  "Source Sans 3": W(200, 900), "Mulish": W(200, 1000), "Nunito": W(200, 1000), "Heebo": W(100, 900), "Epilogue": W(100, 900), "Public Sans": W(100, 900),
  "Hanken Grotesk": W(100, 900), "Schibsted Grotesk": W(400, 900), "Space Grotesk": W(300, 700), "Josefin Sans": W(100, 700), "Quicksand": W(300, 700),
  "Comfortaa": W(300, 700), "Oswald": W(200, 700), "Playfair Display": W(400, 900), "Lora": W(400, 700),
};
export const variableAxes = (family: string): FontAxis[] | undefined => VARIABLE_FONTS[family.trim()];

/** font-variation-settings value, axes in a stable order. */
export function fontAxesCss(axes: Record<string, number> | undefined): string {
  const e = Object.entries(axes ?? {}).filter(([, v]) => typeof v === "number" && Number.isFinite(v));
  return e.sort(([a], [b]) => axisOrder(a, b)).map(([k, v]) => `"${k.replace(/[^A-Za-z]/g, "").slice(0, 4)}" ${v}`).join(", ");
}
/** Google's order: lowercase axes alphabetically, then uppercase ones. */
const axisOrder = (a: string, b: string) => { const la = a === a.toLowerCase(), lb = b === b.toLowerCase(); return la !== lb ? (la ? -1 : 1) : a < b ? -1 : a > b ? 1 : 0; };

/** ":opsz,wght@14..32,100..900" for a Google request, with the weight axis plus the axes `used`. */
export function axisRequest(family: string, used: Set<string>): string | null {
  const axes = variableAxes(family);
  if (!axes) return null;
  const pick = axes.filter((a) => a.tag === "wght" || used.has(a.tag)).sort((a, b) => axisOrder(a.tag, b.tag));
  if (!pick.length) return null;
  return `:${pick.map((a) => a.tag).join(",")}@${pick.map((a) => `${a.min}..${a.max}`).join(",")}`;
}

// ---------------- CMS field types ----------------

export const FIELD_TYPE_INFO: { id: FieldType; label: string; hint: string }[] = [
  { id: "text", label: "Text", hint: "A line of text" },
  { id: "longText", label: "Long text", hint: "Paragraphs, no formatting" },
  { id: "richText", label: "Rich text", hint: "Headings, bold, links, lists, images (Markdown)" },
  { id: "number", label: "Number", hint: "Any number" },
  { id: "currency", label: "Price", hint: "A money amount" },
  { id: "boolean", label: "Switch", hint: "Yes or no" },
  { id: "date", label: "Date", hint: "A day (YYYY-MM-DD)" },
  { id: "image", label: "Image", hint: "One picture" },
  { id: "gallery", label: "Gallery", hint: "Several pictures" },
  { id: "file", label: "File", hint: "A PDF or any download" },
  { id: "color", label: "Color", hint: "A hex color" },
  { id: "option", label: "Option", hint: "One of a fixed list" },
  { id: "reference", label: "Reference", hint: "One item of another collection" },
  { id: "multiReference", label: "Multi-reference", hint: "Several items of another collection" },
  { id: "slug", label: "Slug", hint: "URL part made from another field" },
  { id: "email", label: "Email", hint: "An email address" },
  { id: "url", label: "Link", hint: "A web address" },
];
export const fieldTypeLabel = (t: FieldType) => FIELD_TYPE_INFO.find((x) => x.id === t)?.label ?? t;
export const fieldTypeHint = (t: FieldType) => FIELD_TYPE_INFO.find((x) => x.id === t)?.hint ?? "";

/** "Hello, Wörld!" → "hello-world" */
export function slugify(s: unknown): string {
  return String(s ?? "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);
}

export function fieldDefault(f: Field): unknown {
  switch (f.type) {
    case "boolean": return false;
    case "number": case "currency": return 0;
    case "gallery": case "multiReference": return [];
    case "color": return "#3D5A80";
    case "option": return f.options?.[0] ?? "";
    default: return "";
  }
}

/** What a record is called in pickers: its first text-like field. */
export function rowLabel(c: Collection | undefined, row: Record<string, unknown> | undefined): string {
  if (!row) return "";
  const f = c?.fields.find((x) => x.type === "text" || x.type === "slug") ?? c?.fields[0];
  const v = f ? row[f.key] : undefined;
  return v === undefined || v === "" ? String(row.id ?? "") : String(v);
}

export const listOf = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : typeof v === "string" && v ? v.split(/\n|,\s*/).map((x) => x.trim()).filter(Boolean) : []);

/** The record(s) a reference field points at. */
export function resolveReference(p: Project, f: Field, value: unknown): Row[] {
  const target = p.data.collections.find((c) => c.id === f.collection);
  if (!target) return [];
  const rows = rowsOf(target);
  return listOf(value).map((id) => rows.find((r) => r.id === id)).filter(Boolean) as Row[];
}

/** Reference fields joined in: { author: {...authorRow}, tags: [{...}, {...}] } (one level, for canvas + export). */
export function withReferences(p: Project, c: Collection | undefined, row: Row): Row {
  if (!c) return row;
  const refs = c.fields.filter((f) => f.type === "reference" || f.type === "multiReference");
  if (!refs.length) return row;
  const out: Row = { ...row };
  for (const f of refs) {
    const hits = resolveReference(p, f, row[f.key]);
    const target = p.data.collections.find((x) => x.id === f.collection);
    if (f.type === "reference") out[f.key] = hits[0] ? { ...hits[0], toString() { return rowLabel(target, hits[0]); } } : null;
    else out[f.key] = hits.map((h) => rowLabel(target, h));
    out[`${f.key}Items`] = hits;
  }
  return out;
}

// ---------------- Drafts + scheduling ----------------

export const STATUS_KEY = "_status";
export const PUBLISH_KEY = "_publishAt";
export type RowStatus = "draft" | "scheduled" | "published";

export function rowStatus(row: Record<string, unknown>, now = Date.now()): RowStatus {
  if (row[STATUS_KEY] === "draft") return "draft";
  const at = row[PUBLISH_KEY];
  if (typeof at === "string" && at && Date.parse(at) > now) return "scheduled";
  return "published";
}
/** What visitors see: no drafts; scheduled items appear at their time. */
export function liveRows<T extends Record<string, unknown>>(rows: T[], now = Date.now()): T[] {
  return rows.filter((r) => rowStatus(r, now) === "published");
}
export function setRowStatus(p: Project, collectionId: string, rowId: string, status: "draft" | "published", publishAt?: string): Project {
  return {
    ...p, version: p.version + 1,
    data: { ...p.data, collections: p.data.collections.map((c) => (c.id !== collectionId ? c : { ...c, seed: rowsOf(c).map((r) => {
      if (r.id !== rowId) return r;
      const out: Record<string, unknown> = { ...r };
      if (status === "draft") out[STATUS_KEY] = "draft"; else delete out[STATUS_KEY];
      if (publishAt) out[PUBLISH_KEY] = publishAt; else delete out[PUBLISH_KEY];
      return out as Row;
    }) })) },
  };
}

/** Fill empty slug fields from their source field (unique per collection). */
export function fillSlugs(c: Collection): Collection {
  const slugFields = c.fields.filter((f) => f.type === "slug");
  if (!slugFields.length) return c;
  const rows = rowsOf(c);
  for (const f of slugFields) {
    const seen = new Set<string>();
    for (const r of rows) {
      let v = String(r[f.key] ?? "") || slugify(f.from ? r[f.from] : r.id);
      let base = v || "item", n = 2;
      v = base;
      while (seen.has(v)) v = `${base}-${n++}`;
      seen.add(v);
      r[f.key] = v;
    }
  }
  return { ...c, seed: rows };
}

// ---------------- Languages ----------------

export const LOCALE_PRESETS: LocaleDef[] = [
  { code: "en", name: "English" }, { code: "es", name: "Español" }, { code: "fr", name: "Français" }, { code: "de", name: "Deutsch" }, { code: "it", name: "Italiano" },
  { code: "pt", name: "Português" }, { code: "nl", name: "Nederlands" }, { code: "sv", name: "Svenska" }, { code: "pl", name: "Polski" }, { code: "tr", name: "Türkçe" },
  { code: "ru", name: "Русский" }, { code: "uk", name: "Українська" }, { code: "ar", name: "العربية", dir: "rtl" }, { code: "he", name: "עברית", dir: "rtl" },
  { code: "fa", name: "فارسی", dir: "rtl" }, { code: "ur", name: "اردو", dir: "rtl" }, { code: "hi", name: "हिन्दी" }, { code: "bn", name: "বাংলা" }, { code: "ta", name: "தமிழ்" },
  { code: "te", name: "తెలుగు" }, { code: "mr", name: "मराठी" }, { code: "gu", name: "ગુજરાતી" }, { code: "ja", name: "日本語" }, { code: "ko", name: "한국어" },
  { code: "zh-CN", name: "简体中文" }, { code: "zh-TW", name: "繁體中文" }, { code: "id", name: "Bahasa Indonesia" }, { code: "vi", name: "Tiếng Việt" }, { code: "th", name: "ไทย" },
];
const RTL = new Set(["ar", "he", "fa", "ur"]);
export const localeInfo = (code: string): LocaleDef => LOCALE_PRESETS.find((l) => l.code === code) ?? { code, name: code, ...(RTL.has(code.split("-")[0]!) ? { dir: "rtl" as const } : {}) };

export const localesOf = (p: Project): LocaleDef[] => p.i18n?.locales ?? [];
export const defaultLocale = (p: Project): string => p.i18n?.locales[0]?.code ?? p.site?.lang ?? "en";
export const isMultilingual = (p: Project) => (p.i18n?.locales.length ?? 0) > 1;
export const localeDir = (p: Project, code: string) => localesOf(p).find((l) => l.code === code)?.dir ?? localeInfo(code).dir ?? "ltr";

export function addLocale(p: Project, code: string): Project {
  const c = code.trim();
  if (!/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})?$/.test(c)) throw new Error("Use a language code like fr, pt or zh-CN");
  const cur = p.i18n?.locales.length ? p.i18n.locales : [localeInfo(p.site?.lang ?? "en")];
  if (cur.some((l) => l.code === c)) return p;
  return { ...p, version: p.version + 1, i18n: { locales: [...cur, localeInfo(c)], strings: { ...(p.i18n?.strings ?? {}) } } };
}

export function removeLocale(p: Project, code: string): Project {
  if (!p.i18n || code === defaultLocale(p)) return p;
  const { [code]: _gone, ...strings } = p.i18n.strings;
  const strip = (row: Record<string, unknown>) => Object.fromEntries(Object.entries(row).filter(([k]) => !k.endsWith(`@${code}`)));
  return {
    ...p, version: p.version + 1,
    i18n: { locales: p.i18n.locales.filter((l) => l.code !== code), strings },
    data: { ...p.data, collections: p.data.collections.map((c) => (c.seed ? { ...c, seed: c.seed.map(strip) } : c)) },
  };
}

/** Make another language the default (its URLs lose the prefix). Translations stay as they are. */
export function setDefaultLocale(p: Project, code: string): Project {
  if (!p.i18n) return p;
  const l = p.i18n.locales.find((x) => x.code === code);
  if (!l) return p;
  return { ...p, version: p.version + 1, i18n: { ...p.i18n, locales: [l, ...p.i18n.locales.filter((x) => x.code !== code)] } };
}

/**
 * Make another language the default, swapping texts properly: layers + SEO take that language's translations,
 * the old default's texts become its translations, localized CMS fields swap too. URLs follow (the default has no prefix).
 */
export function makeDefaultLocale(p: Project, code: string, registry: Registry = coreRegistry): Project {
  if (!p.i18n || code === defaultLocale(p) || !p.i18n.locales.some((l) => l.code === code)) return p;
  const old = defaultLocale(p);
  const dict = p.i18n.strings[code] ?? {};
  const oldDict: Record<string, string> = {};
  for (const e of translatableEntries(p, registry)) if (dict[e.key]?.trim()) oldDict[e.key] = e.text;
  const tp = translateProject(p, code, registry);
  const { [code]: _was, ...rest } = p.i18n.strings;
  const strings = { ...rest, [old]: { ...(p.i18n.strings[old] ?? {}), ...oldDict } };
  const collections = p.data.collections.map((c) => {
    const loc = c.fields.filter((f) => f.localized);
    if (!loc.length || !c.seed) return c;
    return { ...c, seed: c.seed.map((r) => {
      const o: Record<string, unknown> = { ...r };
      for (const f of loc) {
        const t = r[`${f.key}@${code}`];
        if (t !== undefined && t !== "") { o[`${f.key}@${old}`] = r[f.key]; o[f.key] = t; }
        delete o[`${f.key}@${code}`];
      }
      return o as Row;
    }) };
  });
  const first = p.i18n.locales.find((l) => l.code === code)!;
  return { ...tp, version: p.version + 1, i18n: { locales: [first, ...p.i18n.locales.filter((l) => l.code !== code)], strings }, data: { ...tp.data, collections }, site: { ...(tp.site ?? {}), lang: code } };
}

export function updateLocale(p: Project, code: string, patch: Partial<LocaleDef>): Project {
  if (!p.i18n) return p;
  return { ...p, version: p.version + 1, i18n: { ...p.i18n, locales: p.i18n.locales.map((l) => (l.code === code ? { ...l, ...patch, code: l.code } : l)) } };
}

export function setTranslation(p: Project, locale: string, key: string, text: string): Project {
  const cur = p.i18n ?? { locales: [localeInfo(p.site?.lang ?? "en")], strings: {} };
  const strings = { ...(cur.strings[locale] ?? {}) };
  if (text) strings[key] = text; else delete strings[key];
  return { ...p, version: p.version + 1, i18n: { ...cur, strings: { ...cur.strings, [locale]: strings } } };
}

const NOT_TEXT = new Set(["name", "slot", "variant", "icon", "currency", "filterValue", "anchor", "sortBy", "sortDir", "filterField", "filterOp", "provider", "modal", "target", "route", "href", "to", "src", "url",
  "code", "svg", "collection", "field", "component", "size", "tone", "level", "mode", "fit", "align", "layout", "kind", "type", "format", "accept", "action"]);

export interface TextEntry { key: string; text: string; where: string; nodeId?: string; pageId?: string }

/** Whether a prop path ("text", "items.0.title", "values.label") holds text that gets translated. */
export function isTranslatablePath(n: Node, path: string, registry: Registry = coreRegistry): boolean {
  const [prop, , itemKey] = path.split(".");
  if (!prop || n.bind?.[prop]) return false;
  if (n.type === "component.instance") return prop === "values" && path.split(".").length === 2;
  const spec = registry.get(n.type)?.props[prop];
  if (!spec || NOT_TEXT.has(prop)) return false;
  if (spec.type === "string" || spec.type === "text") return path === prop;
  if (spec.type === "list" && itemKey) { const ispec = spec.item?.[itemKey]; return !NOT_TEXT.has(itemKey) && (!ispec || ispec.type === "string" || ispec.type === "text"); }
  return false;
}

/** The language being edited when it isn't the default ("" otherwise). */
export const translatingTo = (p: Project | null | undefined, locale: string | undefined) => (p && locale && isMultilingual(p) && locale !== defaultLocale(p) && localesOf(p).some((l) => l.code === locale) ? locale : "");

function nodeEntries(n: Node, where: string, registry: Registry, out: TextEntry[], pageId?: string) {
  const def = registry.get(n.type);
  for (const [prop, spec] of Object.entries(def?.props ?? {})) {
    if (NOT_TEXT.has(prop) || n.bind?.[prop]) continue;
    const v = n.props[prop];
    if ((spec.type === "string" || spec.type === "text") && typeof v === "string" && v.trim()) out.push({ key: `${n.id}.${prop}`, text: v, where, nodeId: n.id, pageId });
    if (spec.type === "list" && Array.isArray(v)) v.forEach((item, i) => {
      if (!item || typeof item !== "object") return;
      for (const [k, iv] of Object.entries(item as Record<string, unknown>)) {
        const ispec = spec.item?.[k];
        if (NOT_TEXT.has(k) || typeof iv !== "string" || !iv.trim() || (ispec && ispec.type !== "string" && ispec.type !== "text")) continue;
        out.push({ key: `${n.id}.${prop}.${i}.${k}`, text: iv, where, nodeId: n.id, pageId });
      }
    });
  }
  if (n.type === "component.instance") {
    for (const [k, v] of Object.entries((n.props.values as Record<string, unknown>) ?? {})) if (typeof v === "string" && v.trim() && !n.bind?.[`values.${k}`] && !/^(https?:|\/|asset:|#|color\.)/.test(v)) out.push({ key: `${n.id}.values.${k}`, text: v, where, nodeId: n.id, pageId });
  }
  for (const c of n.children ?? []) nodeEntries(c, where, registry, out, pageId);
}

/** Every piece of text a translator needs, in the default language. */
export function translatableEntries(p: Project, registry: Registry = coreRegistry): TextEntry[] {
  const out: TextEntry[] = [];
  for (const pg of p.pages) {
    if (pg.meta?.title) out.push({ key: `page.${pg.id}.title`, text: pg.meta.title, where: `${pg.name}: SEO`, pageId: pg.id });
    if (pg.meta?.description) out.push({ key: `page.${pg.id}.description`, text: pg.meta.description, where: `${pg.name}: SEO`, pageId: pg.id });
    nodeEntries(pg.root, pg.name, registry, out, pg.id);
  }
  for (const c of p.components ?? []) nodeEntries(c.root, `Component: ${c.name}`, registry, out);
  if (p.site?.description) out.push({ key: "site.description", text: p.site.description, where: "Site settings" });
  return out;
}

export function missingTranslations(p: Project, locale: string): TextEntry[] {
  const have = p.i18n?.strings[locale] ?? {};
  return translatableEntries(p).filter((e) => !have[e.key]?.trim());
}

/** The project as one language sees it: texts, page SEO and localized CMS fields swapped in. Ids stay the same. */
export function translateProject(p: Project, locale: string, registry: Registry = coreRegistry): Project {
  if (!isMultilingual(p) || locale === defaultLocale(p)) return p;
  const dict = p.i18n!.strings[locale] ?? {};
  const t = (key: string, fallback: string) => dict[key]?.trim() ? dict[key]! : fallback;
  const mapNode = (n: Node): Node => {
    const def = registry.get(n.type);
    let props = n.props;
    for (const [prop, spec] of Object.entries(def?.props ?? {})) {
      if (NOT_TEXT.has(prop) || n.bind?.[prop]) continue;
      const v = props[prop];
      if ((spec.type === "string" || spec.type === "text") && typeof v === "string" && dict[`${n.id}.${prop}`]) props = { ...props, [prop]: t(`${n.id}.${prop}`, v) };
      if (spec.type === "list" && Array.isArray(v) && Object.keys(dict).some((k) => k.startsWith(`${n.id}.${prop}.`))) {
        props = { ...props, [prop]: v.map((item, i) => (item && typeof item === "object" ? Object.fromEntries(Object.entries(item as Record<string, unknown>).map(([k, iv]) => [k, typeof iv === "string" ? t(`${n.id}.${prop}.${i}.${k}`, iv) : iv])) : item)) };
      }
    }
    if (n.type === "component.instance" && n.props.values && typeof n.props.values === "object") {
      const vals = n.props.values as Record<string, unknown>;
      if (Object.keys(vals).some((k) => dict[`${n.id}.values.${k}`])) props = { ...props, values: Object.fromEntries(Object.entries(vals).map(([k, v]) => [k, typeof v === "string" ? t(`${n.id}.values.${k}`, v) : v])) };
    }
    const kids = n.children?.map(mapNode);
    return { ...n, props, ...(kids ? { children: kids } : {}) };
  };
  const localize = (c: Collection): Collection => {
    // Slugs are fixed first, so every language shares one URL per item (/fr/blog/hello-world).
    const loc = c.fields.filter((f) => f.localized && f.type !== "slug");
    if (!loc.length || !c.seed) return c;
    const fixed = fillSlugs(c);
    return { ...fixed, seed: rowsOf(fixed).map((r) => { const o = { ...r }; for (const f of loc) { const v = r[`${f.key}@${locale}`]; if (v !== undefined && v !== "") o[f.key] = v; } return o; }) };
  };
  return {
    ...p,
    pages: p.pages.map((pg) => ({
      ...pg, root: mapNode(pg.root),
      ...(pg.meta ? { meta: { ...pg.meta, ...(pg.meta.title ? { title: t(`page.${pg.id}.title`, pg.meta.title) } : {}), ...(pg.meta.description ? { description: t(`page.${pg.id}.description`, pg.meta.description) } : {}) } } : {}),
    })),
    components: (p.components ?? []).map((c) => ({ ...c, root: mapNode(c.root) })),
    data: { ...p.data, collections: p.data.collections.map(localize) },
    site: { ...(p.site ?? {}), lang: locale, ...(p.site?.description ? { description: t("site.description", p.site.description) } : {}) },
  };
}

/** "/about" in French → "/fr/about"; the default language keeps plain URLs. */
export function localizedPath(p: Project, path: string, locale: string): string {
  if (!isMultilingual(p) || locale === defaultLocale(p)) return path;
  return `/${locale}${path === "/" ? "" : path}`;
}

/** "/fr/about" → { locale: "fr", path: "/about" } */
export function splitLocale(p: Project, path: string): { locale: string; path: string } {
  const seg = path.split("/")[1] ?? "";
  if (isMultilingual(p) && localesOf(p).some((l) => l.code === seg && l.code !== defaultLocale(p))) return { locale: seg, path: path.slice(seg.length + 1) || "/" };
  return { locale: defaultLocale(p), path };
}

// ---------------- Component events ----------------

export function addComponentEvent(p: Project, componentId: string, label: string): { project: Project; key: string } {
  const c = (p.components ?? []).find((x) => x.id === componentId);
  if (!c) return { project: p, key: "" };
  const base = label.trim().replace(/[^A-Za-z0-9 ]/g, "").split(/\s+/).filter(Boolean).map((w, i) => (i ? w[0]!.toUpperCase() + w.slice(1).toLowerCase() : w.toLowerCase())).join("") || "event";
  let key = base, n = 2;
  while ((c.events ?? []).some((e) => e.key === key)) key = `${base}${n++}`;
  const events: ComponentEvent[] = [...(c.events ?? []), { key, label: label.trim() || key }];
  return { key, project: { ...p, version: p.version + 1, components: (p.components ?? []).map((x) => (x.id === componentId ? { ...x, events } : x)) } };
}

export function removeComponentEvent(p: Project, componentId: string, key: string): Project {
  const strip = (n: Node): Node => {
    const own = n.type === "component.instance" && n.props.component === componentId && n.props.events && typeof n.props.events === "object" && key in (n.props.events as object);
    const m = own ? { ...n, props: { ...n.props, events: Object.fromEntries(Object.entries(n.props.events as Record<string, string>).filter(([k]) => k !== key)) } } : n;
    return m.children ? { ...m, children: m.children.map(strip) } : m;
  };
  return {
    ...p, version: p.version + 1,
    pages: p.pages.map((pg) => ({ ...pg, root: strip(pg.root) })),
    components: (p.components ?? []).map((x) => ({ ...(x.id === componentId ? { ...x, events: (x.events ?? []).filter((e) => e.key !== key) } : x), root: strip(x.root) })),
  };
}

/** Wire (or clear) what an instance does when its component fires an event. */
export function setInstanceEvent(p: Project, instanceId: string, key: string, actionId: string | null): Project {
  const visit = (n: Node): Node => {
    if (n.id === instanceId) {
      const events = { ...((n.props.events as Record<string, string>) ?? {}) };
      if (actionId) events[key] = actionId; else delete events[key];
      return { ...n, props: { ...n.props, events } };
    }
    return n.children ? { ...n, children: n.children.map(visit) } : n;
  };
  return { ...p, version: p.version + 1, pages: p.pages.map((pg) => ({ ...pg, root: visit(pg.root) })), components: (p.components ?? []).map((c) => ({ ...c, root: visit(c.root) })) };
}

/** Events fired inside a component's actions (steps reachable from its layers). */
export function eventsFired(p: Project, def: ComponentDef): Set<string> {
  const out = new Set<string>();
  const actionIds = new Set<string>();
  for (const v of walkNode(def.root, "", "")) for (const val of Object.values(v.node.props)) if (typeof val === "string" && p.logic.actions.some((a) => a.id === val)) actionIds.add(val);
  const scan = (steps: Step[]) => steps.forEach((s) => {
    if (s.kind === "emitEvent") out.add(s.event);
    if (s.kind === "if") { scan(s.then); scan(s.else); }
    if (s.kind === "repeat") scan(s.steps);
    if ((s.kind === "apiRequest" || s.kind === "mcpTool" || s.kind === "checkout") && s.onError) scan(s.onError);
  });
  for (const a of p.logic.actions) if (actionIds.has(a.id)) scan(a.steps);
  return out;
}

// ---------------- Shared component library ----------------

/** A component packed for the shared library: the master, nested masters it uses, and the classes + colors they need. */
export interface LibraryItem {
  id: string;
  name: string;
  version: number;
  updated: number;
  /** Where it was published from. */
  from?: string;
  components: ComponentDef[];
  styles: NonNullable<Project["styles"]>;
  swatches: NonNullable<Project["theme"]["swatches"]>;
  /** Uploaded files the masters point at (metadata; bytes stay in this device's store). */
  assets: NonNullable<Project["assets"]>;
  /** v2.5f Wren Cloud: which library it lives in (none = this device only), who last published it. */
  lib?: string;
  by?: string;
}

function nestedComponents(p: Project, id: string, seen = new Set<string>()): ComponentDef[] {
  if (seen.has(id)) return [];
  seen.add(id);
  const def = (p.components ?? []).find((c) => c.id === id);
  if (!def) return [];
  const out = [def];
  for (const v of walkNode(def.root, "", "")) if (v.node.type === "component.instance") out.push(...nestedComponents(p, String(v.node.props.component), seen));
  return out;
}

/** v2.5f a master's fingerprint (without its library link): differs from the stored one = edited in this project. */
export function masterHash(d: ComponentDef): string {
  const { library: _l, ...rest } = d;
  let h = 2166136261;
  for (const c of JSON.stringify(rest)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return (h >>> 0).toString(36);
}
/** v2.5f edited here since it came from (or went to) the library? */
export const editedLocally = (d: ComponentDef) => !!d.library?.hash && masterHash(d) !== d.library.hash;

export function packComponent(p: Project, componentId: string, prev?: LibraryItem): LibraryItem {
  const defs = nestedComponents(p, componentId);
  const main = defs[0];
  if (!main) throw new Error("Component not found");
  const json = JSON.stringify(defs);
  const styles = (p.styles ?? []).filter((s) => json.includes(`"${s.id}"`));
  const swatches = (p.theme.swatches ?? []).filter((s) => json.includes(`color.${s.id}`) || JSON.stringify(styles).includes(`color.${s.id}`));
  const assets = (p.assets ?? []).filter((a) => json.includes(`asset:${a.id}`));
  return {
    id: prev?.id ?? main.library?.id ?? newId("lib"), name: main.name, version: (prev?.version ?? main.library?.version ?? 0) + 1, updated: Date.now(), from: p.name,
    components: defs.map((d, i) => ({ ...d, library: { id: i === 0 ? (prev?.id ?? main.library?.id ?? "") : d.library?.id ?? "", version: 0 } })),
    styles, swatches, assets,
  };
}

/** Insert (or update) a library component in a project. Returns the id of the main master. */
export function unpackComponent(p: Project, item: LibraryItem): { project: Project; componentId: string } {
  const existing = (p.components ?? []).find((c) => c.library?.id === item.id);
  const idMap = new Map<string, string>();
  for (const [i, d] of item.components.entries()) idMap.set(d.id, i === 0 && existing ? existing.id : (p.components ?? []).some((c) => c.id === d.id) && !(i === 0 && existing) ? newId("cmp") : d.id);
  const swap = (n: Node): Node => {
    const m = n.type === "component.instance" && idMap.has(String(n.props.component)) ? { ...n, props: { ...n.props, component: idMap.get(String(n.props.component)) } } : n;
    return m.children ? { ...m, children: m.children.map(swap) } : m;
  };
  const defs = item.components.map((d, i) => ({ ...d, id: idMap.get(d.id)!, root: swap(d.root), library: i === 0 ? { id: item.id, version: item.version, ...(item.lib ? { lib: item.lib } : {}) } : d.library }));
  if (defs[0]) defs[0] = { ...defs[0], library: { ...defs[0].library!, hash: masterHash(defs[0]) } };
  const others = (p.components ?? []).filter((c) => !defs.some((d) => d.id === c.id));
  const styles = [...(p.styles ?? []).filter((s) => !item.styles.some((x) => x.id === s.id)), ...item.styles];
  const swatches = [...(p.theme.swatches ?? []).filter((s) => !item.swatches.some((x) => x.id === s.id)), ...item.swatches];
  const assets = [...(p.assets ?? []), ...item.assets.filter((a) => !(p.assets ?? []).some((x) => x.id === a.id))];
  return {
    componentId: defs[0]!.id,
    project: { ...p, version: p.version + 1, components: [...others, ...defs], styles, theme: { ...p.theme, swatches }, ...(assets.length ? { assets } : {}) },
  };
}

// ---------------- Guides ----------------

export function setGuides(p: Project, pageId: string, guides: Page["guides"]): Project {
  const clean = { v: [...new Set((guides?.v ?? []).map((x) => Math.round(x)))].sort((a, b) => a - b), h: [...new Set((guides?.h ?? []).map((x) => Math.round(x)))].sort((a, b) => a - b) };
  return { ...p, version: p.version + 1, pages: p.pages.map((pg) => (pg.id === pageId ? { ...pg, ...(clean.v.length || clean.h.length ? { guides: clean } : {}), ...(!clean.v.length && !clean.h.length ? { guides: undefined } : {}) } : pg)) };
}

// ---------------- Checks ----------------

export function v08bIssues(p: Project): Issue[] {
  const out: Issue[] = [];
  const err = (path: string, message: string) => out.push({ level: "error", path, message });
  const warn = (path: string, message: string) => out.push({ level: "warning", path, message });
  // CMS fields
  for (const [i, c] of p.data.collections.entries()) for (const [j, f] of c.fields.entries()) {
    const at = `data.collections[${i}].fields[${j}]`;
    if ((f.type === "reference" || f.type === "multiReference") && !p.data.collections.some((x) => x.id === f.collection)) err(at, `${c.name} → ${f.label} points at a collection that doesn't exist`);
    if (f.type === "option" && !f.options?.length) err(at, `${c.name} → ${f.label} needs at least one option`);
    if (f.type === "slug" && f.from && !c.fields.some((x) => x.key === f.from)) warn(at, `${c.name} → ${f.label} is made from a field that was removed`);
    if (f.type === "slug") {
      const seen = new Set<string>();
      for (const r of rowsOf(c)) { const v = String(r[f.key] ?? ""); if (v && seen.has(v)) { err(at, `Two ${c.name} items share the slug "${v}"`); break; } seen.add(v); }
    }
  }
  // Languages
  if (p.i18n) {
    const codes = new Set<string>();
    for (const [i, l] of p.i18n.locales.entries()) { if (codes.has(l.code)) err(`i18n.locales[${i}]`, `${l.name} is listed twice`); codes.add(l.code); }
    if (isMultilingual(p)) for (const l of p.i18n.locales.slice(1)) { const miss = missingTranslations(p, l.code).length; if (miss) warn(`i18n.strings.${l.code}`, `${miss} text${miss === 1 ? "" : "s"} not translated to ${l.name} yet (they show in ${localesOf(p)[0]!.name})`); }
  }
  // Component events wired on instances
  const defs = new Map((p.components ?? []).map((c) => [c.id, c]));
  const scan = (n: Node, where: string) => {
    if (n.type === "component.instance") {
      const def = defs.get(String(n.props.component));
      for (const [k, a] of Object.entries((n.props.events as Record<string, string>) ?? {})) {
        if (def && !(def.events ?? []).some((e) => e.key === k)) warn(where, `${def.name} no longer has a "${k}" event`);
        if (!p.logic.actions.some((x) => x.id === a)) err(where, `An event runs an action that was deleted`);
      }
    }
    n.children?.forEach((c) => scan(c, where));
  };
  p.pages.forEach((pg, i) => scan(pg.root, `pages[${i}]`));
  return out;
}
