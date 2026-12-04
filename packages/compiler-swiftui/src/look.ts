/**
 * Resolved styles → SwiftUI. Uses the React Native compiler's resolver (same tokens, same breakpoints: phones get
 * desktop + tablet + phone, wide screens ≥ 768pt get desktop + tablet), then turns each value into Swift: lengths as
 * CGFloat expressions of the window (`scr.width` / `scr.height`), colors as `Color(css:)`.
 */
import type { StyleTokens } from "../../core/src/types.ts";
import { Resolver, rnStyle, type RnStyle } from "../../compiler-rn/src/style.ts";

export const S = (s: string) => `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n").replace(/\r/g, "\\r").replace(/\t/g, "\\t")}"`;
const unq = (v: string | undefined) => { if (v === undefined) return undefined; try { const x = JSON.parse(v) as unknown; return typeof x === "string" ? x : undefined; } catch { return undefined; } };

/** JS length source (from the resolver) → Swift CGFloat source; undefined = not a plain length. */
export function len(js: string | undefined): string | undefined {
  if (js === undefined) return undefined;
  const q = unq(js);
  if (q !== undefined) return undefined; // "auto", percentages: handled by the caller
  const out = js.replace(/Math\.round\(/g, "round(").replace(/Math\.min\(/g, "min(").replace(/Math\.max\(/g, "max(").replace(/\bw\b/g, "scr.width").replace(/\bh\b/g, "scr.height");
  return /^[\d\s.+\-*/(),]*$|scr\.|round|min|max/.test(out) ? out : undefined;
}
export const pct = (js: string | undefined) => { const q = unq(js); const m = q ? /^(-?\d*\.?\d+)%$/.exec(q) : null; return m ? Number(m[1]) : undefined; };
export const color = (js: string | undefined) => { const q = unq(js); return q ? `Color(css: ${S(q)})` : undefined; };

/** Phone vs wide: one literal when they agree, else `(wide ? a : b)`. */
export function pick(a: string | undefined, b: string | undefined, none = "nil"): string | undefined {
  if (a === undefined && b === undefined) return undefined;
  if (a === b) return a;
  return `(wide ? ${a ?? none} : ${b ?? none})`;
}

const WEIGHT: Record<string, string> = { "100": ".ultraLight", "200": ".thin", "300": ".light", "400": ".regular", "500": ".medium", "600": ".semibold", "700": ".bold", "800": ".heavy", "900": ".black", normal: ".regular", bold: ".bold" };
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
  const col = /(rgba?\([^)]*\)|#[0-9a-fA-F]{3,8})/.exec(first)?.[1] ?? "rgba(0,0,0,0.15)";
  const [x = "0", y = "0", blur = "0"] = nums;
  return `(${x}, ${y}, ${blur}, Color(css: ${S(col)}))`;
}
function transformOf(js: string | undefined): { rotate?: string; scale?: string } {
  if (!js) return {};
  const rot = /rotate: "(-?\d*\.?\d+)deg"/.exec(js)?.[1];
  const sc = /scale: (-?\d*\.?\d+)/.exec(js)?.[1];
  return { ...(rot ? { rotate: rot } : {}), ...(sc ? { scale: sc } : {}) };
}

/** `.modifier(Look(...))` for a layer's box (arguments in declaration order), or "" when there's nothing to apply. */
export function lookMod(pr: Pair, o: { align?: string; fillDefault?: boolean } = {}): string {
  const W = pr.w.view, P = pr.p.view;
  const L = (k: string) => pick(len(W[k]), len(P[k]));
  const edge = (src: Record<string, string>, base: "padding" | "margin") => {
    const all = len(src[base]), hz = len(src[`${base}Horizontal`]), vt = len(src[`${base}Vertical`]);
    const top = len(src[`${base}Top`]) ?? vt ?? all, bottom = len(src[`${base}Bottom`]) ?? vt ?? all, side = hz ?? all;
    return { top, bottom, side };
  };
  const insets = (base: "padding" | "margin") => {
    const a = edge(W, base), b = edge(P, base);
    const t = pick(a.top, b.top, "0"), bt = pick(a.bottom, b.bottom, "0"), s = pick(a.side, b.side, "0");
    if (!t && !bt && !s) return undefined;
    return `EdgeInsets(top: ${t ?? 0}, leading: ${s ?? 0}, bottom: ${bt ?? 0}, trailing: ${s ?? 0})`;
  };
  const fillW = pct(W.width) !== undefined && pct(W.width)! >= 100, fillP = pct(P.width) !== undefined && pct(P.width)! >= 100;
  const flexW = W.flex === "1", flexP = P.flex === "1";
  const fill = (fillW || flexW) === (fillP || flexP) ? (fillW || flexW || o.fillDefault ? "true" : undefined) : `wide ? ${fillW || flexW} : ${fillP || flexP}`;
  const bg = pick(color(W.backgroundColor), color(P.backgroundColor));
  const bwA = len(W.borderWidth), bwB = len(P.borderWidth);
  const border = bwA || bwB ? pick(bwA ? `(${bwA}, ${color(W.borderColor) ?? "Theme.border"})` : undefined, bwB ? `(${bwB}, ${color(P.borderColor) ?? "Theme.border"})` : undefined) : undefined;
  const sh = pick(shadowOf(W.boxShadow), shadowOf(P.boxShadow));
  const tf = transformOf(W.transform), tfp = transformOf(P.transform);
  const aspect = pick(W.aspectRatio, P.aspectRatio);
  const args: [string, string | undefined][] = [
    ["pad", insets("padding")], ["margin", insets("margin")],
    ["width", L("width")], ["height", L("height")], ["fill", fill],
    ["minW", L("minWidth")], ["maxW", L("maxWidth")], ["minH", L("minHeight")], ["maxH", L("maxHeight")],
    ["align", o.align], ["bg", bg], ["radius", L("borderRadius")], ["border", border], ["shadow", sh],
    ["opacity", pick(W.opacity, P.opacity, "1")], ["rotate", pick(tf.rotate, tfp.rotate, "0")], ["scale", pick(tf.scale, tfp.scale, "1")],
    ["clip", W.overflow === '"hidden"' || P.overflow === '"hidden"' ? "true" : undefined], ["aspect", aspect],
  ];
  const used = args.filter(([, v]) => v !== undefined && v !== "nil");
  return used.length ? `.modifier(Look(${used.map(([k, v]) => `${k}: ${v}`).join(", ")}))` : "";
}

/** Text looks inherit down the tree, like CSS. */
export interface TextLook { size?: string; weight?: string; family?: string; color?: string; align?: string; italic?: string; lh?: string; tracking?: string; upper?: string; underline?: string; strike?: string }
export function textLook(pr: Pair, base: TextLook): TextLook {
  const W = pr.w.text, P = pr.p.text;
  const out: TextLook = { ...base };
  const set = (k: keyof TextLook, v: string | undefined) => { if (v !== undefined) out[k] = v; };
  set("size", pick(len(W.fontSize), len(P.fontSize), base.size ?? "16"));
  set("weight", pick(weight(W.fontWeight), weight(P.fontWeight), base.weight ?? ".regular"));
  set("color", pick(color(W.color), color(P.color), base.color ?? "Theme.text"));
  const al = (js: string | undefined) => { const q = unq(js); return q === "center" ? ".center" : q === "right" || q === "end" ? ".trailing" : q ? ".leading" : undefined; };
  set("align", pick(al(W.textAlign), al(P.textAlign), base.align ?? ".leading"));
  if (unq(W.fontStyle) === "italic" || unq(P.fontStyle) === "italic") out.italic = "true";
  if (unq(W.textTransform) === "uppercase") out.upper = "true";
  if (unq(W.textDecorationLine) === "underline") out.underline = "true";
  if (unq(W.textDecorationLine) === "line-through") out.strike = "true";
  set("tracking", pick(len(W.letterSpacing), len(P.letterSpacing), "0"));
  const lh = pr.w.lh ?? pr.p.lh;
  if (lh !== undefined) out.lh = String(lh);
  return out;
}
/** WText(...) arguments after `text:` in declaration order. */
export function textArgs(t: TextLook, extra: { lines?: number; heading?: boolean } = {}): string {
  const a: [string, string | undefined][] = [["size", t.size], ["weight", t.weight], ["family", t.family], ["color", t.color], ["align", t.align], ["italic", t.italic], ["lineHeight", t.lh], ["tracking", t.tracking === "0" ? undefined : t.tracking], ["lines", extra.lines !== undefined ? String(extra.lines) : undefined], ["upper", t.upper], ["underline", t.underline], ["strike", t.strike], ["heading", extra.heading ? "true" : undefined]];
  return a.filter(([, v]) => v !== undefined).map(([k, v]) => `, ${k}: ${v}`).join("");
}
export const frameAlign = (t: TextLook) => (t.align === ".center" ? ".center" : t.align === ".trailing" ? ".trailing" : t.align?.startsWith("(wide") ? `(${t.align.replace(/\.leading/g, "Alignment.leading").replace(/\.center/g, "Alignment.center").replace(/\.trailing/g, "Alignment.trailing")})` : ".leading");
