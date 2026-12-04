import { BREAKPOINT_MAX, type BreakpointDef, type Node, type Project, type StyleClass, type StyleTokens } from "./types.ts";
import { areaColumns, stackAreas } from "./v08b.ts";
import { newId } from "./walk.ts";

/**
 * Breakpoints: desktop is the base; the built-in tablet (≤1023) + phone (≤599) and any custom ones override it.
 * "max" breakpoints cascade from wide to narrow (desktop → laptop → tablet → large phone → phone → small phone),
 * "min" breakpoints cascade upward for big screens (desktop → wide → ultra-wide).
 */

export const BUILTIN_BREAKPOINTS: BreakpointDef[] = [
  { id: "tablet", name: "Tablet", width: BREAKPOINT_MAX.tablet, kind: "max" },
  { id: "phone", name: "Phone", width: BREAKPOINT_MAX.phone, kind: "max" },
];
const BUILTIN_IDS = new Set(["desktop", "tablet", "phone"]);
export const isBuiltinBreakpoint = (id: string) => BUILTIN_IDS.has(id);

/** Canvas width each built-in device previews at (the default preset of each family). */
export const DEVICE_PREVIEW: Record<"desktop" | "tablet" | "phone", number> = { desktop: 1440, tablet: 820, phone: 402 };

/**
 * Real screen sizes (CSS points / dp, portrait for handhelds) with each screen's diagonal, so the canvas can draw
 * every device to the same physical scale. Checked against 2025-26 viewport tables. The first of each family is the default.
 *   os: frame details (iPhone Dynamic Island / notch / home button, Android punch-hole camera, iPad, browser window)
 *   radius: display corner radius in points; status: status bar height in points.
 */
export interface DevicePreset {
  id: string; name: string; family: "desktop" | "tablet" | "phone"; w: number; h: number;
  /** Screen diagonal in inches. */
  inch: number;
  os: "ios" | "android" | "ipados" | "mac" | "windows" | "monitor";
  cutout?: "island" | "notch" | "punch" | "home";
  radius?: number; status?: number;
  /** Shown under the name in the size menu. */
  note?: string;
}
export const DEVICE_PRESETS: DevicePreset[] = [
  { id: "iphone-17", name: "iPhone 17 / 17 Pro", family: "phone", w: 402, h: 874, inch: 6.3, os: "ios", cutout: "island", radius: 62, status: 62, note: "2025, also iPhone 16 Pro" },
  { id: "iphone-17-pro-max", name: "iPhone 17 Pro Max", family: "phone", w: 440, h: 956, inch: 6.9, os: "ios", cutout: "island", radius: 62, status: 62, note: "2025, also iPhone 16 Pro Max" },
  { id: "iphone-air", name: "iPhone Air", family: "phone", w: 420, h: 912, inch: 6.5, os: "ios", cutout: "island", radius: 62, status: 62, note: "2025" },
  { id: "iphone-17e", name: "iPhone 17e / 16e", family: "phone", w: 390, h: 844, inch: 6.1, os: "ios", cutout: "notch", radius: 47, status: 47, note: "also iPhone 14 / 13" },
  { id: "iphone-16", name: "iPhone 16 / 15", family: "phone", w: 393, h: 852, inch: 6.1, os: "ios", cutout: "island", radius: 55, status: 59 },
  { id: "iphone-16-plus", name: "iPhone 16 Plus / 15 Pro Max", family: "phone", w: 430, h: 932, inch: 6.7, os: "ios", cutout: "island", radius: 55, status: 59 },
  { id: "iphone-se", name: "iPhone SE", family: "phone", w: 375, h: 667, inch: 4.7, os: "ios", cutout: "home", radius: 0, status: 20, note: "smallest iPhone still in use" },
  { id: "pixel-10", name: "Pixel 10", family: "phone", w: 412, h: 924, inch: 6.3, os: "android", cutout: "punch", radius: 46, status: 32, note: "2025, also Pixel 10a / 9" },
  { id: "pixel-10-pro", name: "Pixel 10 Pro", family: "phone", w: 410, h: 914, inch: 6.3, os: "android", cutout: "punch", radius: 46, status: 32, note: "2025" },
  { id: "pixel-10-pro-xl", name: "Pixel 10 Pro XL", family: "phone", w: 448, h: 997, inch: 6.8, os: "android", cutout: "punch", radius: 46, status: 32, note: "2025" },
  { id: "galaxy-s26", name: "Galaxy S26 / S25", family: "phone", w: 360, h: 780, inch: 6.3, os: "android", cutout: "punch", radius: 40, status: 28, note: "most common Android width" },
  { id: "galaxy-s26-ultra", name: "Galaxy S26 Ultra / S26+", family: "phone", w: 384, h: 832, inch: 6.9, os: "android", cutout: "punch", radius: 30, status: 28, note: "also Galaxy A-series" },
  { id: "ipad-air-11", name: "iPad Air 11\" / iPad", family: "tablet", w: 820, h: 1180, inch: 10.9, os: "ipados", radius: 18, status: 24, note: "M3 + A16, 2025" },
  { id: "ipad-pro-11", name: "iPad Pro 11\"", family: "tablet", w: 834, h: 1210, inch: 11.1, os: "ipados", radius: 18, status: 24, note: "M5, 2025" },
  { id: "ipad-mini", name: "iPad mini", family: "tablet", w: 744, h: 1133, inch: 8.3, os: "ipados", radius: 22, status: 24, note: "A17 Pro" },
  { id: "galaxy-tab-s11", name: "Galaxy Tab S11 / S10", family: "tablet", w: 800, h: 1280, inch: 11, os: "android", radius: 20, status: 28 },
  { id: "pixel-tablet", name: "Pixel Tablet", family: "tablet", w: 800, h: 1280, inch: 10.95, os: "android", radius: 20, status: 28 },
  { id: "tablet-small", name: "Small Android tablet", family: "tablet", w: 600, h: 960, inch: 8.7, os: "android", radius: 16, status: 28 },
  { id: "laptop", name: "Laptop", family: "desktop", w: 1440, h: 900, inch: 14, os: "windows", note: "the usual design width" },
  { id: "macbook-air-13", name: "MacBook Air 13\"", family: "desktop", w: 1470, h: 956, inch: 13.6, os: "mac", note: "M4, default scaling" },
  { id: "macbook-air-15", name: "MacBook Air 15\"", family: "desktop", w: 1710, h: 1107, inch: 15.3, os: "mac" },
  { id: "macbook-pro-14", name: "MacBook Pro 14\"", family: "desktop", w: 1512, h: 982, inch: 14.2, os: "mac" },
  { id: "laptop-fhd", name: "Windows laptop (FHD at 125%)", family: "desktop", w: 1536, h: 864, inch: 15.6, os: "windows", note: "most common laptop viewport" },
  { id: "laptop-small", name: "Small laptop", family: "desktop", w: 1280, h: 800, inch: 13.3, os: "windows" },
  { id: "laptop-hd", name: "HD laptop", family: "desktop", w: 1366, h: 768, inch: 15.6, os: "windows" },
  { id: "desktop-fhd", name: "Full HD monitor", family: "desktop", w: 1920, h: 1080, inch: 24, os: "monitor" },
  { id: "desktop-qhd", name: "QHD monitor", family: "desktop", w: 2560, h: 1440, inch: 27, os: "monitor" },
];
/** Points per inch of a preset (custom sizes use their family's usual density). */
export const FAMILY_PPI: Record<"desktop" | "tablet" | "phone", number> = { phone: 153, tablet: 132, desktop: 121 };
export function pointsPerInch(family: "desktop" | "tablet" | "phone", preset?: string): number {
  const d = DEVICE_PRESETS.find((x) => x.id === preset && x.family === family);
  return d ? Math.hypot(d.w, d.h) / d.inch : FAMILY_PPI[family];
}
/** Older saved preset ids → their 2025-26 equivalents. */
export const PRESET_ALIASES: Record<string, string> = {
  "iphone-15": "iphone-17e", "iphone-16-pro-max": "iphone-17-pro-max", "iphone-15-plus": "iphone-16-plus", "pixel-8": "pixel-10", "galaxy-s24": "galaxy-s26",
  ipad: "ipad-air-11", "galaxy-tab-s9": "galaxy-tab-s11", "macbook-air": "macbook-air-13",
};
/** Widths each family may be set to (its breakpoint band) + sensible heights. */
export const DEVICE_LIMITS: Record<"desktop" | "tablet" | "phone", { minW: number; maxW: number; minH: number; maxH: number }> = {
  phone: { minW: 320, maxW: BREAKPOINT_MAX.phone, minH: 480, maxH: 1400 },
  tablet: { minW: BREAKPOINT_MAX.phone + 1, maxW: BREAKPOINT_MAX.tablet, minH: 600, maxH: 1600 },
  desktop: { minW: BREAKPOINT_MAX.tablet + 1, maxW: 3840, minH: 560, maxH: 2400 },
};
export const defaultPreset = (family: "desktop" | "tablet" | "phone") => DEVICE_PRESETS.find((d) => d.family === family)!;
/** A custom size, kept inside the family's band so the right breakpoint's styles still apply. */
export function clampViewport(family: "desktop" | "tablet" | "phone", w: number, h: number): { w: number; h: number } {
  const l = DEVICE_LIMITS[family];
  const c = (v: number, lo: number, hi: number, d: number) => (Number.isFinite(v) ? Math.round(Math.min(hi, Math.max(lo, v))) : d);
  const d = defaultPreset(family);
  return { w: c(w, l.minW, l.maxW, d.w), h: c(h, l.minH, l.maxH, d.h) };
}

/** Every breakpoint except desktop, in CSS order: max-width ones widest first, then min-width ones narrowest first. */
export function breakpointList(p?: Pick<Project, "breakpoints"> | null): BreakpointDef[] {
  const all = [...BUILTIN_BREAKPOINTS, ...(p?.breakpoints ?? [])];
  return [
    ...all.filter((b) => b.kind === "max").sort((a, b) => b.width - a.width),
    ...all.filter((b) => b.kind === "min").sort((a, b) => a.width - b.width),
  ];
}

export const breakpointById = (p: Pick<Project, "breakpoints"> | null | undefined, id: string) => (id === "desktop" ? undefined : breakpointList(p).find((b) => b.id === id));

/** Breakpoints whose overrides apply at `id`, outermost first (the desktop base is implied). */
export function cascadeOf(p: Pick<Project, "breakpoints"> | null | undefined, id: string): BreakpointDef[] {
  const bp = breakpointById(p, id);
  if (!bp) return [];
  return breakpointList(p).filter((b) => b.kind === bp.kind && (bp.kind === "max" ? b.width >= bp.width : b.width <= bp.width));
}

/** Desktop + every breakpoint, as the device ids the studio can show (desktop first, then wide → narrow, then big screens). */
export function deviceIds(p?: Pick<Project, "breakpoints"> | null): string[] {
  const list = breakpointList(p);
  return ["desktop", ...list.map((b) => b.id)];
}

/** Non-overlapping width range per breakpoint (+ desktop). Used for rules that must not cascade (visibility, grid spans). */
export interface Band { id: string; min?: number; max?: number }
export function bandsOf(p?: Pick<Project, "breakpoints"> | null): Band[] {
  const list = breakpointList(p);
  const max = list.filter((b) => b.kind === "max");
  const min = list.filter((b) => b.kind === "min");
  const out: Band[] = [{ id: "desktop", ...(max.length ? { min: max[0]!.width + 1 } : {}), ...(min.length ? { max: min[0]!.width - 1 } : {}) }];
  max.forEach((b, i) => out.push({ id: b.id, ...(max[i + 1] ? { min: max[i + 1]!.width + 1 } : {}), max: b.width }));
  min.forEach((b, i) => out.push({ id: b.id, min: b.width, ...(min[i + 1] ? { max: min[i + 1]!.width - 1 } : {}) }));
  return out;
}
/** "(min-width:600px) and (max-width:1023px)", or null for "every width". */
export function bandQuery(b: Band): string | null {
  const parts = [b.min !== undefined ? `(min-width:${b.min}px)` : "", b.max !== undefined ? `(max-width:${b.max}px)` : ""].filter(Boolean);
  return parts.length ? parts.join(" and ") : null;
}
export const mediaOf = (b: BreakpointDef) => `(${b.kind}-width:${b.width}px)`;

/** Canvas width to preview a breakpoint at. */
export function previewWidth(p: Pick<Project, "breakpoints"> | null | undefined, id: string): number {
  if (id in DEVICE_PREVIEW) return DEVICE_PREVIEW[id as keyof typeof DEVICE_PREVIEW];
  const b = breakpointById(p, id);
  return b ? b.width : DEVICE_PREVIEW.desktop;
}

/** The built-in device a breakpoint behaves like (device frame, per-device images, auto grid columns). */
export function deviceFamily(p: Pick<Project, "breakpoints"> | null | undefined, id: string): "desktop" | "tablet" | "phone" {
  if (id === "desktop" || id === "tablet" || id === "phone") return id;
  const b = breakpointById(p, id);
  if (!b || b.kind === "min") return "desktop";
  return b.width <= BREAKPOINT_MAX.phone ? "phone" : b.width <= BREAKPOINT_MAX.tablet ? "tablet" : "desktop";
}

export function breakpointLabel(p: Pick<Project, "breakpoints"> | null | undefined, id: string): string {
  if (id === "desktop") return "Desktop";
  const b = breakpointById(p, id);
  return b ? b.name : id;
}

/** "≤ 1279 px" / "≥ 1440 px" */
export const breakpointRange = (b: BreakpointDef) => `${b.kind === "max" ? "≤" : "≥"} ${b.width} px`;

// ---------- cascade ----------

/** Named grid areas per breakpoint: unless set there, phones stack the areas one per row (reading order). */
export function areasAt(n: Pick<Node, "style" | "responsive">, id: string, p?: Pick<Project, "breakpoints"> | null): string | undefined {
  let cur = n.style?.gridAreas;
  if (id === "desktop") return cur;
  for (const b of cascadeOf(p, id)) {
    const own = n.responsive?.[b.id]?.gridAreas;
    if (own !== undefined) cur = own;
    else if (b.id === "phone" && cur?.trim() && areaColumns(cur) > 1) cur = stackAreas(cur);
  }
  return cur;
}

/** Grid columns per breakpoint: unless set there, tablet shows at most 2 and phone 1 (auto-fit grids keep fitting). Named areas set their own columns. */
export function columnsAt(n: Pick<Node, "style" | "responsive">, id: string, p?: Pick<Project, "breakpoints"> | null): number | undefined {
  const areas = areasAt(n, id, p);
  if (areas?.trim() && areaColumns(areas)) return areaColumns(areas);
  let cur = n.style?.columns;
  if (cur === undefined || id === "desktop") return cur;
  const auto = !!n.style?.gridMin;
  for (const b of cascadeOf(p, id)) {
    const own = n.responsive?.[b.id]?.columns;
    if (own !== undefined) cur = own;
    else if (!auto && b.id === "tablet") cur = Math.min(cur, 2);
    else if (!auto && b.id === "phone") cur = 1;
  }
  return cur;
}

/** Grid spans don't cascade into tablet + phone (their grids collapse); custom breakpoints inherit from the nearest built-in above them. */
export function spansAt(n: Pick<Node, "style" | "responsive">, id: string, p?: Pick<Project, "breakpoints"> | null): { colSpan?: number; rowSpan?: number } {
  const chain: (StyleTokens | undefined)[] = [];
  const ids = ["desktop", ...cascadeOf(p, id).map((b) => b.id)];
  let start = 0;
  ids.forEach((x, i) => { if (isBuiltinBreakpoint(x)) start = i; });
  for (const x of ids.slice(start)) chain.push(x === "desktop" ? n.style : n.responsive?.[x]);
  const out: { colSpan?: number; rowSpan?: number } = {};
  for (const st of chain) {
    if (st?.colSpan !== undefined) out.colSpan = st.colSpan;
    if (st?.rowSpan !== undefined) out.rowSpan = st.rowSpan;
  }
  return out;
}

/** Effective style of a layer (or class) on a breakpoint. */
export function cascadeStyle(n: Pick<Node, "style" | "responsive">, id: string, p?: Pick<Project, "breakpoints"> | null): StyleTokens {
  const base: StyleTokens = { ...(n.style ?? {}) };
  if (id === "desktop") return base;
  let out: StyleTokens = base;
  for (const b of cascadeOf(p, id)) out = { ...out, ...(n.responsive?.[b.id] ?? {}) };
  const areas = areasAt(n, id, p);
  if (areas !== undefined) out.gridAreas = areas;
  if (base.columns !== undefined || out.columns !== undefined || areas?.trim()) { const c = columnsAt(n, id, p); if (c !== undefined) out.columns = c; }
  const spans = spansAt(n, id, p);
  delete out.colSpan; delete out.rowSpan;
  if (spans.colSpan !== undefined) out.colSpan = spans.colSpan;
  if (spans.rowSpan !== undefined) out.rowSpan = spans.rowSpan;
  return out;
}

// ---------- edits ----------

export interface BreakpointInput { name: string; width: number; kind: "max" | "min" }

/** Problems with a breakpoint (null = fine). */
export function breakpointProblem(p: Pick<Project, "breakpoints">, b: BreakpointInput, ignoreId?: string): string | null {
  if (!b.name.trim()) return "Give the breakpoint a name";
  if (!Number.isInteger(b.width) || b.width < 240 || b.width > 3840) return "Width must be a whole number between 240 and 3840";
  const others = breakpointList(p).filter((x) => x.id !== ignoreId);
  if (others.some((x) => x.kind === b.kind && x.width === b.width)) return `There's already a breakpoint at ${b.width} px`;
  const widestMax = Math.max(...others.filter((x) => x.kind === "max").map((x) => x.width));
  if (b.kind === "min" && b.width <= widestMax) return `Wide-screen breakpoints start above ${widestMax} px`;
  const narrowestMin = Math.min(...others.filter((x) => x.kind === "min").map((x) => x.width), Infinity);
  if (b.kind === "max" && b.width >= narrowestMin) return `Must be narrower than the ${narrowestMin} px wide-screen breakpoint`;
  return null;
}

export function addBreakpoint(p: Project, b: BreakpointInput): { project: Project; id: string } {
  const problem = breakpointProblem(p, b);
  if (problem) throw new Error(problem);
  const id = newId("bp");
  return { id, project: { ...p, version: p.version + 1, breakpoints: [...(p.breakpoints ?? []), { id, name: b.name.trim(), width: b.width, kind: b.kind }] } };
}

export function updateBreakpoint(p: Project, id: string, patch: Partial<BreakpointInput>): Project {
  const cur = (p.breakpoints ?? []).find((b) => b.id === id);
  if (!cur) return p;
  const next = { ...cur, ...patch, name: (patch.name ?? cur.name) };
  const problem = breakpointProblem(p, next, id);
  if (problem) throw new Error(problem);
  return { ...p, version: p.version + 1, breakpoints: (p.breakpoints ?? []).map((b) => (b.id === id ? next : b)) };
}

const dropKey = <T extends { responsive?: Record<string, unknown> }>(x: T, key: string): T => {
  if (!x.responsive || !(key in x.responsive)) return x;
  const { [key]: _gone, ...rest } = x.responsive;
  const out = { ...x, responsive: rest } as T;
  if (!Object.keys(rest).length) delete out.responsive;
  return out;
};
function stripNode(n: Node, key: string): Node {
  const m = dropKey(n, key);
  return m.children ? { ...m, children: m.children.map((c) => stripNode(c, key)) } : m;
}

/** Remove a custom breakpoint and every override set on it. */
export function removeBreakpoint(p: Project, id: string): Project {
  if (isBuiltinBreakpoint(id)) return p;
  const breakpoints = (p.breakpoints ?? []).filter((b) => b.id !== id);
  return {
    ...p, version: p.version + 1, breakpoints,
    pages: p.pages.map((pg) => ({ ...pg, root: stripNode(pg.root, id) })),
    components: (p.components ?? []).map((c) => ({ ...c, root: stripNode(c.root, id) })),
    styles: (p.styles ?? []).map((c) => dropKey(c as StyleClass & { responsive?: Record<string, unknown> }, id) as StyleClass),
  };
}

/** How many layers + classes set something on a breakpoint. */
export function breakpointUsage(p: Project, id: string): number {
  let n = 0;
  const visit = (x: Node) => { if (x.responsive?.[id] && Object.keys(x.responsive[id]!).length) n++; x.children?.forEach(visit); };
  p.pages.forEach((pg) => visit(pg.root));
  (p.components ?? []).forEach((c) => visit(c.root));
  for (const c of p.styles ?? []) if (c.responsive?.[id]) n++;
  return n;
}

/** Common sizes to start from. */
export const BREAKPOINT_PRESETS: BreakpointInput[] = [
  { name: "Laptop", width: 1279, kind: "max" },
  { name: "Large phone", width: 767, kind: "max" },
  { name: "Small phone", width: 389, kind: "max" },
  { name: "Wide", width: 1440, kind: "min" },
  { name: "Ultra-wide", width: 1920, kind: "min" },
];
