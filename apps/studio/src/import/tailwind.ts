import { parseExpressionAt } from "acorn";

/**
 * v1.2c Tailwind adapter: the CSS for the utility classes an imported app uses (Tailwind v3 defaults + the config's
 * extra colours / fonts / screens), so pages look the same in Wren without Tailwind's build step. Classes stay on
 * every layer as written; this writes the stylesheet they need: preflight at `@tailwind base`, utilities at
 * `@tailwind utilities` (or `@import "tailwindcss"`), `@apply` expanded in place.
 */
const SHADES = ["50", "100", "200", "300", "400", "500", "600", "700", "800", "900", "950"];
const RAW: Record<string, string> = {
  slate: "f8fafc f1f5f9 e2e8f0 cbd5e1 94a3b8 64748b 475569 334155 1e293b 0f172a 020617",
  gray: "f9fafb f3f4f6 e5e7eb d1d5db 9ca3af 6b7280 4b5563 374151 1f2937 111827 030712",
  zinc: "fafafa f4f4f5 e4e4e7 d4d4d8 a1a1aa 71717a 52525b 3f3f46 27272a 18181b 09090b",
  neutral: "fafafa f5f5f5 e5e5e5 d4d4d4 a3a3a3 737373 525252 404040 262626 171717 0a0a0a",
  stone: "fafaf9 f5f5f4 e7e5e4 d6d3d1 a8a29e 78716c 57534e 44403c 292524 1c1917 0c0a09",
  red: "fef2f2 fee2e2 fecaca fca5a5 f87171 ef4444 dc2626 b91c1c 991b1b 7f1d1d 450a0a",
  orange: "fff7ed ffedd5 fed7aa fdba74 fb923c f97316 ea580c c2410c 9a3412 7c2d12 431407",
  amber: "fffbeb fef3c7 fde68a fcd34d fbbf24 f59e0b d97706 b45309 92400e 78350f 451a03",
  yellow: "fefce8 fef9c3 fef08a fde047 facc15 eab308 ca8a04 a16207 854d0e 713f12 422006",
  lime: "f7fee7 ecfccb d9f99d bef264 a3e635 84cc16 65a30d 4d7c0f 3f6212 365314 1a2e05",
  green: "f0fdf4 dcfce7 bbf7d0 86efac 4ade80 22c55e 16a34a 15803d 166534 14532d 052e16",
  emerald: "ecfdf5 d1fae5 a7f3d0 6ee7b7 34d399 10b981 059669 047857 065f46 064e3b 022c22",
  teal: "f0fdfa ccfbf1 99f6e4 5eead4 2dd4bf 14b8a6 0d9488 0f766e 115e59 134e4a 042f2e",
  cyan: "ecfeff cffafe a5f3fc 67e8f9 22d3ee 06b6d4 0891b2 0e7490 155e75 164e63 083344",
  sky: "f0f9ff e0f2fe bae6fd 7dd3fc 38bdf8 0ea5e9 0284c7 0369a1 075985 0c4a6e 082f49",
  blue: "eff6ff dbeafe bfdbfe 93c5fd 60a5fa 3b82f6 2563eb 1d4ed8 1e40af 1e3a8a 172554",
  indigo: "eef2ff e0e7ff c7d2fe a5b4fc 818cf8 6366f1 4f46e5 4338ca 3730a3 312e81 1e1b4b",
  violet: "f5f3ff ede9fe ddd6fe c4b5fd a78bfa 8b5cf6 7c3aed 6d28d9 5b21b6 4c1d95 2e1065",
  purple: "faf5ff f3e8ff e9d5ff d8b4fe c084fc a855f7 9333ea 7e22ce 6b21a8 581c87 3b0764",
  fuchsia: "fdf4ff fae8ff f5d0fe f0abfc e879f9 d946ef c026d3 a21caf 86198f 701a75 4a044e",
  pink: "fdf2f8 fce7f3 fbcfe8 f9a8d4 f472b6 ec4899 db2777 be185d 9d174d 831843 500724",
  rose: "fff1f2 ffe4e6 fecdd3 fda4af fb7185 f43f5e e11d48 be123c 9f1239 881337 4c0519",
};
const PALETTE: Record<string, string> = { white: "#ffffff", black: "#000000", transparent: "transparent", current: "currentColor", inherit: "inherit" };
for (const [name, list] of Object.entries(RAW)) list.split(" ").forEach((hex, i) => { PALETTE[`${name}-${SHADES[i]}`] = `#${hex}`; });

export interface TailwindTheme { colors?: Record<string, string>; fonts?: Record<string, string>; screens?: Record<string, string>; spacing?: Record<string, string>; radius?: Record<string, string> }
const SCREENS: Record<string, string> = { sm: "640px", md: "768px", lg: "1024px", xl: "1280px", "2xl": "1536px" };
const FONTS: Record<string, string> = {
  sans: `ui-sans-serif, system-ui, sans-serif, "Apple Color Emoji", "Segoe UI Emoji", "Segoe UI Symbol", "Noto Color Emoji"`,
  serif: `ui-serif, Georgia, Cambria, "Times New Roman", Times, serif`,
  mono: `ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace`,
};
const TEXT: Record<string, [string, string]> = { xs: ["0.75rem", "1rem"], sm: ["0.875rem", "1.25rem"], base: ["1rem", "1.5rem"], lg: ["1.125rem", "1.75rem"], xl: ["1.25rem", "1.75rem"], "2xl": ["1.5rem", "2rem"], "3xl": ["1.875rem", "2.25rem"], "4xl": ["2.25rem", "2.5rem"], "5xl": ["3rem", "1"], "6xl": ["3.75rem", "1"], "7xl": ["4.5rem", "1"], "8xl": ["6rem", "1"], "9xl": ["8rem", "1"] };
const WEIGHT: Record<string, string> = { thin: "100", extralight: "200", light: "300", normal: "400", medium: "500", semibold: "600", bold: "700", extrabold: "800", black: "900" };
const LEADING: Record<string, string> = { none: "1", tight: "1.25", snug: "1.375", normal: "1.5", relaxed: "1.625", loose: "2" };
const TRACKING: Record<string, string> = { tighter: "-0.05em", tight: "-0.025em", normal: "0em", wide: "0.025em", wider: "0.05em", widest: "0.1em" };
const RADIUS: Record<string, string> = { none: "0px", sm: "0.125rem", "": "0.25rem", md: "0.375rem", lg: "0.5rem", xl: "0.75rem", "2xl": "1rem", "3xl": "1.5rem", full: "9999px" };
const SHADOW: Record<string, string> = {
  sm: "0 1px 2px 0 rgb(0 0 0 / 0.05)", "": "0 1px 3px 0 rgb(0 0 0 / 0.1), 0 1px 2px -1px rgb(0 0 0 / 0.1)", md: "0 4px 6px -1px rgb(0 0 0 / 0.1), 0 2px 4px -2px rgb(0 0 0 / 0.1)",
  lg: "0 10px 15px -3px rgb(0 0 0 / 0.1), 0 4px 6px -4px rgb(0 0 0 / 0.1)", xl: "0 20px 25px -5px rgb(0 0 0 / 0.1), 0 8px 10px -6px rgb(0 0 0 / 0.1)", "2xl": "0 25px 50px -12px rgb(0 0 0 / 0.25)",
  inner: "inset 0 2px 4px 0 rgb(0 0 0 / 0.05)", none: "0 0 #0000",
};
const MAXW: Record<string, string> = { none: "none", xs: "20rem", sm: "24rem", md: "28rem", lg: "32rem", xl: "36rem", "2xl": "42rem", "3xl": "48rem", "4xl": "56rem", "5xl": "64rem", "6xl": "72rem", "7xl": "80rem", full: "100%", min: "min-content", max: "max-content", fit: "fit-content", prose: "65ch", "screen-sm": "640px", "screen-md": "768px", "screen-lg": "1024px", "screen-xl": "1280px", "screen-2xl": "1536px" };
const BLUR: Record<string, string> = { none: "0", sm: "4px", "": "8px", md: "12px", lg: "16px", xl: "24px", "2xl": "40px", "3xl": "64px" };
const EASE: Record<string, string> = { linear: "linear", in: "cubic-bezier(0.4, 0, 1, 1)", out: "cubic-bezier(0, 0, 0.2, 1)", "in-out": "cubic-bezier(0.4, 0, 0.2, 1)" };
const TRANSITION: Record<string, string> = {
  "": "color, background-color, border-color, text-decoration-color, fill, stroke, opacity, box-shadow, transform, filter, backdrop-filter", all: "all",
  colors: "color, background-color, border-color, text-decoration-color, fill, stroke", opacity: "opacity", shadow: "box-shadow", transform: "transform",
};
const KEYFRAMES: Record<string, string> = {
  spin: "@keyframes spin { to { transform: rotate(360deg); } }", ping: "@keyframes ping { 75%, 100% { transform: scale(2); opacity: 0; } }",
  pulse: "@keyframes pulse { 50% { opacity: .5; } }", bounce: "@keyframes bounce { 0%, 100% { transform: translateY(-25%); animation-timing-function: cubic-bezier(0.8,0,1,1); } 50% { transform: none; animation-timing-function: cubic-bezier(0,0,0.2,1); } }",
};
const ANIMATE: Record<string, string> = { spin: "spin 1s linear infinite", ping: "ping 1s cubic-bezier(0, 0, 0.2, 1) infinite", pulse: "pulse 2s cubic-bezier(0.4, 0, 0.6, 1) infinite", bounce: "bounce 1s infinite", none: "none" };

type Decl = [string, string][];
interface Theme { colors: Record<string, string>; fonts: Record<string, string>; screens: Record<string, string>; spacing: Record<string, string>; radius: Record<string, string> }

const arb = (v: string) => v.slice(1, -1).replace(/_/g, " ");
const isArb = (v: string) => v.startsWith("[") && v.endsWith("]");
function space(v: string, t: Theme, neg = false): string | null {
  let out: string | null = null;
  if (t.spacing[v] !== undefined) out = t.spacing[v]!;
  else if (v === "px") out = "1px";
  else if (v === "0") out = "0px";
  else if (/^\d+(\.\d+)?$/.test(v)) out = `${Number(v) * 0.25}rem`;
  else if (isArb(v)) out = arb(v);
  if (out === null) return null;
  return neg ? (out === "0px" ? "0px" : `calc(${out} * -1)`) : out;
}
function size(v: string, t: Theme, axis: "w" | "h"): string | null {
  if (v === "auto") return "auto";
  if (v === "full") return "100%";
  if (v === "screen") return axis === "w" ? "100vw" : "100vh";
  if (/^(svh|dvh|lvh|svw|dvw|lvw)$/.test(v)) return `100${v}`;
  if (v === "min" || v === "max" || v === "fit") return `${v}-content`;
  const f = /^(\d+)\/(\d+)$/.exec(v);
  if (f) return `${(Number(f[1]) / Number(f[2]) * 100).toFixed(6).replace(/\.?0+$/, "")}%`;
  return space(v, t);
}
function hexRgb(hex: string): string | null {
  const h = hex.replace("#", "");
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  if (!/^[0-9a-f]{6}$/i.test(full)) return null;
  return `${parseInt(full.slice(0, 2), 16)} ${parseInt(full.slice(2, 4), 16)} ${parseInt(full.slice(4, 6), 16)}`;
}
function color(v: string, t: Theme): string | null {
  const [name, alpha] = v.split("/") as [string, string | undefined];
  let c = isArb(name) ? arb(name) : t.colors[name] ?? null;
  if (c === null) return null;
  if (alpha !== undefined) {
    const a = isArb(alpha) ? arb(alpha) : /^\d+(\.\d+)?$/.test(alpha) ? String(Number(alpha) / 100) : null;
    if (a === null) return null;
    const rgb = c.startsWith("#") ? hexRgb(c) : null;
    c = rgb ? `rgb(${rgb} / ${a})` : `color-mix(in srgb, ${c} ${Number(a) * 100}%, transparent)`;
  }
  return c;
}
const looksLength = (v: string) => /^-?[\d.]+(px|rem|em|%|vh|vw|ch|ex|svh|dvh|pt)?$|^(calc|clamp|min|max|var)\(/.test(v);

/** One utility (no variants) → its declarations (+ a child selector for space-x / divide-y), or null when it isn't Tailwind. */
function utility(u: string, t: Theme): { decl: Decl; child?: string; keyframes?: string } | null {
  const neg = u.startsWith("-");
  const b = neg ? u.slice(1) : u;
  const d = (...pairs: [string, string][]): { decl: Decl } => ({ decl: pairs });
  const STATIC: Record<string, Decl> = {
    block: [["display", "block"]], "inline-block": [["display", "inline-block"]], inline: [["display", "inline"]], flex: [["display", "flex"]], "inline-flex": [["display", "inline-flex"]],
    grid: [["display", "grid"]], "inline-grid": [["display", "inline-grid"]], hidden: [["display", "none"]], contents: [["display", "contents"]], table: [["display", "table"]], "flow-root": [["display", "flow-root"]], "list-item": [["display", "list-item"]],
    "flex-row": [["flex-direction", "row"]], "flex-row-reverse": [["flex-direction", "row-reverse"]], "flex-col": [["flex-direction", "column"]], "flex-col-reverse": [["flex-direction", "column-reverse"]],
    "flex-wrap": [["flex-wrap", "wrap"]], "flex-nowrap": [["flex-wrap", "nowrap"]], "flex-wrap-reverse": [["flex-wrap", "wrap-reverse"]],
    "flex-1": [["flex", "1 1 0%"]], "flex-auto": [["flex", "1 1 auto"]], "flex-initial": [["flex", "0 1 auto"]], "flex-none": [["flex", "none"]],
    grow: [["flex-grow", "1"]], "grow-0": [["flex-grow", "0"]], shrink: [["flex-shrink", "1"]], "shrink-0": [["flex-shrink", "0"]], "flex-grow": [["flex-grow", "1"]], "flex-shrink-0": [["flex-shrink", "0"]],
    static: [["position", "static"]], fixed: [["position", "fixed"]], absolute: [["position", "absolute"]], relative: [["position", "relative"]], sticky: [["position", "sticky"]],
    visible: [["visibility", "visible"]], invisible: [["visibility", "hidden"]], collapse: [["visibility", "collapse"]],
    uppercase: [["text-transform", "uppercase"]], lowercase: [["text-transform", "lowercase"]], capitalize: [["text-transform", "capitalize"]], "normal-case": [["text-transform", "none"]],
    italic: [["font-style", "italic"]], "not-italic": [["font-style", "normal"]], underline: [["text-decoration-line", "underline"]], overline: [["text-decoration-line", "overline"]], "line-through": [["text-decoration-line", "line-through"]], "no-underline": [["text-decoration-line", "none"]],
    truncate: [["overflow", "hidden"], ["text-overflow", "ellipsis"], ["white-space", "nowrap"]], "text-ellipsis": [["text-overflow", "ellipsis"]], "text-clip": [["text-overflow", "clip"]],
    "break-words": [["overflow-wrap", "break-word"]], "break-all": [["word-break", "break-all"]], "break-normal": [["overflow-wrap", "normal"], ["word-break", "normal"]],
    "text-wrap": [["text-wrap", "wrap"]], "text-nowrap": [["text-wrap", "nowrap"]], "text-balance": [["text-wrap", "balance"]], "text-pretty": [["text-wrap", "pretty"]],
    antialiased: [["-webkit-font-smoothing", "antialiased"], ["-moz-osx-font-smoothing", "grayscale"]], "subpixel-antialiased": [["-webkit-font-smoothing", "auto"], ["-moz-osx-font-smoothing", "auto"]],
    "list-none": [["list-style-type", "none"]], "list-disc": [["list-style-type", "disc"]], "list-decimal": [["list-style-type", "decimal"]], "list-inside": [["list-style-position", "inside"]], "list-outside": [["list-style-position", "outside"]],
    "bg-cover": [["background-size", "cover"]], "bg-contain": [["background-size", "contain"]], "bg-auto": [["background-size", "auto"]], "bg-center": [["background-position", "center"]], "bg-top": [["background-position", "top"]], "bg-bottom": [["background-position", "bottom"]],
    "bg-no-repeat": [["background-repeat", "no-repeat"]], "bg-repeat": [["background-repeat", "repeat"]], "bg-fixed": [["background-attachment", "fixed"]], "bg-none": [["background-image", "none"]], "bg-clip-text": [["-webkit-background-clip", "text"], ["background-clip", "text"]],
    "border-solid": [["border-style", "solid"]], "border-dashed": [["border-style", "dashed"]], "border-dotted": [["border-style", "dotted"]], "border-double": [["border-style", "double"]], "border-none": [["border-style", "none"]],
    "outline-none": [["outline", "2px solid transparent"], ["outline-offset", "2px"]], outline: [["outline-style", "solid"]],
    "object-cover": [["object-fit", "cover"]], "object-contain": [["object-fit", "contain"]], "object-fill": [["object-fit", "fill"]], "object-none": [["object-fit", "none"]], "object-scale-down": [["object-fit", "scale-down"]],
    "object-center": [["object-position", "center"]], "object-top": [["object-position", "top"]], "object-bottom": [["object-position", "bottom"]], "object-left": [["object-position", "left"]], "object-right": [["object-position", "right"]],
    "pointer-events-none": [["pointer-events", "none"]], "pointer-events-auto": [["pointer-events", "auto"]], "select-none": [["user-select", "none"]], "select-text": [["user-select", "text"]], "select-all": [["user-select", "all"]], "select-auto": [["user-select", "auto"]],
    resize: [["resize", "both"]], "resize-none": [["resize", "none"]], "resize-y": [["resize", "vertical"]], "resize-x": [["resize", "horizontal"]],
    "sr-only": [["position", "absolute"], ["width", "1px"], ["height", "1px"], ["padding", "0"], ["margin", "-1px"], ["overflow", "hidden"], ["clip", "rect(0, 0, 0, 0)"], ["white-space", "nowrap"], ["border-width", "0"]],
    "not-sr-only": [["position", "static"], ["width", "auto"], ["height", "auto"], ["padding", "0"], ["margin", "0"], ["overflow", "visible"], ["clip", "auto"], ["white-space", "normal"]],
    "aspect-square": [["aspect-ratio", "1 / 1"]], "aspect-video": [["aspect-ratio", "16 / 9"]], "aspect-auto": [["aspect-ratio", "auto"]],
    "grid-flow-row": [["grid-auto-flow", "row"]], "grid-flow-col": [["grid-auto-flow", "column"]], "grid-flow-dense": [["grid-auto-flow", "dense"]], "grid-flow-row-dense": [["grid-auto-flow", "row dense"]],
    "col-auto": [["grid-column", "auto"]], "col-span-full": [["grid-column", "1 / -1"]], "row-span-full": [["grid-row", "1 / -1"]], "grid-cols-none": [["grid-template-columns", "none"]], "grid-rows-none": [["grid-template-rows", "none"]],
    "order-first": [["order", "-9999"]], "order-last": [["order", "9999"]], "order-none": [["order", "0"]], "z-auto": [["z-index", "auto"]],
    "whitespace-normal": [["white-space", "normal"]], "whitespace-nowrap": [["white-space", "nowrap"]], "whitespace-pre": [["white-space", "pre"]], "whitespace-pre-line": [["white-space", "pre-line"]], "whitespace-pre-wrap": [["white-space", "pre-wrap"]],
    "transition-none": [["transition-property", "none"]], "shadow-none": [["box-shadow", "0 0 #0000"]], "ring-0": [["box-shadow", "0 0 #0000"]], "isolate": [["isolation", "isolate"]], "overflow-ellipsis": [["text-overflow", "ellipsis"]],
    "box-border": [["box-sizing", "border-box"]], "box-content": [["box-sizing", "content-box"]], "float-left": [["float", "left"]], "float-right": [["float", "right"]], "float-none": [["float", "none"]], "clear-both": [["clear", "both"]],
    "font-italic": [["font-style", "italic"]], "tabular-nums": [["font-variant-numeric", "tabular-nums"]], "mix-blend-multiply": [["mix-blend-mode", "multiply"]], "scroll-smooth": [["scroll-behavior", "smooth"]], "snap-x": [["scroll-snap-type", "x mandatory"]], "snap-start": [["scroll-snap-align", "start"]], "snap-center": [["scroll-snap-align", "center"]],
  };
  if (!neg && STATIC[b]) return { decl: STATIC[b]! };
  let m: RegExpExecArray | null;
  // Arbitrary property: [mask-type:luminance]
  if (!neg && (m = /^\[([a-z-]+):(.+)\]$/.exec(b))) return d([m[1]!, m[2]!.replace(/_/g, " ")]);
  if (b === "container") return { decl: [["width", "100%"]] };
  const [head, ...rest] = b.split("-");
  const val = rest.join("-");
  const sp = (props: string[], v: string) => { const x = space(v, t, neg); return x === null ? null : { decl: props.map((p) => [p, x] as [string, string]) }; };
  // Spacing: padding / margin / gap / inset.
  const PAD: Record<string, string[]> = { p: ["padding"], px: ["padding-left", "padding-right"], py: ["padding-top", "padding-bottom"], pt: ["padding-top"], pr: ["padding-right"], pb: ["padding-bottom"], pl: ["padding-left"], ps: ["padding-inline-start"], pe: ["padding-inline-end"] };
  const MAR: Record<string, string[]> = { m: ["margin"], mx: ["margin-left", "margin-right"], my: ["margin-top", "margin-bottom"], mt: ["margin-top"], mr: ["margin-right"], mb: ["margin-bottom"], ml: ["margin-left"], ms: ["margin-inline-start"], me: ["margin-inline-end"] };
  if (PAD[head!] && !neg && rest.length) return sp(PAD[head!]!, val);
  if (MAR[head!] && rest.length) return val === "auto" ? { decl: MAR[head!]!.map((p) => [p, "auto"] as [string, string]) } : sp(MAR[head!]!, val);
  if (head === "gap") { if (rest[0] === "x") return sp(["column-gap"], rest.slice(1).join("-")); if (rest[0] === "y") return sp(["row-gap"], rest.slice(1).join("-")); return sp(["gap"], val); }
  if (head === "space" && (rest[0] === "x" || rest[0] === "y")) { const x = space(rest.slice(1).join("-"), t, neg); return x === null ? null : { decl: [[rest[0] === "x" ? "margin-left" : "margin-top", x]], child: " > :not([hidden]) ~ :not([hidden])" }; }
  const INSET: Record<string, string[]> = { inset: ["inset"], "inset-x": ["left", "right"], "inset-y": ["top", "bottom"], top: ["top"], right: ["right"], bottom: ["bottom"], left: ["left"], start: ["inset-inline-start"], end: ["inset-inline-end"] };
  for (const k of ["inset-x", "inset-y", "inset", "top", "right", "bottom", "left", "start", "end"]) {
    if (b.startsWith(`${k}-`)) { const v = b.slice(k.length + 1); const x = v === "auto" ? "auto" : v === "full" ? (neg ? "-100%" : "100%") : /^\d+\/\d+$/.test(v) ? `${neg ? "-" : ""}${size(v, t, "w")}` : space(v, t, neg); return x === null ? null : { decl: INSET[k]!.map((p) => [p, x] as [string, string]) }; }
  }
  // Sizing.
  if (!neg && (head === "w" || head === "h" || head === "size") && rest.length) { const x = size(val, t, head === "h" ? "h" : "w"); return x === null ? null : { decl: head === "size" ? [["width", x], ["height", x]] : [[head === "w" ? "width" : "height", x]] }; }
  if (!neg && (m = /^(min|max)-(w|h)-(.+)$/.exec(b))) {
    const prop = `${m[1]}-${m[2] === "w" ? "width" : "height"}`;
    if (m[1] === "max" && m[2] === "w" && MAXW[m[3]!] !== undefined) return d([prop, MAXW[m[3]!]!]);
    const x = m[3] === "none" ? "none" : size(m[3]!, t, m[2] as "w" | "h");
    return x === null ? null : d([prop, x]);
  }
  if (!neg && head === "basis" && rest.length) { const x = size(val, t, "w"); return x === null ? null : d(["flex-basis", x]); }
  // Flex + grid alignment.
  const ALIGN: Record<string, string> = { start: "flex-start", end: "flex-end", center: "center", between: "space-between", around: "space-around", evenly: "space-evenly", stretch: "stretch", baseline: "baseline", normal: "normal" };
  if (!neg && head === "items" && ALIGN[val]) return d(["align-items", ALIGN[val]!]);
  if (!neg && head === "justify" && rest[0] === "items") return d(["justify-items", rest[1] ?? "normal"]);
  if (!neg && head === "justify" && rest[0] === "self") return d(["justify-self", rest[1] ?? "auto"]);
  if (!neg && head === "justify" && ALIGN[val]) return d(["justify-content", ALIGN[val]!]);
  if (!neg && head === "content" && ALIGN[val]) return d(["align-content", ALIGN[val]!]);
  if (!neg && head === "self" && (ALIGN[val] || val === "auto")) return d(["align-self", ALIGN[val] ?? "auto"]);
  if (!neg && head === "place" && rest.length >= 2) return d([`place-${rest[0]}`, rest.slice(1).join("-") === "between" ? "space-between" : rest.slice(1).join("-")]);
  if (!neg && (m = /^grid-(cols|rows)-(.+)$/.exec(b))) return d([m[1] === "cols" ? "grid-template-columns" : "grid-template-rows", /^\d+$/.test(m[2]!) ? `repeat(${m[2]}, minmax(0, 1fr))` : isArb(m[2]!) ? arb(m[2]!) : "none"]);
  if (!neg && (m = /^(col|row)-(span|start|end)-(.+)$/.exec(b))) { const prop = m[1] === "col" ? "grid-column" : "grid-row"; return m[2] === "span" ? d([prop, `span ${m[3]} / span ${m[3]}`]) : d([`${prop}-${m[2]}`, isArb(m[3]!) ? arb(m[3]!) : m[3]!]); }
  if (head === "order" && /^\d+$/.test(val)) return d(["order", `${neg ? "-" : ""}${val}`]);
  if (!neg && head === "z" && (/^\d+$/.test(val) || isArb(val))) return d(["z-index", isArb(val) ? arb(val) : val]);
  if (neg && head === "z" && /^\d+$/.test(val)) return d(["z-index", `-${val}`]);
  // Typography.
  if (!neg && head === "text" && rest.length) {
    if (TEXT[val]) return d(["font-size", TEXT[val]![0]], ["line-height", TEXT[val]![1]]);
    if (/^(left|center|right|justify|start|end)$/.test(val)) return d(["text-align", val]);
    if (isArb(val) && looksLength(arb(val))) return d(["font-size", arb(val)]);
    const c = color(val, t); if (c) return d(["color", c]);
    return null;
  }
  if (!neg && head === "font" && rest.length) { if (WEIGHT[val]) return d(["font-weight", WEIGHT[val]!]); if (t.fonts[val]) return d(["font-family", t.fonts[val]!]); if (isArb(val)) return d([/^\d+$/.test(arb(val)) ? "font-weight" : "font-family", arb(val)]); return null; }
  if (!neg && head === "leading" && rest.length) { const x = LEADING[val] ?? space(val, t); return x === null ? null : d(["line-height", x]); }
  if (head === "tracking" && rest.length) { const x = TRACKING[val] ?? (isArb(val) ? arb(val) : null); return x === null ? null : d(["letter-spacing", neg ? `calc(${x} * -1)` : x]); }
  if (!neg && head === "line" && rest[0] === "clamp") { const n = rest[1]; if (n === "none") return d(["overflow", "visible"], ["display", "block"], ["-webkit-box-orient", "horizontal"], ["-webkit-line-clamp", "none"]); return n && /^\d+$/.test(n) ? d(["overflow", "hidden"], ["display", "-webkit-box"], ["-webkit-box-orient", "vertical"], ["-webkit-line-clamp", n]) : null; }
  if (!neg && head === "underline" && rest[0] === "offset") return d(["text-underline-offset", isArb(rest[1] ?? "") ? arb(rest[1]!) : `${rest[1]}px`]);
  if (!neg && head === "decoration" && rest.length) { if (/^\d+$/.test(val)) return d(["text-decoration-thickness", `${val}px`]); const c = color(val, t); return c ? d(["text-decoration-color", c]) : null; }
  if (!neg && head === "columns" && /^\d+$/.test(val)) return d(["columns", val]);
  // Backgrounds + gradients.
  if (!neg && head === "bg" && rest.length) {
    if (rest[0] === "gradient" && rest[1] === "to") { const DIR: Record<string, string> = { t: "top", tr: "top right", r: "right", br: "bottom right", b: "bottom", bl: "bottom left", l: "left", tl: "top left" }; const dir = DIR[rest[2] ?? ""]; return dir ? d(["background-image", `linear-gradient(to ${dir}, var(--tw-gradient-stops))`]) : null; }
    if (isArb(val) && /^(url|linear-gradient|radial-gradient|conic-gradient)\(/.test(arb(val))) return d(["background-image", arb(val)]);
    const c = color(val, t); return c ? d(["background-color", c]) : null;
  }
  if (!neg && (head === "from" || head === "via" || head === "to") && rest.length) {
    const c = color(val, t); if (!c) return null;
    const clear = c.startsWith("#") && hexRgb(c) ? `rgb(${hexRgb(c)} / 0)` : "transparent";
    if (head === "from") return d(["--tw-gradient-from", c], ["--tw-gradient-to", clear], ["--tw-gradient-stops", "var(--tw-gradient-from), var(--tw-gradient-to)"]);
    if (head === "via") return d(["--tw-gradient-to", clear], ["--tw-gradient-stops", `var(--tw-gradient-from), ${c}, var(--tw-gradient-to)`]);
    return d(["--tw-gradient-to", c]);
  }
  // Borders, radius, rings, dividers.
  if (!neg && (head === "border" || /^border-[xytrbl]$/.test(`border-${rest[0]}`) && head === "border")) {
    const SIDES: Record<string, string[]> = { "": ["border-width"], x: ["border-left-width", "border-right-width"], y: ["border-top-width", "border-bottom-width"], t: ["border-top-width"], r: ["border-right-width"], b: ["border-bottom-width"], l: ["border-left-width"] };
    const side = rest[0] && SIDES[rest[0]] && rest[0] !== "" ? rest[0] : "";
    const tail = side ? rest.slice(1).join("-") : val;
    if (!tail) return { decl: SIDES[side]!.map((p) => [p, "1px"] as [string, string]) };
    if (/^\d+$/.test(tail)) return { decl: SIDES[side]!.map((p) => [p, `${tail}px`] as [string, string]) };
    if (isArb(tail) && looksLength(arb(tail))) return { decl: SIDES[side]!.map((p) => [p, arb(tail)] as [string, string]) };
    const c = color(tail, t); if (!c) return null;
    return { decl: side ? SIDES[side]!.map((p) => [p.replace("-width", "-color"), c] as [string, string]) : [["border-color", c]] };
  }
  if (!neg && head === "rounded") {
    const CORNERS: Record<string, string[]> = { "": ["border-radius"], t: ["border-top-left-radius", "border-top-right-radius"], r: ["border-top-right-radius", "border-bottom-right-radius"], b: ["border-bottom-right-radius", "border-bottom-left-radius"], l: ["border-top-left-radius", "border-bottom-left-radius"], tl: ["border-top-left-radius"], tr: ["border-top-right-radius"], br: ["border-bottom-right-radius"], bl: ["border-bottom-left-radius"] };
    const corner = rest[0] && CORNERS[rest[0]] ? rest[0] : "";
    const tail = corner ? rest.slice(1).join("-") : val;
    const x = t.radius[tail] ?? RADIUS[tail] ?? (isArb(tail) ? arb(tail) : null);
    return x === null ? null : { decl: CORNERS[corner]!.map((p) => [p, x] as [string, string]) };
  }
  if (!neg && head === "ring") {
    if (!rest.length || /^\d+$/.test(val)) return d(["box-shadow", `0 0 0 ${rest.length ? val : "3"}px var(--tw-ring-color, rgb(59 130 246 / 0.5))`]);
    if (rest[0] === "offset") return null;
    const c = color(val, t); return c ? d(["--tw-ring-color", c]) : null;
  }
  if (!neg && head === "divide" && (rest[0] === "x" || rest[0] === "y")) { const w = rest[1] && /^\d+$/.test(rest[1]) ? `${rest[1]}px` : "1px"; return { decl: rest[0] === "y" ? [["border-top-width", w], ["border-bottom-width", "0"]] : [["border-left-width", w], ["border-right-width", "0"]], child: " > :not([hidden]) ~ :not([hidden])" }; }
  if (!neg && head === "divide" && rest.length) { const c = color(val, t); return c ? { decl: [["border-color", c]], child: " > :not([hidden]) ~ :not([hidden])" } : null; }
  if (!neg && head === "outline" && rest.length) { if (/^\d+$/.test(val)) return d(["outline-width", `${val}px`]); if (rest[0] === "offset") return d(["outline-offset", `${rest[1]}px`]); const c = color(val, t); return c ? d(["outline-color", c]) : null; }
  // Effects.
  if (!neg && head === "shadow") { if (SHADOW[val] !== undefined) return d(["box-shadow", SHADOW[val]!]); if (isArb(val)) return d(["box-shadow", arb(val)]); const c = color(val, t); return c ? d(["--tw-shadow-color", c]) : null; }
  if (!neg && head === "opacity" && rest.length) return d(["opacity", isArb(val) ? arb(val) : String(Number(val) / 100)]);
  if (!neg && (head === "blur" || (head === "backdrop" && rest[0] === "blur"))) { const k = head === "blur" ? val : rest.slice(1).join("-"); const x = BLUR[k] ?? (isArb(k) ? arb(k) : null); return x === null ? null : d([head === "blur" ? "filter" : "backdrop-filter", `blur(${x})`]); }
  if (!neg && head === "overflow" && rest.length) { if (rest[0] === "x" || rest[0] === "y") return d([`overflow-${rest[0]}`, rest[1] ?? "auto"]); return d(["overflow", val]); }
  if (!neg && head === "cursor" && rest.length) return d(["cursor", isArb(val) ? arb(val) : val]);
  if (!neg && head === "aspect" && isArb(val)) return d(["aspect-ratio", arb(val)]);
  if (!neg && (head === "fill" || head === "stroke" || head === "accent" || head === "caret") && rest.length) {
    if (head === "stroke" && /^\d+$/.test(val)) return d(["stroke-width", val]);
    const c = color(val, t); return c ? d([head === "accent" ? "accent-color" : head === "caret" ? "caret-color" : head, c]) : null;
  }
  // Transitions + motion.
  if (!neg && head === "transition" && TRANSITION[val] !== undefined) return d(["transition-property", TRANSITION[val]!], ["transition-timing-function", "cubic-bezier(0.4, 0, 0.2, 1)"], ["transition-duration", "150ms"]);
  if (!neg && head === "duration" && /^\d+$/.test(val)) return d(["transition-duration", `${val}ms`]);
  if (!neg && head === "delay" && /^\d+$/.test(val)) return d(["transition-delay", `${val}ms`]);
  if (!neg && head === "ease" && EASE[val]) return d(["transition-timing-function", EASE[val]!]);
  if (!neg && head === "animate" && ANIMATE[val]) return { decl: [["animation", ANIMATE[val]!]], keyframes: KEYFRAMES[val] };
  if (head === "scale" && rest.length) { const xy = rest[0] === "x" || rest[0] === "y" ? rest[0] : ""; const n = xy ? rest[1] : val; if (!n || !/^\d+$/.test(n)) return null; const s = String(Number(n) / 100 * (neg ? -1 : 1)); return d(["scale", xy === "x" ? `${s} 1` : xy === "y" ? `1 ${s}` : s]); }
  if (head === "rotate" && rest.length) { const x = isArb(val) ? arb(val) : /^\d+$/.test(val) ? `${val}deg` : null; return x === null ? null : d(["rotate", neg ? `-${x}` : x]); }
  if (head === "translate" && (rest[0] === "x" || rest[0] === "y")) {
    const v = rest.slice(1).join("-");
    const x = v === "full" ? (neg ? "-100%" : "100%") : /^\d+\/\d+$/.test(v) ? `${neg ? "-" : ""}${size(v, t, "w")}` : space(v, t, neg);
    return x === null ? null : d([`--tw-translate-${rest[0]}`, x], ["translate", "var(--tw-translate-x, 0) var(--tw-translate-y, 0)"]);
  }
  return null;
}

/** Split "md:hover:bg-blue-500" on colons outside [brackets]. */
function parts(cls: string): string[] {
  const out: string[] = []; let depth = 0, cur = "";
  for (const ch of cls) { if (ch === "[") depth++; if (ch === "]") depth--; if (ch === ":" && depth === 0) { out.push(cur); cur = ""; } else cur += ch; }
  out.push(cur);
  return out;
}
const esc = (c: string) => c.replace(/([^A-Za-z0-9_-])/g, "\\$1").replace(/^(\d)/, "\\3$1 ");
const PSEUDO: Record<string, string> = {
  hover: ":hover", focus: ":focus", "focus-visible": ":focus-visible", "focus-within": ":focus-within", active: ":active", visited: ":visited", disabled: ":disabled", enabled: ":enabled", checked: ":checked",
  required: ":required", invalid: ":invalid", first: ":first-child", last: ":last-child", odd: ":nth-child(odd)", even: ":nth-child(even)", "only": ":only-child", empty: ":empty", "first-of-type": ":first-of-type", "last-of-type": ":last-of-type",
  placeholder: "::placeholder", before: "::before", after: "::after", selection: "::selection", "file": "::file-selector-button", marker: "::marker", open: "[open]",
};

/** Every class-like token in the app's source (what Tailwind's content scan would find). */
export function tailwindCandidates(texts: string[]): Set<string> {
  const out = new Set<string>();
  for (const t of texts) for (const m of t.matchAll(/[^\s"'`{}<>=;,()\\]+/g)) { const c = m[0]; if (c.length < 2 || c.length > 80 || !/[a-z]/.test(c) || /^(https?:|\/\/|\.\.?\/)/.test(c)) continue; out.add(c.replace(/[.,]$/, "")); }
  return out;
}

interface Rule { media: string; sel: string; decl: Decl; order: number }

/** The CSS for the classes Tailwind knows; unknown ones are skipped (they're the app's own classes). */
export function tailwindCss(classes: Iterable<string>, extra: TailwindTheme = {}): { css: string; used: string[]; keyframes: string } {
  const t: Theme = { colors: { ...PALETTE, ...(extra.colors ?? {}) }, fonts: { ...FONTS, ...(extra.fonts ?? {}) }, screens: { ...SCREENS, ...(extra.screens ?? {}) }, spacing: extra.spacing ?? {}, radius: extra.radius ?? {} };
  const screenOrder = Object.entries(t.screens).sort((a, b) => parseFloat(a[1]) - parseFloat(b[1])).map(([k]) => k);
  const rules: Rule[] = [];
  const used: string[] = [];
  const frames = new Set<string>();
  let order = 0;
  for (const cls of [...new Set(classes)].sort()) {
    const ps = parts(cls);
    let core = ps.pop()!;
    const important = core.startsWith("!") ? ((core = core.slice(1)), true) : core.endsWith("!") ? ((core = core.slice(0, -1)), true) : false;
    const u = utility(core, t);
    if (!u) continue;
    let sel = `.${esc(cls)}`, media = "", ok = true, pseudoEl = "", group = "";
    let bp = -1;
    for (const v of ps) {
      if (t.screens[v]) { media = `@media (min-width: ${t.screens[v]})`; bp = screenOrder.indexOf(v); continue; }
      if (v === "dark") { media = media ? `${media} and (prefers-color-scheme: dark)` : "@media (prefers-color-scheme: dark)"; continue; }
      if (v === "motion-safe") { media = "@media (prefers-reduced-motion: no-preference)"; continue; }
      if (v === "print") { media = "@media print"; continue; }
      if (/^group-/.test(v) && PSEUDO[v.slice(6)]) { group = `.group${PSEUDO[v.slice(6)]} `; continue; }
      if (PSEUDO[v]) { if (PSEUDO[v]!.startsWith("::")) pseudoEl = PSEUDO[v]!; else sel += PSEUDO[v]; continue; }
      if (/^\[.+\]$/.test(v)) { sel = arb(v).replace(/&/g, sel); continue; }
      ok = false;
    }
    if (!ok) continue;
    const decl: Decl = u.decl.map(([k, v]) => [k, important ? `${v} !important` : v]);
    if (pseudoEl === "::before" || pseudoEl === "::after") decl.unshift(["content", "var(--tw-content, \"\")"]);
    rules.push({ media, sel: `${group}${sel}${pseudoEl}${u.child ?? ""}`, decl, order: (bp + 1) * 100000 + order++ });
    if (u.keyframes) frames.add(u.keyframes);
    if (cls === "container" && !ps.length) for (const k of screenOrder) rules.push({ media: `@media (min-width: ${t.screens[k]})`, sel: ".container", decl: [["max-width", t.screens[k]!]], order: (screenOrder.indexOf(k) + 1) * 100000 + order++ });
    used.push(cls);
  }
  rules.sort((a, b) => a.order - b.order);
  const lines: string[] = [];
  let open = "";
  for (const r of rules) {
    if (r.media !== open) { if (open) lines.push("}"); if (r.media) lines.push(`${r.media} {`); open = r.media; }
    lines.push(`${open ? "  " : ""}${r.sel} { ${r.decl.map(([k, v]) => `${k}: ${v}`).join("; ")}; }`);
  }
  if (open) lines.push("}");
  return { css: lines.join("\n"), used, keyframes: [...frames].join("\n") };
}

export const PREFLIGHT = `*, ::before, ::after { box-sizing: border-box; border-width: 0; border-style: solid; border-color: #e5e7eb; }
html, :host { line-height: 1.5; -webkit-text-size-adjust: 100%; tab-size: 4; font-family: ${FONTS.sans}; }
body { margin: 0; line-height: inherit; }
hr { height: 0; color: inherit; border-top-width: 1px; }
h1, h2, h3, h4, h5, h6 { font-size: inherit; font-weight: inherit; }
a { color: inherit; text-decoration: inherit; }
b, strong { font-weight: bolder; }
code, kbd, samp, pre { font-family: ${FONTS.mono}; font-size: 1em; }
small { font-size: 80%; }
table { text-indent: 0; border-color: inherit; border-collapse: collapse; }
button, input, optgroup, select, textarea { font: inherit; letter-spacing: inherit; color: inherit; margin: 0; padding: 0; }
button, select { text-transform: none; }
button, [type='button'], [type='reset'], [type='submit'] { -webkit-appearance: button; background-color: transparent; background-image: none; }
blockquote, dl, dd, h1, h2, h3, h4, h5, h6, hr, figure, p, pre { margin: 0; }
fieldset { margin: 0; padding: 0; }
ol, ul, menu { list-style: none; margin: 0; padding: 0; }
textarea { resize: vertical; }
input::placeholder, textarea::placeholder { opacity: 1; color: #9ca3af; }
button, [role="button"] { cursor: pointer; }
:disabled { cursor: default; }
img, svg, video, canvas, audio, iframe, embed, object { display: block; vertical-align: middle; }
img, video { max-width: 100%; height: auto; }
[hidden] { display: none; }`;

/** theme / theme.extend from tailwind.config.{js,ts,cjs,mjs}: colours, fonts, screens, spacing, radius (literal values only). */
export function tailwindTheme(config: string | undefined): TailwindTheme {
  if (!config) return {};
  const at = /module\.exports\s*=|export\s+default/.exec(config);
  if (!at) return {};
  let obj: unknown;
  try {
    const expr = parseExpressionAt(config, at.index + at[0].length, { ecmaVersion: "latest", sourceType: "module" }) as unknown as Record<string, any>;
    const loose = (n: Record<string, any>): unknown => {
      if (!n) return undefined;
      if (n.type === "Literal") return n.value;
      if (n.type === "TemplateLiteral" && !n.expressions.length) return n.quasis.map((q: { value: { cooked: string } }) => q.value.cooked).join("");
      if (n.type === "ArrayExpression") return n.elements.map(loose);
      if (n.type === "ObjectExpression") return Object.fromEntries(n.properties.filter((p: any) => p.type === "Property" && !p.computed).map((p: any) => [p.key.name ?? String(p.key.value), loose(p.value)]));
      if (n.type === "TSSatisfiesExpression" || n.type === "TSAsExpression") return loose(n.expression);
      return undefined;
    };
    obj = loose(expr);
  } catch { return {}; }
  const theme = (obj as { theme?: Record<string, unknown> } | undefined)?.theme ?? {};
  const ext = (theme.extend ?? {}) as Record<string, unknown>;
  const flat = (o: unknown, pre = ""): Record<string, string> => {
    const out: Record<string, string> = {};
    if (!o || typeof o !== "object") return out;
    for (const [k, v] of Object.entries(o as Record<string, unknown>)) {
      const key = k === "DEFAULT" ? pre.replace(/-$/, "") : `${pre}${k}`;
      if (typeof v === "string") out[key] = v; else if (v && typeof v === "object" && !Array.isArray(v)) Object.assign(out, flat(v, `${key}-`));
    }
    return out;
  };
  const fonts = (o: unknown): Record<string, string> => Object.fromEntries(Object.entries((o ?? {}) as Record<string, unknown>).map(([k, v]) => [k, Array.isArray(v) ? v.filter((x) => typeof x === "string").map((x) => (/\s/.test(x as string) && !/^["']/.test(x as string) ? `"${x}"` : x)).join(", ") : String(v)]));
  return {
    colors: { ...flat(theme.colors), ...flat(ext.colors) },
    fonts: { ...fonts(theme.fontFamily), ...fonts(ext.fontFamily) },
    screens: { ...flat(theme.screens), ...flat(ext.screens) },
    spacing: { ...flat(theme.spacing), ...flat(ext.spacing) },
    radius: { ...flat(theme.borderRadius), ...flat(ext.borderRadius) },
  };
}

/** A stylesheet with Tailwind directives → plain CSS (preflight, utilities, @apply expanded). */
export function compileTailwind(css: string, classes: Iterable<string>, theme: TailwindTheme): { css: string; used: number } {
  const gen = tailwindCss(classes, theme);
  const util = [gen.keyframes, gen.css].filter(Boolean).join("\n");
  let out = css;
  const v4 = /@import\s+["']tailwindcss["'];?/.test(out);
  if (v4) out = out.replace(/@import\s+["']tailwindcss["'];?/, `/* Tailwind (generated by Wren from the classes the app uses) */\n${PREFLIGHT}\n${util}`);
  out = out.replace(/@tailwind\s+base;?/, `/* Tailwind preflight */\n${PREFLIGHT}`).replace(/@tailwind\s+components;?/, "").replace(/@tailwind\s+(utilities|variants|screens);?/, () => `/* Tailwind utilities (generated by Wren from the classes the app uses) */\n${util}`);
  if (!v4 && !/@tailwind\s+utilities/.test(css)) out += `\n${util}`;
  // @apply px-4 py-2 font-semibold; → those declarations.
  out = out.replace(/@apply\s+([^;]+);/g, (_m, list: string) => list.trim().split(/\s+/).map((c) => { const u = utility(c.replace(/^!/, ""), { colors: { ...PALETTE, ...(theme.colors ?? {}) }, fonts: { ...FONTS, ...(theme.fonts ?? {}) }, screens: SCREENS, spacing: theme.spacing ?? {}, radius: theme.radius ?? {} }); return u && !c.includes(":") ? u.decl.map(([k, v]) => `${k}: ${v}${c.startsWith("!") ? " !important" : ""};`).join(" ") : `/* @apply ${c}: not generated */`; }).join(" "));
  out = out.replace(/@config\s+[^;]+;|@plugin\s+[^;]+;|@theme\s*\{[^}]*\}/g, "");
  return { css: out, used: gen.used.length };
}
