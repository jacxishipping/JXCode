import { classDecls, parseCss, printCss, type CssRule } from "./css.ts";

/**
 * v2.0a: the same section written the ways people write React, so the model learns the layers, not Wren's
 * export style: as exported, semantic class names, inline style objects, Tailwind classes; any of them with
 * theme variables resolved to plain values.
 */
import { libStyle, LIB_STYLES, type LibStyle } from "./libstyle.ts";
export type CodeStyle = "wren" | "renamed" | "inline" | "tailwind" | LibStyle;
export interface CodeIn { jsx: string; css: string; appCss: string; themeCss: string }
export interface CodeOut { jsx: string; css: string; imports?: string[]; defs?: string }
type Rng = () => number;

const camel = (p: string) => (p.startsWith("--") ? p : p.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase()));
export function themeVars(themeCss: string): Map<string, string> {
  const m = new Map<string, string>();
  for (const [, k, v] of themeCss.matchAll(/(--[\w-]+):\s*([^;]+);/g)) m.set(k!, v!.trim());
  return m;
}
export const resolveVars = (s: string, vars: Map<string, string>) => s.replace(/var\((--[\w-]+)\)/g, (all, k: string) => vars.get(k) ?? all);

const WORDS = ["hero", "intro", "banner", "panel", "promo", "feature", "block", "card", "box", "row", "col", "wrap", "inner", "title", "lede", "cta", "media", "list", "item", "meta"];
/** n-<type>_<id> → a readable name ("hero-heading", "intro-stack-2"). */
function renamer(rng: Rng, prefix?: string) {
  const pre = prefix ?? WORDS[Math.floor(rng() * WORDS.length)]!;
  const seen = new Map<string, number>(), map = new Map<string, string>();
  const bem = rng() < 0.5;
  return (cls: string) => {
    if (!/^n-/.test(cls)) return cls;
    const hit = map.get(cls);
    if (hit) return hit;
    const kind = cls.slice(2).split("_")[0]!.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
    const n = (seen.get(kind) ?? 0) + 1; seen.set(kind, n);
    const name = bem ? `${pre}__${kind}${n > 1 ? `--${n}` : ""}` : `${pre}-${kind}${n > 1 ? `-${n}` : ""}`;
    map.set(cls, name);
    return name;
  };
}
const CLASS_ATTR = /className="([^"]*)"/g;

function renameAll(jsx: string, rules: CssRule[], rn: (c: string) => string): { jsx: string; rules: CssRule[] } {
  const j = jsx.replace(CLASS_ATTR, (_, list: string) => `className="${list.split(/\s+/).filter(Boolean).map(rn).join(" ")}"`);
  const r = rules.map((x) => ({ ...x, selector: x.selector.replace(/\.(n-[\w-]+)/g, (_, c: string) => `.${rn(c)}`) }));
  return { jsx: j, rules: r };
}
/** Base (no media / no pseudo) declarations of each n- class, and the rules that can't be inlined. */
function split(rules: CssRule[]) {
  const base = new Map<string, [string, string][]>(), rest: CssRule[] = [];
  for (const r of rules) {
    const m = /^\.(n-[\w-]+)$/.exec(r.selector);
    if (m && !r.media && !r.raw) base.set(m[1]!, [...(base.get(m[1]!) ?? []), ...r.decls]);
    else rest.push(r);
  }
  return { base, rest };
}
const stillNeeded = (rest: CssRule[]) => new Set(rest.flatMap((r) => [...r.selector.matchAll(/\.(n-[\w-]+)/g)].map((m) => m[1]!)));

function inline(code: CodeIn, rng: Rng): CodeOut {
  const app = classDecls(parseCss(code.appCss));
  const { base, rest } = split(parseCss(code.css));
  const keep = stillNeeded(rest);
  const rn = renamer(rng);
  const jsx = code.jsx.replace(CLASS_ATTR, (_, list: string) => {
    const decl = new Map<string, string>(), cls: string[] = [];
    const all = list.split(/\s+/).filter(Boolean);
    for (const c of all) if (app.has(c) && !/^n-/.test(c)) for (const [k, v] of app.get(c)!) decl.set(k, v);
    for (const c of all) {
      if (base.has(c)) for (const [k, v] of base.get(c)!) { decl.delete(k); decl.set(k, v); }
      if (keep.has(c)) cls.push(rn(c));
      else if (!base.has(c) && !app.has(c) && !/^n-/.test(c)) cls.push(c);
    }
    const obj = Object.fromEntries([...decl].map(([k, v]) => [camel(k), v]));
    const style = Object.keys(obj).length ? ` style={${JSON.stringify(obj)}}` : "";
    return (cls.length ? `className="${cls.join(" ")}"` : "") + style;
  }).replace(/ {2,}style=/g, " style=").replace(/< *(\w+) +style/g, "<$1 style");
  const renamed = renameAll("", rest, rn);
  return { jsx, css: printCss(renamed.rules, true) };
}

// ---------------------------------------------------------------- Tailwind
const tw = (v: string) => v.replace(/\s*,\s*/g, ",").replace(/\s+/g, "_");
const SIDES: Record<string, string> = { "padding-left": "pl", "padding-right": "pr", "padding-top": "pt", "padding-bottom": "pb", padding: "p", "margin-left": "ml", "margin-right": "mr", "margin-top": "mt", "margin-bottom": "mb", margin: "m" };
const KW: Record<string, Record<string, string>> = {
  display: { flex: "flex", grid: "grid", block: "block", none: "hidden", "inline-flex": "inline-flex", inline: "inline" },
  "flex-direction": { column: "flex-col", row: "flex-row" },
  "flex-wrap": { wrap: "flex-wrap", nowrap: "flex-nowrap" },
  "align-items": { center: "items-center", "flex-start": "items-start", "flex-end": "items-end", stretch: "items-stretch", baseline: "items-baseline" },
  "justify-content": { center: "justify-center", "space-between": "justify-between", "flex-start": "justify-start", "flex-end": "justify-end", "space-around": "justify-around" },
  "text-align": { center: "text-center", left: "text-left", right: "text-right" },
  "font-style": { italic: "italic" },
  "text-transform": { uppercase: "uppercase" },
  position: { relative: "relative", absolute: "absolute", sticky: "sticky" },
  overflow: { hidden: "overflow-hidden" },
};
const PREFIX: Record<string, string> = { gap: "gap", width: "w", height: "h", "max-width": "max-w", "min-height": "min-h", "font-size": "text", "font-weight": "font", "line-height": "leading", "letter-spacing": "tracking", "border-radius": "rounded", background: "bg", "background-color": "bg", color: "text", opacity: "opacity", "border-color": "border", "border-width": "border", "z-index": "z" };
function utility(k: string, v: string): string {
  const kw = KW[k]?.[v];
  if (kw) return kw;
  if (k === "width" && v === "100%") return "w-full";
  if (k === "font-weight" && /^\d+$/.test(v)) return `font-[${v}]`;
  const side = SIDES[k];
  if (side) return `${side}-[${tw(v)}]`;
  const pre = PREFIX[k];
  if (pre && !/[()]/.test(v) || (pre && /^var\(/.test(v))) return `${pre}-[${tw(v)}]`;
  return `[${k}:${tw(v)}]`;
}
function mediaPrefix(media: string): string | null {
  const m = /max-width:\s*(\d+)px/.exec(media);
  return m ? `max-[${m[1]}px]:` : null;
}
export function tailwind(code: CodeIn): CodeOut {
  const app = classDecls(parseCss(code.appCss));
  const rules = parseCss(code.css);
  const base = new Map<string, [string, string][]>(), variants = new Map<string, string[]>(), leftover: CssRule[] = [];
  for (const r of rules) {
    const m = /^\.(n-[\w-]+)(:hover|:active|:focus)?$/.exec(r.selector);
    const mp = r.media ? mediaPrefix(r.media) : "";
    if (!m || r.raw || mp === null) { leftover.push(r); continue; }
    if (!mp && !m[2]) { base.set(m[1]!, [...(base.get(m[1]!) ?? []), ...r.decls]); continue; }
    const pre = (mp ?? "") + (m[2] ? `${m[2].slice(1)}:` : "");
    variants.set(m[1]!, [...(variants.get(m[1]!) ?? []), ...r.decls.map(([k, v]) => pre + utility(k, v))]);
  }
  const keep = stillNeeded(leftover);
  const jsx = code.jsx.replace(CLASS_ATTR, (_, list: string) => {
    const decl = new Map<string, string>(), extra: string[] = [], plain: string[] = [];
    const all = list.split(/\s+/).filter(Boolean);
    // Framework classes first, the layer's own CSS after (it wins, like in the stylesheet).
    for (const c of all) if (app.has(c) && !/^n-/.test(c)) for (const [k, v] of app.get(c)!) decl.set(k, v);
    for (const c of all) {
      if (base.has(c)) for (const [k, v] of base.get(c)!) { decl.delete(k); decl.set(k, v); }
      if (variants.has(c)) extra.push(...variants.get(c)!);
      if (keep.has(c)) plain.push(c);
      else if (!base.has(c) && !variants.has(c) && !app.has(c)) plain.push(c);
    }
    const out = [...[...decl].map(([k, v]) => utility(k, v)), ...extra, ...plain];
    return `className="${[...new Set(out)].join(" ").replace(/"/g, "'")}"`;
  });
  return { jsx, css: printCss(leftover, true) };
}

export function restyle(code: CodeIn, style: CodeStyle, rng: Rng, opts: { resolve?: boolean } = {}): CodeOut {
  const vars = themeVars(code.themeCss);
  const c = opts.resolve ? { ...code, css: resolveVars(code.css, vars), appCss: resolveVars(code.appCss, vars), jsx: resolveVars(code.jsx, vars) } : code;
  if (style === "wren") return { jsx: c.jsx, css: printCss(parseCss(c.css), true) };
  if (style === "renamed") { const r = renameAll(c.jsx, parseCss(c.css), renamer(rng)); return { jsx: r.jsx, css: printCss(r.rules, true) }; }
  if (style === "inline") return inline(c, rng);
  if ((LIB_STYLES as string[]).includes(style)) return libStyle(c, style as LibStyle, rng, tailwind);
  return tailwind(c);
}
