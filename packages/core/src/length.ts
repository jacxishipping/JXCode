import type { FluidScale, Project, StyleTokens, Theme } from "./types.ts";
import type { Issue } from "./validate.ts";
import { parseToken } from "./theme.ts";
import { fluidAt, parseFluid } from "./v08b.ts";

/**
 * v0.9b-6: one length model for every size, spacing and position field. A length is px (a number), a number with
 * any CSS unit, a keyword, a token (space.4), fluid(phone, desktop[, from, to]) or CSS math (calc/min/max/clamp).
 */

export const LENGTH_UNITS = ["px", "%", "vw", "vh", "svh", "dvh", "lvh", "vmin", "vmax", "em", "rem", "ch", "cqw", "cqh"] as const;
export type LengthUnit = (typeof LENGTH_UNITS)[number];
export const UNIT_HELP: Record<LengthUnit, string> = {
  px: "pixels", "%": "of the parent", vw: "of the screen width", vh: "of the screen height",
  svh: "of the screen height with mobile toolbars showing (safe for heroes)", dvh: "of the screen height right now (follows mobile toolbars)", lvh: "of the screen height with mobile toolbars hidden",
  vmin: "of the shorter screen side", vmax: "of the longer screen side", em: "of this layer's text size", rem: "of the page's text size", ch: "character widths",
  cqw: "of the nearest container's width", cqh: "of the nearest container's height",
};
export const LENGTH_KEYWORDS = ["auto", "fill", "fit", "screen", "none", "min-content", "max-content"] as const;
/** Style keys that hold a length (validated + edited with the size input). */
export const LENGTH_KEYS: (keyof StyleTokens)[] = ["gap", "padding", "paddingX", "paddingY", "margin", "marginTop", "marginBottom", "marginX", "paddingTop", "paddingBottom", "rowGap", "columnGap", "width", "minWidth", "maxWidth", "height", "minHeight", "maxHeight", "top", "right", "bottom", "left", "rowHeight", "radius", "fontSize"];

export type Length =
  | { kind: "px"; n: number }
  | { kind: "unit"; n: number; unit: LengthUnit }
  | { kind: "keyword"; word: (typeof LENGTH_KEYWORDS)[number] }
  | { kind: "token"; token: string }
  | { kind: "fluid"; min: number; max: number; from?: number; to?: number }
  | { kind: "math"; expr: string };

const NUM = "-?(?:\\d+(?:\\.\\d+)?|\\.\\d+)";
const UNIT_RE = new RegExp(`^(${NUM})(${[...LENGTH_UNITS].sort((a, b) => b.length - a.length).join("|")})$`);
const MATH_FN = /^(calc|min|max|clamp)\(/i;
const WORDS_OK = new Set<string>(["calc", "min", "max", "clamp", ...LENGTH_UNITS.filter((u) => u !== "%")]);

/** calc()/min()/max()/clamp() with lengths, numbers, + - * / and var(--x) only; anything else (; { } quotes url( …) is refused. */
export function safeCssMath(v: string): string | null {
  const s = v.trim().replace(/\s+/g, " ");
  if (!MATH_FN.test(s) || s.length > 240) return null;
  if (!/^[A-Za-z0-9 .%+\-*/(),]+$/.test(s)) return null;
  let depth = 0;
  for (const ch of s) { if (ch === "(") depth++; else if (ch === ")" && --depth < 0) return null; }
  if (depth !== 0 || !s.endsWith(")")) return null;
  // Strip var(--name) references, then every word left must be a math function or a unit.
  const rest = s.replace(/var\(\s*--[A-Za-z0-9_-]+\s*\)/g, "0");
  for (const w of rest.match(/[A-Za-z]+/g) ?? []) if (!WORDS_OK.has(w.toLowerCase())) return null;
  if (/--/.test(rest)) return null;
  return s;
}

/** "100vh - 64px" → "calc(100vh - 64px)" (what people type into the CSS box). */
export const asCssMath = (v: string) => { const s = v.trim(); return safeCssMath(MATH_FN.test(s) ? s : `calc(${s})`); };

export function parseLength(v: unknown): Length | null {
  if (typeof v === "number") return Number.isFinite(v) ? { kind: "px", n: v } : null;
  if (typeof v !== "string") return null;
  const s = v.trim();
  if (parseToken(s)) return { kind: "token", token: s };
  const f = parseFluid(s);
  if (f) return { kind: "fluid", ...f };
  const m = UNIT_RE.exec(s);
  if (m) return m[2] === "px" ? { kind: "px", n: Number(m[1]) } : { kind: "unit", n: Number(m[1]), unit: m[2] as LengthUnit };
  if ((LENGTH_KEYWORDS as readonly string[]).includes(s)) return { kind: "keyword", word: s as (typeof LENGTH_KEYWORDS)[number] };
  const e = safeCssMath(s);
  if (e) return { kind: "math", expr: e };
  return null;
}

export const formatLength = (l: Length): string | number => {
  switch (l.kind) {
    case "px": return l.n;
    case "unit": return `${l.n}${l.unit}`;
    case "keyword": return l.word;
    case "token": return l.token;
    case "fluid": return l.from !== undefined && l.to !== undefined ? `fluid(${l.min},${l.max},${l.from},${l.to})` : `fluid(${l.min},${l.max})`;
    case "math": return l.expr;
  }
};

/** Raw strings that reach CSS untouched: refuse anything that could end the declaration or the rule. */
export const unsafeCss = (v: string) => /[;{}<>"'\\]|\/\*|url\s*\(|expression\s*\(|@import/i.test(v);

// ---------------- Fluid scale ----------------

export interface FluidRange { from: number; to: number }
export const FLUID_DEFAULT: FluidRange = { from: 390, to: 1280 };
export const fluidRange = (t?: Pick<Theme, "fluid"> | null): FluidRange => ({ from: t?.fluid?.from ?? FLUID_DEFAULT.from, to: t?.fluid?.to ?? FLUID_DEFAULT.to });
/** Phone size of a spacing token: the first 8px stay, the rest scales by the ratio. */
export const fluidSpaceMin = (v: number, ratio: number) => (v <= 8 ? v : Math.round(8 + (v - 8) * ratio));
/** Phone size of a type token: body sizes (≤16px) stay, bigger ones shrink toward 16px by the ratio. */
export const fluidTypeMin = (v: number, ratio: number) => (v <= 16 ? v : Math.round(16 + (v - 16) * ratio));

/** Size a length has at a screen width (px values only; others → null). Used by previews + hints. */
export function lengthAt(v: unknown, width: number, theme?: Pick<Theme, "spacing" | "fluid"> | null): number | null {
  const l = parseLength(v);
  if (!l) return null;
  const r = fluidRange(theme);
  if (l.kind === "px") return l.n;
  if (l.kind === "fluid") return Math.round(fluidAt(l.min, l.max, width, l.from ?? r.from, l.to ?? r.to) * 10) / 10;
  if (l.kind === "token" && theme?.spacing && l.token.startsWith("space.")) {
    const px = theme.spacing[Number(l.token.slice(6))];
    if (px === undefined) return null;
    const ratio = theme.fluid?.space;
    return ratio ? Math.round(fluidAt(fluidSpaceMin(px, ratio), px, width, r.from, r.to) * 10) / 10 : px;
  }
  return null;
}

export function setFluidScale(p: Project, patch: Partial<FluidScale>): Project {
  const next: FluidScale = { ...(p.theme.fluid ?? {}), ...patch };
  for (const k of Object.keys(next) as (keyof FluidScale)[]) if (next[k] === undefined) delete next[k];
  return { ...p, version: p.version + 1, theme: { ...p.theme, ...(Object.keys(next).length ? { fluid: next } : { fluid: undefined }) } };
}

// ---------------- Checks ----------------

export function lengthIssue(v: unknown): string | null {
  if (v === undefined || v === null || v === "") return null;
  if (typeof v === "number") return Number.isFinite(v) ? null : "isn't a number";
  if (typeof v !== "string") return "isn't a size";
  const l = parseLength(v);
  if (l?.kind === "fluid") {
    if (l.from !== undefined && l.to !== undefined && l.to <= l.from) return `grows from ${l.from}px to ${l.to}px wide: the second width must be bigger`;
    return null;
  }
  if (l) return null;
  if (/^(calc|min|max|clamp)\(/i.test(v.trim())) return `"${v}" isn't CSS math Wren can ship (numbers, units, + - * / and var(--x) only)`;
  if (unsafeCss(v)) return `"${v}" can't be used as a size`;
  return null; // other CSS words (inherit, 50% auto…) pass through as written
}

export function fluidScaleIssues(t: Theme): Issue[] {
  const out: Issue[] = [];
  const f = t.fluid;
  if (!f) return out;
  const r = fluidRange(t);
  if (r.from < 200 || r.to > 3840) out.push({ level: "error", path: "theme.fluid", message: "Fluid sizes grow between 200px and 3840px wide screens" });
  if (r.to <= r.from) out.push({ level: "error", path: "theme.fluid", message: `Fluid range: the desktop width (${r.to}px) must be bigger than the phone width (${r.from}px)` });
  for (const k of ["space", "type"] as const) if (f[k] !== undefined && !(f[k]! >= 0.2 && f[k]! <= 1)) out.push({ level: "error", path: `theme.fluid.${k}`, message: `Fluid ${k === "space" ? "spacing" : "text"} keeps 20–100% on phones` });
  return out;
}
