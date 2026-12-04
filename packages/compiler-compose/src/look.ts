/**
 * Resolved styles → Jetpack Compose. Same resolver as React Native + SwiftUI (phones get desktop + tablet + phone,
 * screens ≥ 768dp get desktop + tablet); lengths become Float expressions of the window (`scr.width` / `scr.height`, dp),
 * colors `css("#…")`. Kotlin named arguments mean the order never matters.
 */
import type { StyleTokens } from "../../core/src/types.ts";
import { Resolver, rnStyle, type RnStyle } from "../../compiler-rn/src/style.ts";

/** Kotlin string literal ($ escaped so text never turns into a template). */
export const K = (s: string) => `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\$/g, "\\$").replace(/\n/g, "\\n").replace(/\r/g, "\\r").replace(/\t/g, "\\t")}"`;
const unq = (v: string | undefined) => { if (v === undefined) return undefined; try { const x = JSON.parse(v) as unknown; return typeof x === "string" ? x : undefined; } catch { return undefined; } };

/** Numbers as Float literals (16 → 16f, 0.5 → 0.5f). */
const floats = (src: string) => src.replace(/(?<![\w.])(\d+\.?\d*|\.\d+)(?![\w.])/g, (m) => `${m.startsWith(".") ? `0${m}` : m.replace(/\.$/, "")}f`);

/** JS length source (from the resolver) → Kotlin Float source (dp); undefined = not a plain length. */
export function len(js: string | undefined): string | undefined {
  if (js === undefined) return undefined;
  if (unq(js) !== undefined) return undefined; // "auto", percentages: handled by the caller
  const out = js.replace(/Math\.round\(/g, "round(").replace(/Math\.min\(/g, "min(").replace(/Math\.max\(/g, "max(").replace(/\bw\b/g, "scr.width").replace(/\bh\b/g, "scr.height");
  return /^[\d\s.+\-*/(),]*$|scr\.|round|min|max/.test(out) ? floats(out) : undefined;
}
export const pct = (js: string | undefined) => { const q = unq(js); const m = q ? /^(-?\d*\.?\d+)%$/.exec(q) : null; return m ? Number(m[1]) : undefined; };
export const color = (js: string | undefined) => { const q = unq(js); return q ? `css(${K(q)})` : undefined; };

/** Phone vs wide: one value when they agree, else `(if (wide) a else b)`. */
export function pick(a: string | undefined, b: string | undefined, none = "null"): string | undefined {
  if (a === undefined && b === undefined) return undefined;
  if (a === b) return a;
  return `(if (wide) ${a ?? none} else ${b ?? none})`;
}

const WEIGHT: Record<string, string> = { "100": "FontWeight.Thin", "200": "FontWeight.ExtraLight", "300": "FontWeight.Light", "400": "FontWeight.Normal", "500": "FontWeight.Medium", "600": "FontWeight.SemiBold", "700": "FontWeight.Bold", "800": "FontWeight.ExtraBold", "900": "FontWeight.Black", normal: "FontWeight.Normal", bold: "FontWeight.Bold" };
export const weight = (js: string | undefined) => { const q = unq(js); return q ? WEIGHT[q] : undefined; };

export interface Pair { w: RnStyle; p: RnStyle }
export function resolve(t: { wide: StyleTokens; phone: StyleTokens }, r: Resolver, row: { wide: boolean; phone: boolean }): Pair {
  const fonts = () => undefined;
  return { w: rnStyle(t.wide, r, "tablet", { row: row.wide, fonts }), p: rnStyle(t.phone, r, "phone", { row: row.phone, fonts }) };
}

function shadowOf(js: string | undefined): string | undefined {
  const q = unq(js);
  if (!q || q === "none") return undefined;
  const first = q.split(/,(?![^(]*\))/)[0]!.trim();
  if (first.startsWith("inset")) return undefined;
  const nums = first.match(/-?\d*\.?\d+(?=px|\s|$)/g) ?? [];
  const blur = nums[2] ?? "0";
  return Number(blur) > 0 ? `${Number(blur) / 2}f` : undefined;
}
function transformOf(js: string | undefined): { rotate?: string; scale?: string } {
  if (!js) return {};
  const rot = /rotate: "(-?\d*\.?\d+)deg"/.exec(js)?.[1];
  const sc = /scale: (-?\d*\.?\d+)/.exec(js)?.[1];
  return { ...(rot ? { rotate: `${rot}f` } : {}), ...(sc ? { scale: `${sc}f` } : {}) };
}

/** `Look(...)` arguments for a layer's box ("" when there's nothing to apply). */
export function lookArgs(pr: Pair, o: { align?: string; fillDefault?: boolean } = {}): string {
  const W = pr.w.view, P = pr.p.view;
  const L = (k: string) => pick(len(W[k]), len(P[k]));
  const edge = (src: Record<string, string>, base: "padding" | "margin") => {
    const all = len(src[base]), hz = len(src[`${base}Horizontal`]), vt = len(src[`${base}Vertical`]);
    return { top: len(src[`${base}Top`]) ?? vt ?? all, bottom: len(src[`${base}Bottom`]) ?? vt ?? all, side: hz ?? all };
  };
  const insets = (base: "padding" | "margin") => {
    const a = edge(W, base), b = edge(P, base);
    const t = pick(a.top, b.top, "0f"), bt = pick(a.bottom, b.bottom, "0f"), s = pick(a.side, b.side, "0f");
    if (!t && !bt && !s) return undefined;
    return `Edges(top = ${t ?? "0f"}, side = ${s ?? "0f"}, bottom = ${bt ?? "0f"})`;
  };
  const fillW = pct(W.width) !== undefined && pct(W.width)! >= 100, fillP = pct(P.width) !== undefined && pct(P.width)! >= 100;
  const flexW = W.flex === "1", flexP = P.flex === "1";
  const fill = (fillW || flexW) === (fillP || flexP) ? (fillW || flexW || o.fillDefault ? "true" : undefined) : `(if (wide) ${fillW || flexW} else ${fillP || flexP})`;
  const bg = pick(color(W.backgroundColor), color(P.backgroundColor));
  const bwA = len(W.borderWidth), bwB = len(P.borderWidth);
  const bw = bwA || bwB ? pick(bwA ?? "0f", bwB ?? "0f") : undefined;
  const bc = bw ? pick(color(W.borderColor) ?? "Theme.border", color(P.borderColor) ?? "Theme.border") : undefined;
  const tf = transformOf(W.transform), tfp = transformOf(P.transform);
  const aspect = pick(W.aspectRatio ? `${W.aspectRatio}f` : undefined, P.aspectRatio ? `${P.aspectRatio}f` : undefined);
  const op = (v: string | undefined) => (v !== undefined ? `${v}f` : undefined);
  const args: [string, string | undefined][] = [
    ["pad", insets("padding")], ["margin", insets("margin")],
    ["width", L("width")], ["height", L("height")], ["fill", fill],
    ["minW", L("minWidth")], ["maxW", L("maxWidth")], ["minH", L("minHeight")], ["maxH", L("maxHeight")],
    ["align", o.align], ["bg", bg], ["radius", L("borderRadius")], ["borderWidth", bw], ["borderColor", bc], ["shadow", pick(shadowOf(W.boxShadow), shadowOf(P.boxShadow))],
    ["opacity", pick(op(W.opacity), op(P.opacity), "1f")], ["rotate", pick(tf.rotate, tfp.rotate, "0f")], ["scale", pick(tf.scale, tfp.scale, "1f")],
    ["clip", W.overflow === '"hidden"' || P.overflow === '"hidden"' ? "true" : undefined], ["aspect", aspect],
  ];
  return args.filter(([, v]) => v !== undefined && v !== "null").map(([k, v]) => `${k} = ${v}`).join(", ");
}
/** Wrap a view in its box look (or leave it). */
export function withLook(view: string, args: string): string {
  if (!args) return view;
  return `Look(${args}) {\n${view.split("\n").map((l) => (l ? `  ${l}` : l)).join("\n")}\n}`;
}

/** Text looks inherit down the tree, like CSS. */
export interface TextLook { size?: string; weight?: string; family?: string; color?: string; align?: string; italic?: string; lh?: string; tracking?: string; upper?: string; underline?: string; strike?: string }
export function textLook(pr: Pair, base: TextLook): TextLook {
  const W = pr.w.text, P = pr.p.text;
  const out: TextLook = { ...base };
  const set = (k: keyof TextLook, v: string | undefined) => { if (v !== undefined) out[k] = v; };
  set("size", pick(len(W.fontSize), len(P.fontSize), base.size ?? "16f"));
  set("weight", pick(weight(W.fontWeight), weight(P.fontWeight), base.weight ?? "FontWeight.Normal"));
  set("color", pick(color(W.color), color(P.color), base.color ?? "Theme.text"));
  const al = (js: string | undefined) => { const q = unq(js); return q === "center" ? "TextAlign.Center" : q === "right" || q === "end" ? "TextAlign.End" : q ? "TextAlign.Start" : undefined; };
  set("align", pick(al(W.textAlign), al(P.textAlign), base.align ?? "TextAlign.Start"));
  if (unq(W.fontStyle) === "italic" || unq(P.fontStyle) === "italic") out.italic = "true";
  if (unq(W.textTransform) === "uppercase") out.upper = "true";
  if (unq(W.textDecorationLine) === "underline") out.underline = "true";
  if (unq(W.textDecorationLine) === "line-through") out.strike = "true";
  set("tracking", pick(len(W.letterSpacing), len(P.letterSpacing), "0f"));
  const lh = pr.w.lh ?? pr.p.lh;
  if (lh !== undefined) out.lh = `${lh}f`;
  return out;
}
/** WText(...) named arguments after `text`. */
export function textArgs(t: TextLook, extra: { lines?: number; heading?: boolean } = {}): string {
  const a: [string, string | undefined][] = [["size", t.size], ["weight", t.weight], ["family", t.family], ["color", t.color], ["align", t.align], ["italic", t.italic], ["lineHeight", t.lh], ["tracking", t.tracking === "0f" ? undefined : t.tracking], ["lines", extra.lines !== undefined ? String(extra.lines) : undefined], ["upper", t.upper], ["underline", t.underline], ["strike", t.strike], ["heading", extra.heading ? "true" : undefined]];
  return a.filter(([, v]) => v !== undefined).map(([k, v]) => `, ${k} = ${v}`).join("");
}
/** Box alignment matching the text alignment. */
export const boxAlign = (t: TextLook) => (t.align === "TextAlign.Center" ? "Alignment.TopCenter" : t.align === "TextAlign.End" ? "Alignment.TopEnd" : t.align?.startsWith("(if") ? t.align.replace(/TextAlign\.Center/g, "Alignment.TopCenter").replace(/TextAlign\.End/g, "Alignment.TopEnd").replace(/TextAlign\.Start/g, "Alignment.TopStart") : "Alignment.TopStart");
export const colAlign = (t: TextLook) => (t.align === "TextAlign.Center" ? "Alignment.CenterHorizontally" : t.align === "TextAlign.End" ? "Alignment.End" : "Alignment.Start");
