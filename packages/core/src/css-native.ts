/**
 * v1.2e: the website's CSS, worked out for the native apps. Phones have no stylesheet, so before a native compile
 * (React Native, SwiftUI, Compose) the site stylesheet (imported CSS, Tailwind's generated utilities, CSS modules) plus
 * each HTML layer's own inline style go through the cascade here: selectors matched against the layer tree, media
 * queries evaluated at the desktop / tablet / phone widths, specificity + source order, !important, custom properties
 * (var()) resolved. What comes out is Wren style tokens on each layer (desktop as the base, tablet + phone overrides),
 * which every native compiler already understands. The project itself is never changed: this runs on a copy.
 */
import type { Node, Project, ShadowLayer, StyleTokens } from "./types.ts";
import { htmlTreeToNodes, parseStyleAttr, staticHtml } from "./html.ts";

export const NATIVE_WIDTHS = { desktop: 1280, tablet: 820, phone: 390 } as const;

/* ---------------------------------------------------------------- the stylesheet */
interface Decl { prop: string; value: string; important: boolean }
export interface Rule { selector: string; decls: Decl[]; media: string[]; order: number }

const stripComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, "");
function decls(body: string): Decl[] {
  const out: Decl[] = [];
  let depth = 0, cur = "";
  const flush = () => {
    const i = cur.indexOf(":");
    if (i > 0) {
      const prop = cur.slice(0, i).trim().toLowerCase();
      let value = cur.slice(i + 1).trim();
      const important = /!\s*important\s*$/i.test(value);
      if (important) value = value.replace(/!\s*important\s*$/i, "").trim();
      if (prop && value) out.push({ prop: prop.startsWith("--") ? cur.slice(0, i).trim() : prop, value, important });
    }
    cur = "";
  };
  for (const ch of body) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === ";" && depth <= 0) { flush(); continue; }
    cur += ch;
  }
  flush();
  return out;
}

/** Rules in source order, each with the media queries around it (@supports / @layer are opened up). */
export function parseSheet(css: string): Rule[] {
  const src = stripComments(css);
  const rules: Rule[] = [];
  let order = 0;
  const walk = (s: string, media: string[]) => {
    let i = 0;
    while (i < s.length) {
      const open = s.indexOf("{", i);
      if (open < 0) break;
      const head = s.slice(i, open).trim();
      // matching close brace
      let depth = 1, j = open + 1;
      while (j < s.length && depth) { if (s[j] === "{") depth++; else if (s[j] === "}") depth--; j++; }
      const body = s.slice(open + 1, j - 1);
      const at = /^@([\w-]+)\s*([\s\S]*)$/.exec(head.replace(/^[;\s]+/, ""));
      const h = head.replace(/^[^{}]*;/, "").trim();
      if (at) {
        const kind = at[1]!.toLowerCase();
        if (kind === "media") walk(body, [...media, at[2]!.trim()]);
        else if (kind === "supports" || kind === "layer" || kind === "container" || kind === "scope") walk(body, media);
        // @keyframes, @font-face, @page, @property: not styles of layers
      } else if (h) rules.push({ selector: h, decls: decls(body), media, order: order++ });
      i = j;
    }
  };
  walk(src, []);
  return rules;
}

/** Does this media query hold on a screen this wide? (min/max width in px, rem, em; screen; nothing else.) */
export function mediaMatches(q: string, width: number): boolean {
  return q.split(",").some((part) => {
    const p = part.trim().toLowerCase();
    if (!p) return false;
    if (/^not\b/.test(p)) return !mediaMatches(p.replace(/^not\s+/, ""), width);
    return p.split(/\s+and\s+/).every((c) => {
      const t = c.trim().replace(/^only\s+/, "");
      if (t === "all" || t === "screen") return true;
      if (t === "print") return false;
      const m = /^\(\s*(min|max)-width\s*:\s*([\d.]+)(px|rem|em)?\s*\)$/.exec(t);
      if (m) { const v = Number(m[2]) * (m[3] === "rem" || m[3] === "em" ? 16 : 1); return m[1] === "min" ? width >= v : width <= v; }
      const r = /^\(\s*width\s*(>=|<=|>|<)\s*([\d.]+)(px|rem|em)?\s*\)$/.exec(t);
      if (r) { const v = Number(r[2]) * (r[3] === "rem" || r[3] === "em" ? 16 : 1); return r[1] === ">=" ? width >= v : r[1] === "<=" ? width <= v : r[1] === ">" ? width > v : width < v; }
      if (/orientation\s*:\s*portrait/.test(t)) return width < 600;
      if (/orientation\s*:\s*landscape/.test(t)) return width >= 600;
      return false; // hover, prefers-color-scheme: dark, reduced motion…: the default look
    });
  });
}

/* ---------------------------------------------------------------- selectors */
interface El { node: Node; tag: string; classes: Set<string>; id: string; attrs: Record<string, string>; parent: El | null; index: number; siblings: El[]; root: boolean }
interface Compound { tag: string; ids: string[]; classes: string[]; attrs: { k: string; op: string; v: string }[]; pseudos: string[]; nots: Compound[] }
type Part = { c: Compound; comb: " " | ">" | "+" | "~" | "" };

function parseCompound(s: string): Compound | null {
  const c: Compound = { tag: "", ids: [], classes: [], attrs: [], pseudos: [], nots: [] };
  let i = 0;
  const ident = () => { const m = /^(?:\\.|[\w-])+/.exec(s.slice(i)); if (!m) return null; i += m[0].length; return m[0].replace(/\\(.)/g, "$1"); };
  if (s[i] === "*") i++;
  else { const t = /^[a-zA-Z][\w-]*/.exec(s); if (t) { c.tag = t[0].toLowerCase(); i += t[0].length; } }
  while (i < s.length) {
    const ch = s[i];
    if (ch === ".") { i++; const n = ident(); if (!n) return null; c.classes.push(n); }
    else if (ch === "#") { i++; const n = ident(); if (!n) return null; c.ids.push(n); }
    else if (ch === "[") { const end = s.indexOf("]", i); if (end < 0) return null; const m = /^\[\s*([\w-]+)\s*(?:([~|^$*]?=)\s*["']?([^"'\]]*)["']?)?\s*\]$/.exec(s.slice(i, end + 1)); if (!m) return null; c.attrs.push({ k: m[1]!.toLowerCase(), op: m[2] ?? "", v: m[3] ?? "" }); i = end + 1; }
    else if (ch === ":") {
      const dbl = s[i + 1] === ":";
      i += dbl ? 2 : 1;
      const n = ident(); if (!n) return null;
      let arg = "";
      if (s[i] === "(") { let d = 1, j = i + 1; while (j < s.length && d) { if (s[j] === "(") d++; else if (s[j] === ")") d--; j++; } arg = s.slice(i + 1, j - 1); i = j; }
      const name = n.toLowerCase();
      if (dbl || ["before", "after", "placeholder", "marker", "selection", "first-line", "first-letter", "backdrop", "file-selector-button"].includes(name)) return null; // pseudo-elements: not the layer itself
      if (name === "not") { for (const a of arg.split(",")) { const x = parseCompound(a.trim()); if (!x) return null; c.nots.push(x); } }
      else if (name === "is" || name === "where") { const x = parseCompound(arg.split(",")[0]!.trim()); if (!x) return null; c.tag ||= x.tag; c.classes.push(...x.classes); c.ids.push(...x.ids); c.attrs.push(...x.attrs); }
      else c.pseudos.push(arg ? `${name}(${arg})` : name);
    } else return null;
  }
  return c;
}
function parseSelector(sel: string): Part[] | null {
  const parts: Part[] = [];
  const toks = sel.trim().replace(/\s*([>+~])\s*/g, " $1 ").split(/\s+/);
  let comb: Part["comb"] = "";
  for (const t of toks) {
    if (t === ">" || t === "+" || t === "~") { comb = t; continue; }
    const c = parseCompound(t);
    if (!c) return null;
    parts.push({ c, comb: parts.length ? (comb || " ") : "" });
    comb = "";
  }
  return parts.length ? parts : null;
}
/** a, b, c (ids, classes + attributes + pseudo-classes, tags). */
function specificity(parts: Part[]): number {
  let a = 0, b = 0, c = 0;
  const add = (x: Compound) => { a += x.ids.length; b += x.classes.length + x.attrs.length + x.pseudos.length; if (x.tag) c++; for (const n of x.nots) add(n); };
  for (const p of parts) add(p.c);
  return a * 10000 + b * 100 + c;
}
const STATE = new Set(["hover", "focus", "active", "visited", "focus-visible", "focus-within", "checked", "disabled", "invalid", "target", "open", "placeholder-shown", "indeterminate", "autofill", "read-only", "user-invalid"]);
function compoundMatches(c: Compound, el: El): boolean {
  if (c.tag && !(c.tag === el.tag || (el.root && (c.tag === "html" || c.tag === "body")))) return false;
  for (const id of c.ids) if (el.id !== id) return false;
  for (const cl of c.classes) if (!el.classes.has(cl)) return false;
  for (const a of c.attrs) {
    const v = a.k === "class" ? [...el.classes].join(" ") : el.attrs[a.k];
    if (v === undefined) return false;
    if (a.op === "=" && v !== a.v) return false;
    if (a.op === "~=" && !v.split(/\s+/).includes(a.v)) return false;
    if (a.op === "^=" && !v.startsWith(a.v)) return false;
    if (a.op === "$=" && !v.endsWith(a.v)) return false;
    if (a.op === "*=" && !v.includes(a.v)) return false;
    if (a.op === "|=" && !(v === a.v || v.startsWith(`${a.v}-`))) return false;
  }
  for (const p of c.pseudos) {
    if (STATE.has(p)) return false;
    if (p === "root") { if (!el.root) return false; continue; }
    if (p === "first-child") { if (el.index !== 0) return false; continue; }
    if (p === "last-child") { if (el.index !== el.siblings.length - 1) return false; continue; }
    if (p === "only-child") { if (el.siblings.length !== 1) return false; continue; }
    if (p === "empty") { if ((el.node.children ?? []).length || el.node.props.text) return false; continue; }
    const nth = /^nth-(child|last-child)\((.+)\)$/.exec(p);
    if (nth) {
      const pos = nth[1] === "child" ? el.index + 1 : el.siblings.length - el.index;
      const f = nth[2]!.trim().toLowerCase();
      const m = f === "odd" ? [2, 1] : f === "even" ? [2, 0] : /^([+-]?\d*)n\s*([+-]\s*\d+)?$/.test(f) ? (() => { const r = /^([+-]?\d*)n\s*([+-]\s*\d+)?$/.exec(f)!; return [r[1] === "" || r[1] === "+" ? 1 : r[1] === "-" ? -1 : Number(r[1]), Number((r[2] ?? "0").replace(/\s/g, ""))]; })() : /^\d+$/.test(f) ? [0, Number(f)] : null;
      if (!m) return false;
      const [A, B] = m as [number, number];
      if (A === 0 ? pos !== B : (pos - B) / A < 0 || (pos - B) % A !== 0) return false;
      continue;
    }
    return false; // anything else we can't tell: leave the rule out
  }
  for (const n of c.nots) if (compoundMatches(n, el)) return false;
  return true;
}
function matches(parts: Part[], el: El): boolean {
  const at = (k: number, e: El | null): boolean => {
    if (!e) return false;
    const p = parts[k]!;
    if (!compoundMatches(p.c, e)) return false;
    if (k === 0) return true;
    const comb = p.comb;
    if (comb === ">") return at(k - 1, e.parent);
    if (comb === " ") { for (let a = e.parent; a; a = a.parent) if (at(k - 1, a)) return true; return false; }
    if (comb === "+") return at(k - 1, e.index > 0 ? e.siblings[e.index - 1]! : null);
    for (let i = e.index - 1; i >= 0; i--) if (at(k - 1, e.siblings[i]!)) return true;
    return false;
  };
  return at(parts.length - 1, el);
}

/* ---------------------------------------------------------------- values */
const NAMED: Record<string, string> = { white: "#ffffff", black: "#000000", transparent: "rgba(0, 0, 0, 0)", red: "#ff0000", blue: "#0000ff", green: "#008000", gray: "#808080", grey: "#808080", orange: "#ffa500", yellow: "#ffff00", purple: "#800080", pink: "#ffc0cb", navy: "#000080", teal: "#008080", silver: "#c0c0c0", maroon: "#800000", olive: "#808000", lime: "#00ff00", aqua: "#00ffff", fuchsia: "#ff00ff", whitesmoke: "#f5f5f5", gainsboro: "#dcdcdc", lightgray: "#d3d3d3", darkgray: "#a9a9a9", dimgray: "#696969", crimson: "#dc143c", tomato: "#ff6347", gold: "#ffd700", indigo: "#4b0082", coral: "#ff7f50", salmon: "#fa8072", skyblue: "#87ceeb", steelblue: "#4682b4", slategray: "#708090", tan: "#d2b48c", beige: "#f5f5dc", ivory: "#fffff0", khaki: "#f0e68c", lavender: "#e6e6fa", plum: "#dda0dd", orchid: "#da70d6", violet: "#ee82ee", turquoise: "#40e0d0", chocolate: "#d2691e", sienna: "#a0522d", brown: "#a52a2a" };
const hex2 = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
/** Any CSS colour → #rrggbb, or rgba() when see-through. null = not a colour we can read. */
export function nativeColor(v: string): string | null {
  const s = v.trim().toLowerCase();
  if (s === "currentcolor" || s === "inherit" || s === "initial" || s === "unset" || s === "revert") return null;
  if (NAMED[s]) return NAMED[s]!;
  let m = /^#([0-9a-f]{3,8})$/.exec(s);
  if (m) {
    let h = m[1]!;
    if (h.length === 3 || h.length === 4) h = h.split("").map((c) => c + c).join("");
    if (h.length === 6) return `#${h}`;
    if (h.length === 8) { const a = parseInt(h.slice(6), 16) / 255; return a >= 0.999 ? `#${h.slice(0, 6)}` : `rgba(${parseInt(h.slice(0, 2), 16)}, ${parseInt(h.slice(2, 4), 16)}, ${parseInt(h.slice(4, 6), 16)}, ${+a.toFixed(3)})`; }
    return null;
  }
  m = /^rgba?\(\s*([\d.]+%?)[\s,]+([\d.]+%?)[\s,]+([\d.]+%?)\s*(?:[,/]\s*([\d.]+%?))?\s*\)$/.exec(s);
  if (m) {
    const ch = (x: string) => (x.endsWith("%") ? Number(x.slice(0, -1)) * 2.55 : Number(x));
    const a = m[4] === undefined ? 1 : m[4].endsWith("%") ? Number(m[4].slice(0, -1)) / 100 : Number(m[4]);
    const [r, g, b] = [ch(m[1]!), ch(m[2]!), ch(m[3]!)];
    return a >= 0.999 ? `#${hex2(r)}${hex2(g)}${hex2(b)}` : `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, ${+a.toFixed(3)})`;
  }
  m = /^hsla?\(\s*([\d.]+)(?:deg)?[\s,]+([\d.]+)%[\s,]+([\d.]+)%\s*(?:[,/]\s*([\d.]+%?))?\s*\)$/.exec(s);
  if (m) {
    const h = Number(m[1]) / 360, sat = Number(m[2]) / 100, l = Number(m[3]) / 100;
    const a = m[4] === undefined ? 1 : m[4].endsWith("%") ? Number(m[4].slice(0, -1)) / 100 : Number(m[4]);
    const q = l < 0.5 ? l * (1 + sat) : l + sat - l * sat, p = 2 * l - q;
    const f = (t: number) => { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
    const [r, g, b] = [f(h + 1 / 3) * 255, f(h) * 255, f(h - 1 / 3) * 255];
    return a >= 0.999 ? `#${hex2(r)}${hex2(g)}${hex2(b)}` : `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, ${+a.toFixed(3)})`;
  }
  return null;
}
/** A length → px number, or a string the native compilers read (%, vw, vh, auto, calc…). */
function len(v: string, fontSize = 16): StyleValue | null {
  const s = v.trim();
  if (s === "0") return 0;
  const m = /^(-?[\d.]+)(px|rem|em)?$/.exec(s);
  if (m) return Math.round(Number(m[1]) * (m[2] === "rem" ? 16 : m[2] === "em" ? fontSize : 1) * 100) / 100;
  if (/^-?[\d.]+(%|vw|vh|svh|dvh|lvh|vmin|vmax)$/.test(s) || s === "auto" || /^(min|max|clamp|calc)\(/.test(s) || s === "fit-content" || s === "max-content" || s === "min-content") return s;
  return null;
}
type StyleValue = string | number;
function boxSides(v: string): [string, string, string, string] {
  const p = v.trim().split(/\s+(?![^(]*\))/);
  const [t, r = t, b = t, l = r] = p as [string, string?, string?, string?];
  return [t!, r!, b!, l!];
}
const ALIGN: Record<string, StyleTokens["align"]> = { "flex-start": "start", start: "start", "self-start": "start", center: "center", "flex-end": "end", end: "end", "self-end": "end", stretch: "stretch", baseline: "start", normal: "stretch" };
const JUSTIFY: Record<string, StyleTokens["justify"]> = { "flex-start": "start", start: "start", left: "start", center: "center", "flex-end": "end", end: "end", right: "end", "space-between": "between", "space-around": "around", "space-evenly": "around", normal: "start" };
function shadowsOf(v: string): ShadowLayer[] | null {
  if (v.trim() === "none") return [];
  const out: ShadowLayer[] = [];
  for (const raw of v.split(/,(?![^(]*\))/)) {
    let s = raw.trim();
    const inset = /\binset\b/.test(s); s = s.replace(/\binset\b/, "").trim();
    const colorM = /(#[0-9a-f]{3,8}|rgba?\([^)]*\)|hsla?\([^)]*\)|\b[a-z]+\b)\s*$/i.exec(s) ?? /^(#[0-9a-f]{3,8}|rgba?\([^)]*\)|hsla?\([^)]*\)|[a-z]+)\s/i.exec(s);
    let color = "rgba(0, 0, 0, 0.15)";
    if (colorM) { const c = nativeColor(colorM[1]!); if (c) { color = c; s = s.replace(colorM[1]!, "").trim(); } }
    const nums = s.split(/\s+/).map((x) => len(x)).filter((x): x is number => typeof x === "number");
    if (nums.length < 2) continue;
    if (/rgba\(\s*0,\s*0,\s*0,\s*0\)/.test(color) && !nums[2] && !nums[3]) continue; // "0 0 #0000": nothing
    out.push({ x: nums[0]!, y: nums[1]!, blur: nums[2] ?? 0, spread: nums[3] ?? 0, color, ...(inset ? { inset: true } : {}) } as ShadowLayer);
  }
  return out;
}

/** Computed declarations (prop → value) → Wren style tokens. */
export function declsToTokens(d: Map<string, string>, fontSize = 16): StyleTokens {
  const t: StyleTokens = {};
  const g = (k: string) => d.get(k);
  const fs = g("font-size") ? len(g("font-size")!, fontSize) : null;
  const em = typeof fs === "number" ? fs : fontSize;
  if (typeof fs === "number") t.fontSize = fs;
  const disp = g("display");
  if (disp === "none") t.hidden = true;
  if (disp === "flex" || disp === "inline-flex") { const dir = g("flex-direction") ?? "row"; t.direction = dir.startsWith("column") ? "column" : "row"; }
  else if (g("flex-direction") && disp !== "grid") t.direction = g("flex-direction")!.startsWith("column") ? "column" : "row";
  if (disp === "grid" || disp === "inline-grid") {
    const cols = g("grid-template-columns");
    if (cols) {
      const rep = /^repeat\(\s*(\d+)\s*,/.exec(cols);
      const fit = /^repeat\(\s*auto-(?:fit|fill)\s*,\s*minmax\(\s*([\d.]+)(px|rem)\s*,/.exec(cols);
      if (rep) t.columns = Number(rep[1]);
      else if (fit) t.gridMin = Number(fit[1]) * (fit[2] === "rem" ? 16 : 1);
      else if (cols !== "none") t.columns = cols.split(/\s+(?![^(]*\))/).filter(Boolean).length;
    } else t.columns = 1;
  }
  if (g("flex-wrap")) t.wrap = g("flex-wrap") === "wrap" || g("flex-wrap") === "wrap-reverse";
  if (g("align-items") && ALIGN[g("align-items")!]) t.align = ALIGN[g("align-items")!];
  if (g("justify-content") && JUSTIFY[g("justify-content")!]) t.justify = JUSTIFY[g("justify-content")!];
  if (g("place-items") && ALIGN[g("place-items")!.split(/\s+/)[0]!]) t.align = ALIGN[g("place-items")!.split(/\s+/)[0]!];
  if (g("align-self") && ALIGN[g("align-self")!]) t.alignSelf = ALIGN[g("align-self")!] as StyleTokens["alignSelf"];
  const gap = g("gap") ? boxSides(g("gap")!) : null;
  const rg = g("row-gap") ?? gap?.[0], cg = g("column-gap") ?? gap?.[1];
  if (rg !== undefined && cg !== undefined && rg === cg) { const v = len(rg, em); if (v !== null) t.gap = v; }
  else { if (rg !== undefined) { const v = len(rg, em); if (v !== null) t.rowGap = v; } if (cg !== undefined) { const v = len(cg, em); if (v !== null) { t.columnGap = v; t.gap = v; } } }
  // padding + margin (per side, then folded)
  const sides = (base: string): [string?, string?, string?, string?] => {
    const all = g(base) ? boxSides(g(base)!) : [undefined, undefined, undefined, undefined];
    return [g(`${base}-top`) ?? g(`${base}-block-start`) ?? g(`${base}-block`) ?? all[0], g(`${base}-right`) ?? g(`${base}-inline-end`) ?? g(`${base}-inline`) ?? all[1], g(`${base}-bottom`) ?? g(`${base}-block-end`) ?? g(`${base}-block`) ?? all[2], g(`${base}-left`) ?? g(`${base}-inline-start`) ?? g(`${base}-inline`) ?? all[3]];
  };
  const [pt, pr, pb, pl] = sides("padding").map((x) => (x === undefined ? undefined : len(x, em) ?? undefined));
  if (pt !== undefined && pt === pr && pr === pb && pb === pl) t.padding = pt;
  else {
    if (pl !== undefined || pr !== undefined) t.paddingX = (pl ?? pr)!;
    if (pt !== undefined && pt === pb) t.paddingY = pt;
    else { if (pt !== undefined) t.paddingTop = pt; if (pb !== undefined) t.paddingBottom = pb; }
  }
  const [mt, mr, mb, ml] = sides("margin").map((x) => (x === undefined ? undefined : len(x, em) ?? undefined));
  if (mt !== undefined && mt === mr && mr === mb && mb === ml && mt !== "auto") t.margin = mt;
  else {
    if (ml !== undefined || mr !== undefined) t.marginX = ml === "auto" && mr === "auto" ? "auto" : (ml ?? mr)!;
    if (mt !== undefined) t.marginTop = mt;
    if (mb !== undefined) t.marginBottom = mb;
  }
  for (const [css, key] of [["width", "width"], ["max-width", "maxWidth"], ["min-width", "minWidth"], ["height", "height"], ["min-height", "minHeight"], ["max-height", "maxHeight"], ["top", "top"], ["right", "right"], ["bottom", "bottom"], ["left", "left"]] as const) {
    const v = g(css); if (v === undefined || v === "none") continue;
    const x = len(v, em); if (x !== null) (t as Record<string, unknown>)[key] = x;
  }
  if (g("inset")) { const [a, b, c, e] = boxSides(g("inset")!).map((x) => len(x, em)); if (a !== null) t.top = a!; if (b !== null) t.right = b!; if (c !== null) t.bottom = c!; if (e !== null) t.left = e!; }
  const pos = g("position"); if (pos === "relative" || pos === "absolute" || pos === "sticky" || pos === "fixed") t.position = pos;
  if (g("z-index") && /^-?\d+$/.test(g("z-index")!)) t.zIndex = Number(g("z-index"));
  const ov = g("overflow") ?? g("overflow-y"); if (ov) t.overflow = ov === "hidden" || ov === "clip" ? "hidden" : ov === "visible" ? "visible" : "auto";
  if (g("opacity") && Number.isFinite(Number(g("opacity")))) t.opacity = Number(g("opacity"));
  // colours + backgrounds
  const col = g("color") ? nativeColor(g("color")!) : null; if (col) t.color = col;
  const bgRaw = g("background-color") ?? (g("background") && !/url\(|gradient\(/.test(g("background")!) ? g("background") : undefined);
  const bg = bgRaw ? nativeColor(bgRaw) : null; if (bg) t.background = bg;
  const img = /url\(\s*["']?([^"')]+)["']?\s*\)/.exec(g("background-image") ?? g("background") ?? ""); if (img) t.backgroundImage = img[1]!;
  const bs = g("background-size"); if (bs === "cover" || bs === "contain" || bs === "auto") t.backgroundSize = bs;
  // borders
  const border = g("border");
  if (border) {
    if (border === "none" || border === "0") t.borderWidth = 0;
    else {
      const w = /(-?[\d.]+(?:px|rem|em)?)/.exec(border); const st = /\b(solid|dashed|dotted|double)\b/.exec(border); const c = border.replace(/(-?[\d.]+(?:px|rem|em)?)|\b(solid|dashed|dotted|double|none)\b/g, "").trim();
      if (w) { const x = len(w[1]!, em); if (typeof x === "number") t.borderWidth = x; } else if (st) t.borderWidth = 1;
      if (st) t.borderStyle = st[1] === "double" ? "solid" : st[1] as StyleTokens["borderStyle"];
      const cc = c ? nativeColor(c) : null; if (cc) t.borderColor = cc;
    }
  }
  const bw = g("border-width"); if (bw) { const x = len(boxSides(bw)[0], em); if (typeof x === "number") t.borderWidth = x; }
  const bst = g("border-style"); if (bst && /^(solid|dashed|dotted)$/.test(bst)) t.borderStyle = bst as StyleTokens["borderStyle"]; else if (bst === "none") t.borderWidth = 0;
  const bc = g("border-color"); if (bc) { const c = nativeColor(boxSides(bc)[0]); if (c) t.borderColor = c; }
  if (t.borderWidth && !t.borderStyle) t.borderStyle = "solid";
  if (t.borderWidth && !t.borderColor) t.borderColor = col ?? "#000000";
  // No border drawn: a style or colour is just noise (Tailwind's preflight sets both on everything).
  if (t.borderWidth === 0) { delete t.borderStyle; delete t.borderColor; }
  const rad = g("border-radius"); if (rad) { const x = len(boxSides(rad.split("/")[0]!)[0], em); if (x !== null) t.radius = typeof x === "string" && x.endsWith("%") ? 9999 : x; }
  const sh = g("box-shadow"); if (sh) { const s = shadowsOf(sh); if (s) t.shadows = s; }
  // text
  const fw = g("font-weight"); if (fw) { const n = fw === "bold" || fw === "bolder" ? 700 : fw === "normal" ? 400 : fw === "lighter" ? 300 : Number(fw); if (Number.isFinite(n)) t.fontWeight = n; }
  const ff = g("font-family"); if (ff && !/^(inherit|initial|unset|revert)$/.test(ff)) t.fontFamily = ff;
  const lh = g("line-height"); if (lh && lh !== "normal") { const n = /^[\d.]+$/.test(lh) ? Number(lh) : (() => { const x = len(lh, em); return typeof x === "number" ? x / em : null; })(); if (n && Number.isFinite(n)) t.lineHeight = Math.round(n * 100) / 100; }
  const ls = g("letter-spacing"); if (ls && ls !== "normal") { const x = len(ls, em); if (typeof x === "number") t.letterSpacing = x; }
  const ta = g("text-align"); if (ta === "left" || ta === "center" || ta === "right") t.textAlign = ta; else if (ta === "start") t.textAlign = "left"; else if (ta === "end") t.textAlign = "right";
  const tt = g("text-transform"); if (tt === "none" || tt === "uppercase" || tt === "lowercase" || tt === "capitalize") t.textTransform = tt;
  const fst = g("font-style"); if (fst === "italic" || fst === "normal") t.fontStyle = fst;
  const td = g("text-decoration-line") ?? g("text-decoration"); if (td) t.textDecoration = /underline/.test(td) ? "underline" : /line-through/.test(td) ? "line-through" : /none/.test(td) ? "none" : undefined;
  if (t.textDecoration === undefined) delete t.textDecoration;
  const ar = g("aspect-ratio"); if (ar && ar !== "auto") t.aspectRatio = ar.replace(/\s+/g, "");
  // flex items
  const flex = g("flex");
  if (flex) { const p = flex.trim().split(/\s+/); if (flex === "none") { t.flexGrow = 0; t.flexShrink = 0; } else if (flex === "auto") { t.flexGrow = 1; t.flexShrink = 1; } else if (/^[\d.]+$/.test(p[0]!)) { t.flexGrow = Number(p[0]); if (p[1] && /^[\d.]+$/.test(p[1])) t.flexShrink = Number(p[1]); if (p[2]) t.flexBasis = p[2]; else if (p.length === 1) t.flexBasis = "0%"; } }
  if (g("flex-grow")) t.flexGrow = Number(g("flex-grow"));
  if (g("flex-shrink")) t.flexShrink = Number(g("flex-shrink"));
  if (g("flex-basis")) t.flexBasis = g("flex-basis")!;
  const gc = g("grid-column"); const span = gc ? /span\s+(\d+)/.exec(gc) : null; if (span) t.colSpan = Number(span[1]); else if (gc === "1 / -1") t.colSpan = 99;
  const ws = g("white-space"); if (ws === "nowrap") t.textWrap = "nowrap";
  const lc = g("-webkit-line-clamp") ?? g("line-clamp"); if (lc && /^\d+$/.test(lc)) t.lineClamp = Number(lc);
  if (g("pointer-events") === "none") t.clickThrough = true;
  if (g("visibility") === "hidden") t.opacity = 0;
  return t;
}

/* ---------------------------------------------------------------- the cascade over a page */
const INHERITED_VARS = true;
function resolveVars(v: string, vars: Map<string, string>, depth = 0): string {
  if (!v.includes("var(") || depth > 8) return v;
  return resolveVars(v.replace(/var\(\s*(--[\w-]+)\s*(?:,\s*((?:[^()]|\([^()]*(?:\([^()]*\))?[^()]*\))*))?\)/g, (_m, name: string, fb?: string) => vars.get(name) ?? (fb !== undefined ? fb.trim() : "")), vars, depth + 1);
}
const isHtml = (n: Node) => n.type === "html.element";

interface Compiled { rule: Rule; parts: Part[]; spec: number }
function compileRules(rules: Rule[]): Compiled[] {
  const out: Compiled[] = [];
  for (const r of rules) for (const s of r.selector.split(/,(?![^(]*\))/)) { const parts = parseSelector(s); if (parts) out.push({ rule: r, parts, spec: specificity(parts) }); }
  return out;
}

/** One page root: every HTML layer's computed declarations at this width (prop → value), custom properties resolved. */
function computeAt(root: Node, rules: Compiled[], width: number): Map<string, Map<string, string>> {
  const live = rules.filter((c) => c.rule.media.every((m) => mediaMatches(m, width)));
  const out = new Map<string, Map<string, string>>();
  const visit = (n: Node, parent: El | null, index: number, siblings: El[], vars: Map<string, string>, isRoot: boolean) => {
    const attrs = (n.props.attrs ?? {}) as Record<string, string>;
    const el = siblings[index]!;
    const hits = (isRoot || isHtml(n) ? live.filter((c) => matches(c.parts, el)) : []).sort((a, b) => a.spec - b.spec || a.rule.order - b.rule.order);
    const map = new Map<string, { v: string; imp: boolean }>();
    const put = (d: Decl) => { const was = map.get(d.prop); if (was?.imp && !d.important) return; map.set(d.prop, { v: d.value, imp: d.important }); };
    for (const h of hits) for (const d of h.rule.decls) put(d);
    // The layer's own CSS (inline style attribute, layer CSS) beats the stylesheet, unless the sheet said !important.
    const own = [...Object.entries(parseStyleAttr(attrs.style ?? "")).map(([k, v]) => ({ prop: k.startsWith("--") ? k : k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`), value: v, important: false })), ...decls(String((n.style as StyleTokens | undefined)?.css ?? ""))];
    for (const d of own) put(d);
    const mine = new Map(INHERITED_VARS ? vars : []);
    for (const [k, x] of map) if (k.startsWith("--")) mine.set(k, x.v);
    const resolved = new Map<string, string>();
    for (const [k, x] of map) if (!k.startsWith("--")) { const v = resolveVars(x.v, mine).trim(); if (v && !/^(inherit|initial|unset|revert|revert-layer)$/.test(v)) resolved.set(k, v); }
    if (resolved.size) out.set(n.id, resolved);
    const kids = n.children ?? [];
    const kidEls: El[] = kids.map((k, i) => elOf(k, el, i));
    kidEls.forEach((k) => { k.siblings = kidEls; });
    kids.forEach((k, i) => visit(k, el, i, kidEls, mine, false));
  };
  const elOf = (n: Node, parent: El | null, index: number): El => {
    const attrs = (n.props.attrs ?? {}) as Record<string, string>;
    const tag = isHtml(n) ? String(n.props.tag ?? "div").toLowerCase() : "";
    return { node: n, tag, classes: new Set(String(attrs.class ?? attrs.className ?? "").split(/\s+/).filter(Boolean)), id: String(attrs.id ?? ""), attrs: Object.fromEntries(Object.entries(attrs).map(([k, v]) => [k.toLowerCase(), String(v)])), parent, index, siblings: [], root: parent === null };
  };
  const r = elOf(root, null, 0); r.siblings = [r];
  visit(root, null, 0, [r], new Map(), true);
  return out;
}

const RESET: Partial<Record<keyof StyleTokens, unknown>> = { direction: "column", wrap: false, columns: 1, hidden: false, padding: 0, paddingX: 0, paddingY: 0, paddingTop: 0, paddingBottom: 0, margin: 0, marginTop: 0, marginBottom: 0, marginX: 0, gap: 0, rowGap: 0, columnGap: 0, width: "auto", maxWidth: "none", height: "auto", textAlign: "left", align: "stretch", justify: "start", fontWeight: 400, textTransform: "none", opacity: 1, borderWidth: 0, radius: 0, colSpan: 1, flexGrow: 0, shadows: [] };
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** What a narrower screen changes (keys gone come back to their default). */
function diffTokens(wide: StyleTokens, narrow: StyleTokens): StyleTokens {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(narrow)) if (!same((wide as Record<string, unknown>)[k], v)) out[k] = v;
  for (const k of Object.keys(wide)) if (!(k in narrow) && k in RESET) out[k] = RESET[k as keyof StyleTokens];
  return out as StyleTokens;
}

/** A copy of the project whose HTML layers carry their computed CSS as native style tokens (per breakpoint). */
export function withNativeCss(p: Project): Project {
  const sheet = String(p.site?.css ?? "");
  const hasHtml = (n: Node): boolean => isHtml(n) || (n.children ?? []).some(hasHtml);
  if (!p.pages.some((pg) => hasHtml(pg.root)) && !(p.components ?? []).some((c) => hasHtml(c.root))) return p;
  const rules = compileRules(parseSheet(sheet));
  const apply = (root: Node): Node => {
    const at = { desktop: computeAt(root, rules, NATIVE_WIDTHS.desktop), tablet: computeAt(root, rules, NATIVE_WIDTHS.tablet), phone: computeAt(root, rules, NATIVE_WIDTHS.phone) };
    const walk = (n: Node, isRoot: boolean): Node => {
      const kids = n.children?.map((c) => walk(c, false));
      if (!isHtml(n) && !isRoot) return kids ? { ...n, children: kids } : n;
      const d = declsToTokens(at.desktop.get(n.id) ?? new Map()), t = declsToTokens(at.tablet.get(n.id) ?? new Map()), ph = declsToTokens(at.phone.get(n.id) ?? new Map());
      // The page root only takes what html / body / :root set (fonts, colours, background).
      const pick = (x: StyleTokens): StyleTokens => (isRoot && !isHtml(n) ? Object.fromEntries(Object.entries(x).filter(([k]) => ["color", "background", "fontFamily", "fontSize", "lineHeight", "letterSpacing", "fontWeight", "textAlign"].includes(k))) as StyleTokens : x);
      const base = pick(d), tab = diffTokens(base, pick(t)), phone = diffTokens({ ...base, ...tab }, pick(ph));
      const { css: _css, ...own } = (n.style ?? {}) as StyleTokens; // its CSS is in the cascade above
      const style: StyleTokens = { ...base, ...own };
      const resp = { ...(n.responsive ?? {}) };
      if (Object.keys(tab).length) resp.tablet = { ...tab, ...(resp.tablet ?? {}) };
      if (Object.keys(phone).length) resp.phone = { ...phone, ...(resp.phone ?? {}) };
      return { ...n, style, ...(Object.keys(resp).length ? { responsive: resp } : {}), ...(kids ? { children: kids } : {}) };
    };
    return walk(root, true);
  };
  return {
    ...p,
    pages: p.pages.map((pg) => ({ ...pg, root: apply(pg.root) })),
    ...(p.components ? { components: p.components.map((c) => ({ ...c, root: apply(c.root) })) } : {}),
  };
}

/**
 * v2.6b raw HTML blocks on phones: plain HTML (see staticHtml) becomes HTML layers before the native compile, so it
 * draws as real native views (styled by withNativeCss like any other HTML layer) instead of a web view. The block
 * itself stays the wrapper (its size, spacing + visibility rules carry over). Scripts, frames, media, forms: web view.
 */
export function withNativeHtml(p: Project): Project {
  let changed = false;
  const walk = (n: Node): Node => {
    if (n.type === "element.html") {
      const tree = staticHtml(String(n.props.code ?? ""));
      if (!tree) return n;
      let k = 0;
      const { nodes } = htmlTreeToNodes(tree, (type, props, children) => ({ id: `${n.id}-h${++k}`, type, props, ...(children ? { children } : {}) }) as Node);
      if (!nodes.length) return n;
      changed = true;
      const { code: _c, height: _h, ...rest } = n.props;
      return { ...n, type: "html.element", props: { ...rest, tag: "div", attrs: { "data-wren": "html" }, text: "" }, children: nodes };
    }
    return n.children ? { ...n, children: n.children.map(walk) } : n;
  };
  const out = { ...p, pages: p.pages.map((pg) => ({ ...pg, root: walk(pg.root) })), ...(p.components ? { components: p.components.map((c) => ({ ...c, root: walk(c.root) })) } : {}) };
  return changed ? out : p;
}
