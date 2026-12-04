import { parseToken } from "../../core/src/theme.ts";
import { fluidSpaceMin, fluidTypeMin } from "../../core/src/length.ts";
import type { StyleTokens, StyleValue, Theme } from "../../core/src/types.ts";

/**
 * StyleTokens → React Native styles. Values become JS source (numbers, strings, or expressions of the window width
 * `w` and height `h` for vw / vh / CSS math), so one style set serves phones and tablets. Anything React Native has no
 * answer for is reported instead of silently dropped.
 */

export type Size = "phone" | "tablet";
export interface RnStyle { view: Record<string, string>; text: Record<string, string>; lh?: number; lines?: number; bg?: string; bgSize?: string; pointerNone?: boolean; hidden?: boolean }

const ALIGN: Record<string, string> = { start: "flex-start", center: "center", end: "flex-end", stretch: "stretch" };
const JUSTIFY: Record<string, string> = { start: "flex-start", center: "center", end: "flex-end", between: "space-between", around: "space-around" };
const lit = (v: unknown) => JSON.stringify(v);
const SAFE_EXPR = /^[\d\s.+\-*/(),whMathminax]*$/;

export class Resolver {
  readonly theme: Theme;
  readonly warn: (what: string) => void;
  constructor(theme: Theme, warn: (what: string) => void) { this.theme = theme; this.warn = warn; }
  color(v: StyleValue): string | undefined {
    const t = parseToken(v);
    if (t) {
      if (t.kind !== "color") return undefined;
      const c = (this.theme.colors as Record<string, string>)[t.name] ?? this.theme.swatches?.find((x) => x.id === t.name)?.value;
      return c ? lit(c) : undefined;
    }
    const s = String(v).trim();
    if (!s || s.includes("var(")) { if (s) this.warn("CSS variables in colors"); return undefined; }
    if (/gradient\(/.test(s)) return undefined;
    return lit(s);
  }
  /** A length for phone or tablet as JS source (undefined = not representable). */
  len(v: StyleValue | undefined, size: Size, fontSize = 16): string | undefined {
    if (v === undefined || v === null || v === "") return undefined;
    if (typeof v === "number") return String(v);
    const t = parseToken(v);
    const th = this.theme;
    if (t) {
      if (t.kind === "space") { const n = th.spacing[Number(t.name)]; if (n === undefined) return undefined; return String(size === "phone" && th.fluid?.space && n > 8 ? fluidSpaceMin(n, th.fluid.space) : n); }
      if (t.kind === "radius") { const n = (th.radius as Record<string, number>)[t.name]; return n === undefined ? undefined : String(n); }
      if (t.kind === "font") { const n = (th.typography.scale as Record<string, number>)[t.name]; if (n === undefined) return undefined; return String(size === "phone" && th.fluid?.type && n > 16 ? fluidTypeMin(n, th.fluid.type) : n); }
      return undefined;
    }
    const s = String(v).trim();
    if (s === "auto") return lit("auto");
    if (s === "screen") return "h";
    if (/^-?\d*\.?\d+%$/.test(s)) return lit(s);
    const fl = /^fluid\(\s*(-?\d*\.?\d+)\s*,\s*(-?\d*\.?\d+)\s*\)$/.exec(s);
    if (fl) return size === "phone" ? fl[1]! : String(Math.round((Number(fl[1]) + Number(fl[2])) / 2));
    const one = unit(s, fontSize);
    if (one !== undefined) return one;
    if (/^(calc|min|max|clamp)\(/.test(s)) {
      const e = mathExpr(s, fontSize);
      if (e && SAFE_EXPR.test(e)) return `Math.round(${e})`;
    }
    this.warn(`Sizes like "${s.length > 24 ? `${s.slice(0, 24)}…` : s}"`);
    return undefined;
  }
  shadow(v: StyleValue): string | undefined {
    const t = parseToken(v);
    if (t) return t.kind === "shadow" ? lit((this.theme.shadows as Record<string, string>)[t.name] ?? "") : undefined;
    const s = String(v).trim();
    return s && !s.includes("var(") ? lit(s) : undefined;
  }
}

/** "12px" / "1.5rem" / "50vw" → JS source; undefined when it isn't one plain length. */
function unit(s: string, fontSize: number): string | undefined {
  const m = /^(-?\d*\.?\d+)(px|rem|em|vw|vh|svh|dvh|lvh|vmin|vmax|pt)?$/.exec(s);
  if (!m) return undefined;
  const n = Number(m[1]);
  switch (m[2]) {
    case undefined: case "px": return String(n);
    case "pt": return String(Math.round(n * 1.333));
    case "rem": return String(n * 16);
    case "em": return String(n * fontSize);
    case "vw": return `Math.round(w * ${n / 100})`;
    case "vmin": return `Math.round(Math.min(w, h) * ${n / 100})`;
    case "vmax": return `Math.round(Math.max(w, h) * ${n / 100})`;
    default: return `Math.round(h * ${n / 100})`;
  }
}
/** CSS math → JS (percentages inside math aren't representable). */
function mathExpr(src: string, fontSize: number): string | undefined {
  if (src.includes("%") || src.includes("var(")) return undefined;
  let s = src.replace(/\bcalc\(/g, "(").replace(/\bmin\(/g, "Math.min(").replace(/\bmax\(/g, "Math.max(");
  // clamp(a, b, c) → Math.min(c, Math.max(a, b)), innermost first
  for (let guard = 0; guard < 8 && /\bclamp\(/.test(s); guard++) {
    const i = s.lastIndexOf("clamp(");
    let depth = 0, j = i + 6; const args: string[] = []; let start = j;
    for (; j < s.length; j++) {
      const c = s[j];
      if (c === "(") depth++;
      else if (c === ")") { if (depth === 0) break; depth--; }
      else if (c === "," && depth === 0) { args.push(s.slice(start, j)); start = j + 1; }
    }
    args.push(s.slice(start, j));
    if (args.length !== 3) return undefined;
    s = `${s.slice(0, i)}Math.min(${args[2]}, Math.max(${args[0]}, ${args[1]}))${s.slice(j + 1)}`;
  }
  return s.replace(/(-?\d*\.?\d+)(px|rem|em|vw|vh|svh|dvh|lvh|vmin|vmax)\b/g, (_m, n: string, u: string) => `(${unit(`${n}${u}`, fontSize)!.replace(/^Math\.round\((.*)\)$/, "$1")})`);
}

const TEXT_KEYS = new Set(["color", "fontSize", "fontWeight", "fontFamily", "lineHeight", "letterSpacing", "textAlign", "textTransform", "fontStyle", "textDecorationLine"]);
export const isTextKey = (k: string) => TEXT_KEYS.has(k);

/** Every style token, resolved for one screen size. `row` = the parent lays children in a row. */
export function rnStyle(s: StyleTokens, r: Resolver, size: Size, o: { row?: boolean; fonts: (stack: string) => string | undefined }): RnStyle {
  const view: Record<string, string> = {}, text: Record<string, string> = {};
  const out: RnStyle = { view, text };
  const L = (k: string, v: StyleValue | undefined, fs?: number) => { const x = r.len(v, size, fs); if (x !== undefined) view[k] = x; };
  if (s.hidden) out.hidden = true;
  if (s.direction) view.flexDirection = lit(s.direction);
  if (s.wrap !== undefined) view.flexWrap = lit(s.wrap ? "wrap" : "nowrap");
  if (s.align) view.alignItems = lit(ALIGN[s.align]);
  if (s.justify) view.justifyContent = lit(JUSTIFY[s.justify]);
  L("gap", s.gap); L("rowGap", s.rowGap); L("columnGap", s.columnGap);
  L("padding", s.padding); L("paddingHorizontal", s.paddingX); L("paddingVertical", s.paddingY); L("paddingTop", s.paddingTop); L("paddingBottom", s.paddingBottom);
  L("margin", s.margin); L("marginTop", s.marginTop); L("marginBottom", s.marginBottom);
  if (s.marginX === "auto") view.alignSelf = lit("center"); else L("marginHorizontal", s.marginX);
  if (s.width === "fill") { if (o.row) { view.flex = "1"; view.minWidth = "0"; } else view.width = lit("100%"); } else L("width", s.width);
  L("height", s.height); L("minWidth", s.minWidth); L("maxWidth", s.maxWidth); L("minHeight", s.minHeight); L("maxHeight", s.maxHeight);
  if (s.maxWidth !== undefined && s.marginX === undefined && s.width === undefined) view.width = lit("100%");
  if (s.position === "absolute" || s.position === "fixed") { view.position = lit("absolute"); if (s.position === "fixed") r.warn("Fixed position (pinned to the screen)"); }
  else if (s.position === "relative") view.position = lit("relative");
  else if (s.position === "sticky") r.warn("Sticky position");
  L("top", s.top); L("right", s.right); L("bottom", s.bottom); L("left", s.left);
  if (s.zIndex !== undefined) view.zIndex = String(s.zIndex);
  if (s.overflow) view.overflow = lit(s.overflow === "hidden" ? "hidden" : "visible");
  if (s.gradient) view.experimental_backgroundImage = lit(`linear-gradient(${s.gradient.angle}deg, ${unq(r.color(s.gradient.from)) ?? "transparent"}, ${unq(r.color(s.gradient.to)) ?? "transparent"})`);
  else if (s.background !== undefined) { const c = r.color(s.background); if (c) view.backgroundColor = c; else if (/gradient\(/.test(String(s.background))) view.experimental_backgroundImage = lit(String(s.background)); }
  if (s.backgroundImage) { out.bg = s.backgroundImage; out.bgSize = s.backgroundSize ?? "cover"; }
  if (s.color !== undefined) { const c = r.color(s.color); if (c) text.color = c; }
  L("borderRadius", s.radius);
  if (s.border !== undefined) {
    const c = r.color(s.border);
    if (parseToken(s.border)?.kind === "color" && c) { view.borderWidth = "1"; view.borderColor = c; }
    else { const m = /^(\d+(?:\.\d+)?)px\s+(solid|dashed|dotted)\s+(.+)$/.exec(String(s.border)); if (m) { view.borderWidth = m[1]!; view.borderStyle = lit(m[2]); const bc = r.color(m[3]!); if (bc) view.borderColor = bc; } else if (String(s.border) === "none") view.borderWidth = "0"; else r.warn("Borders written as CSS"); }
  }
  if (s.borderWidth !== undefined) { view.borderWidth = String(s.borderWidth); view.borderStyle = lit(s.borderStyle ?? "solid"); }
  else if (s.borderStyle) view.borderStyle = lit(s.borderStyle);
  if (s.borderColor !== undefined) { const c = r.color(s.borderColor); if (c) view.borderColor = c; }
  if (s.shadows?.length) view.boxShadow = lit(s.shadows.map((x) => `${x.inset ? "inset " : ""}${x.x}px ${x.y}px ${x.blur}px ${x.spread ?? 0}px ${unq(r.color(x.color)) ?? "rgba(0,0,0,.15)"}`).join(", "));
  else if (s.shadow !== undefined) { const sh = r.shadow(s.shadow); if (sh && sh !== '""' && sh !== '"none"') view.boxShadow = sh; }
  const fs = r.len(s.fontSize, size);
  if (fs !== undefined) text.fontSize = fs;
  if (s.fontWeight !== undefined) text.fontWeight = lit(String(s.fontWeight));
  if (s.lineHeight !== undefined) { if (s.lineHeight > 4) text.lineHeight = String(s.lineHeight); else out.lh = s.lineHeight; }
  if (s.letterSpacing !== undefined) {
    // CSS-style "0.05em" tracks with the font size; plain numbers are px
    const raw = s.letterSpacing as unknown, em = typeof raw === "string" ? /^(-?\d*\.?\d+)em$/.exec(raw.trim()) : null;
    const ls = typeof raw === "number" ? String(raw) : em ? (fs !== undefined ? `Math.round(${Number(em[1])} * (${fs}) * 100) / 100` : String(Math.round(Number(em[1]) * 1600) / 100)) : r.len(raw as StyleValue, size);
    if (ls !== undefined) text.letterSpacing = ls;
  }
  if (s.fontFamily) { const f = o.fonts(s.fontFamily); if (f) text.fontFamily = f; }
  if (s.textAlign) text.textAlign = lit(s.textAlign);
  if (s.textTransform) text.textTransform = lit(s.textTransform);
  if (s.fontStyle) text.fontStyle = lit(s.fontStyle);
  if (s.textDecoration) text.textDecorationLine = lit(s.textDecoration === "none" ? "none" : s.textDecoration);
  if (s.lineClamp && s.lineClamp > 0) out.lines = Math.round(s.lineClamp);
  if (s.clickThrough) out.pointerNone = true;
  if (s.opacity !== undefined) view.opacity = String(s.opacity);
  const tf: string[] = [];
  if (s.rotate) tf.push(`{ rotate: ${lit(`${s.rotate}deg`)} }`);
  if (s.scale !== undefined && s.scale !== 1) tf.push(`{ scale: ${s.scale} }`);
  if (s.rotateX) tf.push(`{ rotateX: ${lit(`${s.rotateX}deg`)} }`);
  if (s.rotateY) tf.push(`{ rotateY: ${lit(`${s.rotateY}deg`)} }`);
  if (s.skewX) tf.push(`{ skewX: ${lit(`${s.skewX}deg`)} }`);
  if (s.skewY) tf.push(`{ skewY: ${lit(`${s.skewY}deg`)} }`);
  if (tf.length) view.transform = `[${s.perspective ? `{ perspective: ${s.perspective} }, ` : ""}${tf.join(", ")}]`;
  if (s.transformOrigin) view.transformOrigin = lit(s.transformOrigin);
  if (s.backfaceHidden !== undefined) view.backfaceVisibility = lit(s.backfaceHidden ? "hidden" : "visible");
  const filters = [s.blur ? `blur(${s.blur}px)` : "", s.brightness !== undefined ? `brightness(${s.brightness}%)` : "", s.contrast !== undefined ? `contrast(${s.contrast}%)` : "", s.saturate !== undefined ? `saturate(${s.saturate}%)` : "", s.grayscale ? `grayscale(${s.grayscale}%)` : "", s.sepia ? `sepia(${s.sepia}%)` : "", s.hueRotate ? `hue-rotate(${s.hueRotate}deg)` : "", s.invert ? `invert(${s.invert}%)` : ""].filter(Boolean);
  if (filters.length) view.filter = lit(filters.join(" "));
  if (s.blend && s.blend !== "normal") view.mixBlendMode = lit(s.blend);
  if (s.aspectRatio) { const a = /^(\d*\.?\d+)\s*[/:]\s*(\d*\.?\d+)$/.exec(s.aspectRatio); if (a) view.aspectRatio = String(Number(a[1]) / Number(a[2])); else if (/^\d*\.?\d+$/.test(s.aspectRatio)) view.aspectRatio = s.aspectRatio; }
  if (s.alignSelf) view.alignSelf = lit(ALIGN[s.alignSelf]);
  if (s.backdropBlur) r.warn("Backdrop blur (frosted glass)");
  if (s.mask) r.warn("Masks");
  if (s.gradientText) r.warn("Gradient text");
  if (s.textStroke) r.warn("Text outlines");
  if (s.css) r.warn("Extra CSS on layers");
  if (s.columns !== undefined || s.gridMin !== undefined || s.gridAreas) { /* grids are laid out by <Grid> */ }
  return out;
}
const unq = (s: string | undefined) => (s === undefined ? undefined : JSON.parse(s) as string);

/** Text-ish keys move to the inherited text style; the rest stays on the view. */
export function splitText(st: RnStyle): RnStyle {
  for (const k of Object.keys(st.view)) if (isTextKey(k)) { st.text[k] = st.view[k]!; delete st.view[k]; }
  return st;
}
export const objSrc = (o: Record<string, string>) => `{ ${Object.entries(o).map(([k, v]) => `${k}: ${v}`).join(", ")} }`;
