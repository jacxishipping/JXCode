import { parseToken } from "../../core/src/theme.ts";
import { walkSteps } from "../../core/src/model.ts";
import { ruleCss } from "../../core/src/cssrules.ts";
import { type AppearPreset, type BreakpointDef, type Effects, type InteractionStyle, type MaskPreset, type Node, type Project, type ShadowLayer, type StyleTokens, type StyleValue } from "../../core/src/types.ts";
import { areasAt, bandQuery, bandsOf, breakpointList, cascadeOf, columnsAt, mediaOf, spansAt, type Band } from "../../core/src/breakpoints.ts";
import { areaColumns, areasCss, fluidCss, fontAxesCss, parseFluid, stackAreas } from "../../core/src/v08b.ts";
import { walkProject } from "../../core/src/walk.ts";
import { FLUID_DEFAULT, fluidRange, safeCssMath, unsafeCss, type FluidRange } from "../../core/src/length.ts";
import { componentClass, cpVar, variantClass } from "../../core/src/components.ts";
import { DEFAULT_STAGGER, LOOP_PRESETS, SCENE_TYPES, SPLIT_TYPES, animationById, animationName, appearTotal, dragSpec, drawsLines, easingCss, fxAnimations, fxVariants, loopName, motionUsage, movesAnywhere, movesWithFx, pointerSpec, scrollSpec, transform3d } from "../../core/src/motion.ts";
import { effectsAt, effectsUnion, hasResponsiveFx } from "../../core/src/fx-responsive.ts";
import { CSS_PROPS, type CssProp } from "../../core/src/cssprops.ts";
import type { AnimRef, MotionAnimation } from "../../core/src/types.ts";
import { FX_TRANSFORM, motionCss, respects } from "./css-v09a.ts";

/**
 * Per-node stylesheet: base (desktop) rules + tablet/phone media queries + hover/press + appear.
 * Shared by the canvas and the exported app, so what you see is what you ship.
 */

export const nodeClass = (n: Node) => `n-${n.id.replace(/[^A-Za-z0-9_-]/g, "")}`;
/** Style-class names applied to a layer ("s-<id>"), in the order they were added. */
export const classNames = (n: Node) => (n.classes ?? []).map((c) => `s-${c.replace(/[^A-Za-z0-9_-]/g, "")}`);
const hasKeys = (o?: object) => !!o && Object.values(o).some((v) => v !== undefined);
const PROP_CSS = new Set(["element.image", "element.map", "layout.ticker"]);
export const needsClass = (n: Node) => PROP_CSS.has(n.type) || hasKeys(n.style) || Object.values(n.responsive ?? {}).some((r) => hasKeys(r)) || hasKeys(n.effects) || hasResponsiveFx(n) || !!n.rules?.length;

/** Breakpoints in play: CSS order + the non-overlapping bands (visibility, spans). */
export interface BpCtx { list: BreakpointDef[]; bands: Band[]; project: Pick<Project, "breakpoints" | "motion"> | null; range: FluidRange }
export const bpCtx = (p?: (Pick<Project, "breakpoints" | "motion"> & { theme?: Project["theme"] }) | null): BpCtx => ({ list: breakpointList(p), bands: bandsOf(p), project: p ?? null, range: fluidRange(p?.theme) });
const DEFAULT_BPS = bpCtx(null);

/** Props that compile to CSS (so styles, breakpoints and variants can override them). */
function propDeclarations(n: Node): string[] {
  if (n.type === "element.image") return [`object-fit:${n.props.fit === "contain" ? "contain" : "cover"}`, `height:${Number(n.props.height ?? 240)}px`];
  if (n.type === "element.map") return [`height:${Number(n.props.height ?? 320)}px`];
  if (n.type === "layout.ticker") return [`--tk-speed:${Math.max(2, Number(n.props.speed ?? 30))}s`, `--tk-gap:${Math.max(0, Number(n.props.gap ?? 56))}px`];
  return [];
}

const ALIGN: Record<string, string> = { start: "flex-start", center: "center", end: "flex-end", stretch: "stretch" };
const JUSTIFY: Record<string, string> = { start: "flex-start", center: "center", end: "flex-end", between: "space-between", around: "space-around" };

function val(v: StyleValue, unit = "px", range: FluidRange = FLUID_DEFAULT): string {
  const t = parseToken(v);
  if (t) return `var(--${t.kind}-${t.name})`;
  const f = parseFluid(v);
  if (f) return fluidCss(f.min, f.max, f.from ?? range.from, f.to ?? range.to);
  if (typeof v === "number") return `${v}${unit}`;
  if (v === "fill") return "100%";
  if (v === "fit") return "fit-content";
  if (v === "screen") return "100vh";
  const s = String(v).trim();
  if (/^(calc|min|max|clamp)\(/i.test(s)) return safeCssMath(s) ?? "";
  return unsafeCss(s) ? "" : s;
}
const color = (v: StyleValue) => val(v, "");
/** CSS value for a color token or literal ("color.primary" -> var(--color-primary)). */
export const colorValue = (v: StyleValue) => color(v);
const CP_CSS: Record<string, string> = { background: "background", color: "color", borderColor: "border-color" };
/** Master node id -> css property -> variable, for every component color prop. */
export function colorVarMap(p: Project): Map<string, Record<string, string>> {
  const out = new Map<string, Record<string, string>>();
  for (const c of p.components ?? []) for (const prop of c.props) {
    if (prop.type !== "color") continue;
    for (const t of prop.targets) {
      const css = CP_CSS[t.path];
      if (t.kind !== "style" || !css) continue;
      out.set(t.nodeId, { ...(out.get(t.nodeId) ?? {}), [css]: cpVar(c.id, prop.key) });
    }
  }
  return out;
}
/** background:#fff -> background:var(--cp-x-fill, #fff) when that property is a color prop. */
function withVars(decl: string[], vars?: Record<string, string>): string[] {
  if (!vars) return decl;
  return decl.map((d) => { const i = d.indexOf(":"); const k = d.slice(0, i); return vars[k] ? `${k}:var(${vars[k]}, ${d.slice(i + 1)})` : d; });
}
const TEXT_SHADOWS: Record<string, string> = { soft: "0 1px 2px rgba(0,0,0,.22)", strong: "0 6px 24px rgba(0,0,0,.45)", glow: "0 0 18px color-mix(in srgb, currentColor 55%, transparent)", lift: "0 2px 0 rgba(0,0,0,.12)" };

/** opts.fx: the layer moves through the composed motion transform (its static 3D joins that instead). */
export function declarations(s: StyleTokens, opts: { editing?: boolean; fx?: boolean; range?: FluidRange } = {}): string[] {
  const d: string[] = [];
  const add = (k: string, v: string | undefined) => { if (v !== undefined) d.push(`${k}:${v}`); };
  // "Screen" heights: 100vh, then 100svh where supported (never hidden under mobile toolbars).
  const len = (k: string, v: StyleValue | undefined) => { add(k, v === undefined ? undefined : val(v, "px", opts.range)); if (v === "screen") add(k, "100svh"); };
  if (s.direction) { add("display", "flex"); add("flex-direction", s.direction); }
  if (s.wrap !== undefined) add("flex-wrap", s.wrap ? "wrap" : "nowrap");
  if (s.align) add("align-items", ALIGN[s.align]);
  if (s.justify) add("justify-content", JUSTIFY[s.justify]);
  if (s.gridMin) add("grid-template-columns", `repeat(auto-fill, minmax(min(${s.gridMin}px, 100%), 1fr))`);
  else if (s.gridAreas?.trim() && areaColumns(s.gridAreas)) add("grid-template-columns", areaColumns(s.gridAreas) === 1 ? "minmax(0, 1fr)" : `repeat(${areaColumns(s.gridAreas)}, minmax(0, 1fr))`);
  else if (s.columns !== undefined) add("grid-template-columns", `repeat(${s.columns}, minmax(0, 1fr))`);
  if (s.gridAreas !== undefined) add("grid-template-areas", s.gridAreas.trim() ? areasCss(s.gridAreas) : "none");
  if (s.gridArea) add("grid-area", s.gridArea.replace(/[^A-Za-z0-9_-]/g, ""));
  if (s.rowHeight !== undefined) add("grid-auto-rows", val(s.rowHeight, "px", opts.range));
  if (s.dense !== undefined) add("grid-auto-flow", s.dense ? "row dense" : "row");
  len("gap", s.gap);
  len("padding", s.padding);
  if (s.paddingX !== undefined) { len("padding-left", s.paddingX); len("padding-right", s.paddingX); }
  if (s.paddingY !== undefined) { len("padding-top", s.paddingY); len("padding-bottom", s.paddingY); }
  if (s.paddingTop !== undefined) len("padding-top", s.paddingTop);
  if (s.paddingBottom !== undefined) len("padding-bottom", s.paddingBottom);
  len("row-gap", s.rowGap); len("column-gap", s.columnGap);
  len("margin", s.margin); len("margin-top", s.marginTop); len("margin-bottom", s.marginBottom);
  if (s.marginX !== undefined) { len("margin-left", s.marginX); len("margin-right", s.marginX); }
  if (s.width === "fill") { add("width", "100%"); add("flex", "1 1 0%"); } else len("width", s.width);
  len("height", s.height); len("min-width", s.minWidth); len("max-width", s.maxWidth); len("min-height", s.minHeight); len("max-height", s.maxHeight);
  if (s.position) add("position", s.position);
  len("top", s.top); len("right", s.right); len("bottom", s.bottom); len("left", s.left);
  if (s.zIndex !== undefined) add("z-index", String(s.zIndex));
  if (s.overflow) add("overflow", s.overflow);
  if (s.gradient) add("background", `linear-gradient(${s.gradient.angle}deg, ${color(s.gradient.from)}, ${color(s.gradient.to)})`);
  else if (s.background !== undefined) add("background", color(s.background));
  if (s.backgroundImage) { add("background-image", `url("${s.backgroundImage.replace(/"/g, "%22")}")`); add("background-size", s.backgroundSize ?? "cover"); add("background-position", "center"); }
  if (s.color !== undefined) add("color", color(s.color));
  len("border-radius", s.radius);
  if (s.border !== undefined) { const b = val(s.border, "px", opts.range); add("border", b.startsWith("var(--color") ? `1px solid ${b}` : b); }
  if (s.borderWidth !== undefined) { add("border-width", `${s.borderWidth}px`); add("border-style", s.borderStyle ?? "solid"); }
  else if (s.borderStyle) add("border-style", s.borderStyle);
  if (s.borderColor !== undefined) add("border-color", color(s.borderColor));
  if (s.shadows?.length) add("box-shadow", shadowList(s.shadows));
  else if (s.shadow !== undefined) add("box-shadow", color(s.shadow));
  if (s.mask) for (const [k, v] of maskDecl(s.mask, s.maskImage, s.maskSize)) add(k, v);
  len("font-size", s.fontSize);
  if (s.fontWeight !== undefined) add("font-weight", String(s.fontWeight));
  if (s.lineHeight !== undefined) add("line-height", String(s.lineHeight));
  if (s.letterSpacing !== undefined) add("letter-spacing", typeof s.letterSpacing === "number" || /^-?\d*\.?\d+$/.test(String(s.letterSpacing)) ? `${s.letterSpacing}px` : String(s.letterSpacing));
  if (s.fontAxes && Object.keys(s.fontAxes).length) add("font-variation-settings", fontAxesCss(s.fontAxes));
  if (s.fontFamily) add("font-family", s.fontFamily === "family.body" ? "var(--font-body)" : s.fontFamily === "family.heading" ? "var(--font-heading)" : s.fontFamily.replace(/[;{}<>]/g, ""));
  if (s.textAlign) add("text-align", s.textAlign);
  if (s.textTransform) add("text-transform", s.textTransform);
  if (s.textWrap) add(s.textWrap === "nowrap" ? "white-space" : "text-wrap", s.textWrap);
  if (s.lineClamp && s.lineClamp > 0) { add("display", "-webkit-box"); add("-webkit-box-orient", "vertical"); add("-webkit-line-clamp", String(Math.round(s.lineClamp))); add("overflow", "hidden"); }
  if (s.clickThrough) add("pointer-events", "none");
  if (s.fontStyle) add("font-style", s.fontStyle);
  if (s.textDecoration) add("text-decoration", s.textDecoration);
  if (s.opacity !== undefined) add("opacity", String(s.opacity));
  if (s.rotate !== undefined) add("rotate", `${s.rotate}deg`);
  if (s.scale !== undefined) add("scale", String(s.scale));
  if (s.rotateX !== undefined || s.rotateY !== undefined || s.skewX !== undefined || s.skewY !== undefined || s.transformRaw !== undefined) {
    const extra = s.transformRaw !== undefined ? rawCss(s.transformRaw) : "";
    add("--nb-3d", [transform3d(s), extra].filter(Boolean).join(" ") || "initial");
    if (!opts.fx) add("transform", "var(--nb-3d,none)");
  }
  if (s.perspective !== undefined) add("perspective", s.perspective > 0 ? `${Math.round(s.perspective)}px` : "none");
  if (s.transformOrigin) add("transform-origin", s.transformOrigin);
  if (s.preserve3d !== undefined) add("transform-style", s.preserve3d ? "preserve-3d" : "flat");
  if (s.backfaceHidden !== undefined) { add("backface-visibility", s.backfaceHidden ? "hidden" : "visible"); add("-webkit-backface-visibility", s.backfaceHidden ? "hidden" : "visible"); }
  const filters = [
    s.blur ? `blur(${s.blur}px)` : "",
    s.brightness !== undefined ? `brightness(${s.brightness}%)` : "",
    s.contrast !== undefined ? `contrast(${s.contrast}%)` : "",
    s.saturate !== undefined ? `saturate(${s.saturate}%)` : "",
    s.grayscale ? `grayscale(${s.grayscale}%)` : "",
    s.sepia ? `sepia(${s.sepia}%)` : "",
    s.hueRotate ? `hue-rotate(${s.hueRotate}deg)` : "",
    s.invert ? `invert(${s.invert}%)` : "",
    s.dropShadow !== undefined && rawCss(s.dropShadow) ? `drop-shadow(${color(rawCss(s.dropShadow))})` : "",
    s.filterRaw !== undefined ? rawCss(s.filterRaw) : "",
  ].filter(Boolean);
  if (filters.length) add("filter", filters.join(" "));
  if (s.blend && s.blend !== "normal") add("mix-blend-mode", s.blend);
  if (s.gradientText && s.gradient) { add("-webkit-background-clip", "text"); add("background-clip", "text"); add("-webkit-text-fill-color", "transparent"); add("color", "transparent"); }
  if (s.textStroke) add("-webkit-text-stroke", `${s.textStroke}px ${s.textStrokeColor !== undefined ? color(s.textStrokeColor) : "currentColor"}`);
  if (s.textShadow) add("text-shadow", TEXT_SHADOWS[s.textShadow] ?? s.textShadow.replace(/[{};]/g, ""));
  if (s.objectPosition) add("object-position", s.objectPosition);
  if (s.backdropBlur || s.backdropSaturate !== undefined || s.backdropBrightness !== undefined) {
    const bd = [s.backdropBlur ? `blur(${s.backdropBlur}px)` : "", s.backdropSaturate !== undefined ? `saturate(${Number(s.backdropSaturate)}%)` : s.backdropBlur ? "saturate(160%)" : "", s.backdropBrightness !== undefined ? `brightness(${Number(s.backdropBrightness)}%)` : ""].filter(Boolean).join(" ");
    add("backdrop-filter", bd); add("-webkit-backdrop-filter", bd);
  }
  if (s.aspectRatio) add("aspect-ratio", s.aspectRatio);
  if (s.cursor) add("cursor", s.cursor);
  if (s.alignSelf) add("align-self", ALIGN[s.alignSelf]);
  // v1.0e: every other CSS property, from one schema (composed ones above start with --nb-).
  for (const prop of CSS_PROPS) {
    const raw = (s as Record<string, StyleValue | undefined>)[prop.key];
    if (raw === undefined || raw === "" || prop.css.startsWith("--nb-")) continue;
    const v = cssPropValue(prop, raw, opts.range);
    if (!v) continue;
    add(prop.css, v);
    for (const a of prop.also ?? []) add(a, a === "-moz-osx-font-smoothing" ? (v === "antialiased" ? "grayscale" : "auto") : v);
  }
  if (s.css) for (const decl of s.css.replace(/\/\*[\s\S]*?\*\//g, "").replace(/[{}]/g, "").split(";")) {
    const i = decl.indexOf(":");
    if (i <= 0) continue;
    const raw = decl.slice(0, i).trim();
    // Custom properties keep their exact name (case + digits); others are lowercase CSS names.
    const name = raw.startsWith("--") ? raw.replace(/[^A-Za-z0-9_-]/g, "") : raw.toLowerCase().replace(/[^a-z0-9-]/g, "");
    add(name, decl.slice(i + 1).trim());
  }
  return d.filter((x) => !x.endsWith(":"));
}

/** Free-text CSS values: no way out of the declaration. */
const rawCss = (v: StyleValue) => String(v).replace(/\/\*[\s\S]*?\*\//g, "").replace(/[;{}<>]/g, "").trim();
/** One schema property's CSS value (enums are checked, lengths + colors take tokens). */
export function cssPropValue(prop: CssProp, raw: StyleValue, range?: FluidRange): string {
  switch (prop.kind) {
    case "enum": return prop.options?.includes(String(raw)) ? String(raw) : "";
    case "length": return typeof raw === "number" ? `${raw}px` : val(raw, "px", range);
    case "number": { const n = Number(raw); return Number.isFinite(n) ? `${n}${prop.unit ?? ""}` : ""; }
    case "color": return color(raw);
    case "text": return rawCss(raw);
  }
}

/** "0 4px 12px 0 rgba(…)", inner ones with inset; colors may be tokens. */
export function shadowList(list: ShadowLayer[]): string {
  return list.map((x) => `${x.inset ? "inset " : ""}${Number(x.x) || 0}px ${Number(x.y) || 0}px ${Math.max(0, Number(x.blur) || 0)}px ${Number(x.spread) || 0}px ${color(x.color ?? "rgba(0,0,0,.2)")}`).join(", ");
}

const FADES: Record<string, string> = {
  "fade-bottom": "linear-gradient(to bottom, #000 55%, transparent)", "fade-top": "linear-gradient(to top, #000 55%, transparent)",
  "fade-left": "linear-gradient(to left, #000 55%, transparent)", "fade-right": "linear-gradient(to right, #000 55%, transparent)",
  "fade-x": "linear-gradient(to right, transparent, #000 18%, #000 82%, transparent)", "fade-y": "linear-gradient(to bottom, transparent, #000 18%, #000 82%, transparent)",
  vignette: "radial-gradient(ellipse at center, #000 45%, transparent 75%)", circle: "radial-gradient(circle closest-side, #000 99%, transparent 100%)",
};
function maskDecl(mask: MaskPreset, image: string | undefined, size: string | undefined): [string, string][] {
  const img = mask === "image" ? (image ? `url("${image.replace(/"/g, "%22")}")` : "") : FADES[mask] ?? "";
  if (!img) return [];
  const out: [string, string][] = [["-webkit-mask-image", img], ["mask-image", img]];
  if (mask === "image") out.push(["-webkit-mask-size", size ?? "contain"], ["mask-size", size ?? "contain"], ["-webkit-mask-repeat", "no-repeat"], ["mask-repeat", "no-repeat"], ["-webkit-mask-position", "center"], ["mask-position", "center"]);
  return out;
}

function interaction(s: InteractionStyle): string[] {
  const d: string[] = [];
  if (s.background !== undefined) d.push(`background:${color(s.background)}`);
  if (s.color !== undefined) d.push(`color:${color(s.color)}`);
  if (s.borderColor !== undefined) d.push(`border-color:${color(s.borderColor)}`);
  if (s.shadow !== undefined) d.push(`box-shadow:${color(s.shadow)}`);
  if (s.opacity !== undefined) d.push(`opacity:${s.opacity}`);
  if (s.scale !== undefined) d.push(`scale:${s.scale}`);
  if (s.rotate !== undefined) d.push(`rotate:${s.rotate}deg`);
  if (s.x !== undefined) d.push(`translate:${s.x}px ${s.y ?? 0}px`);
  else if (s.y !== undefined) d.push(`translate:0 ${s.y}px`);
  return d;
}

const APPEAR_FROM: Record<AppearPreset, (dist: number) => string[]> = {
  fade: () => ["opacity:0"],
  slideUp: (x) => ["opacity:0", `translate:0 ${x}px`],
  slideDown: (x) => ["opacity:0", `translate:0 -${x}px`],
  slideLeft: (x) => ["opacity:0", `translate:${x}px 0`],
  slideRight: (x) => ["opacity:0", `translate:-${x}px 0`],
  scale: () => ["opacity:0", "scale:.9"],
  blur: () => ["opacity:0", "filter:blur(12px)"],
};

const TRANSITION_PROPS = "background,color,border-color,box-shadow,opacity,scale,rotate,translate,filter";
const POINTER_VARS = ["--fx-rx", "--fx-ry", "--fx-px", "--fx-py", "--fx-ga"];
export { SPLIT_TYPES, SCENE_TYPES };
type FxOpts = { editing?: boolean; motion?: "respect" | "ignore" };

/** `animation` shorthand for a played animation reference (catalog or library). */
function refAnimation(r: AnimRef, a: MotionAnimation, over: { iterations?: number | "infinite"; fill?: string } = {}): string {
  const it = over.iterations ?? r.iterations ?? a.iterations ?? 1;
  return `${animationName(a.id)} ${Math.max(1, Math.round(r.duration ?? a.duration))}ms ${easingCss(r.easing ?? a.easing)} ${Math.max(0, Math.round(r.delay ?? a.delay ?? 0))}ms ${it === "infinite" ? "infinite" : Math.max(1, Number(it) || 1)} ${a.direction ?? "normal"} ${over.fill ?? "both"}`;
}
/** Stagger order: index of each of n children when counting from the start, end, centre, edges or randomly (stable). */
export function staggerOrder(n: number, from: "start" | "end" | "center" | "edges" | "random" = "start"): number[] {
  const idx = Array.from({ length: n }, (_, i) => i);
  if (from === "end") return idx.map((i) => n - 1 - i);
  const mid = (n - 1) / 2;
  if (from === "center") return idx.map((i) => Math.round(Math.abs(i - mid)));
  if (from === "edges") return idx.map((i) => Math.round(mid - Math.abs(i - mid)));
  if (from === "random") { let seed = 7; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647; const sh = [...idx]; for (let i = n - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [sh[i], sh[j]] = [sh[j]!, sh[i]!]; } return idx.map((i) => sh.indexOf(i)); }
  return idx;
}
/** How many children a stagger targets (lists render items at runtime: assume up to 24). */
const staggerCount = (n?: Node) => Math.max(1, Math.min(60, n?.children?.length && !/repeat|collection/.test(n.type) ? n.children.length : 24));

function effectRules(sel: string, e: Effects, opts: FxOpts, bps: BpCtx, type = "", node?: Node): string[] {
  const out: string[] = [];
  const t = e.transition ?? 200;
  const ease = easingCss(e.easing);
  const live = !opts.editing;
  const proj = bps.project;
  const calm = (rules: string[]) => (rules.length && live && respects(proj ?? {}, opts) ? [`@media (prefers-reduced-motion:no-preference){${rules.join("")}}`] : rules);
  const tp: string[] = [], td: string[] = [];
  if (e.hover || e.press || e.focus || e.disabled || e.current) for (const x of TRANSITION_PROPS.split(",")) { tp.push(x); td.push(`${t}ms`); }
  if (live && e.pointer) for (const x of POINTER_VARS) { tp.push(x); td.push(e.pointer.kind === "tilt" ? "140ms" : "280ms"); }
  if (tp.length) out.push(`${sel}{transition-property:${tp.join(",")};transition-duration:${[...new Set(td)].length === 1 ? td[0] : td.join(",")};transition-timing-function:${ease}}`);
  if (e.current && hasKeys(e.current)) out.push(`${sel}[aria-current="page"]${opts.editing ? `,${sel}.nb-state-current` : ""}{${interaction(e.current).join(";")}}`);
  if (e.hover && hasKeys(e.hover)) out.push(`${sel}:hover{${interaction(e.hover).join(";")}}`);
  if (e.focus && hasKeys(e.focus)) out.push(`${sel}:focus-visible,${sel}:has(:focus-visible)${opts.editing ? `,${sel}.nb-state-focus` : ""}{${interaction(e.focus).join(";")}}`);
  if (e.press && hasKeys(e.press)) out.push(`${sel}:active{${interaction(e.press).join(";")}}`);
  if (e.disabled && hasKeys(e.disabled)) out.push(`${sel}:disabled,${sel}[aria-disabled="true"],${sel}:has(:disabled)${opts.editing ? `,${sel}.nb-state-disabled` : ""}{${interaction(e.disabled).join(";")};cursor:not-allowed}`);
  // v1.0e: animations played by states (they play forward while the state lasts)
  if (live) {
    const st: [AnimRef | undefined, string][] = [[e.hoverAnimation, `${sel}:hover`], [e.pressAnimation, `${sel}:active`], [e.focusAnimation, `${sel}:focus-visible,${sel}:has(:focus-visible)`]];
    const rules: string[] = [];
    for (const [r, s2] of st) { const a = r && animationById(proj, r.animation); if (r && a) rules.push(`${s2}{animation:${refAnimation(r, a)}}`); }
    out.push(...calm(rules));
  }
  if (e.appear) {
    const a = e.appear;
    const D = Math.max(0, a.duration ?? 600), De = Math.max(0, a.delay ?? 0);
    const split = !!a.split && SPLIT_TYPES.has(type);
    const parts = split ? " .nb-w" : "";
    const wait = split ? `calc(${De}ms + var(--i,0) * ${Math.max(0, a.stagger ?? 40)}ms)` : `${De}ms`;
    const anim = a.animation ? animationById(proj, a.animation) : undefined;
    const rules: string[] = [];
    if (anim) {
      rules.push(`${sel}[data-appear]${parts}{animation:${animationName(anim.id)} ${D}ms ${easingCss(anim.easing)} ${wait} 1 normal both;animation-play-state:paused}`);
      rules.push(`${sel}[data-appear].is-in${parts}{animation-play-state:running}`);
    } else {
      rules.push(`${sel}[data-appear]:not(.is-in)${parts}{${(APPEAR_FROM[a.preset] ?? APPEAR_FROM.fade)(a.distance ?? 32).join(";")};transition:none}`);
      rules.push(`${sel}[data-appear].is-in${parts}{transition:opacity ${D}ms ease ${wait},translate ${D}ms ${ease} ${wait},scale ${D}ms ${ease} ${wait},filter ${D}ms ease ${wait}}`);
    }
    // Scrolling back out: the exit plays (repeat shows it again next time).
    const ex = a.exit ? animationById(proj, a.exit) : undefined;
    if (ex && live) rules.push(`${sel}[data-appear].is-out${parts}{animation:${animationName(ex.id)} ${Math.max(1, Math.round(ex.duration))}ms ${easingCss(ex.easing)} 0ms 1 normal both;animation-play-state:running}`);
    out.push(...calm(rules));
  }
  // v1.0e: children appear one after another
  if (e.stagger) {
    const S = e.stagger;
    const a = animationById(proj, S.animation || DEFAULT_STAGGER);
    if (a) {
      const n = staggerCount(node);
      const order = staggerOrder(n, S.from);
      const gap = Math.max(0, Math.round(S.gap ?? 80));
      const D = Math.max(1, Math.round(S.duration ?? a.duration));
      const rules = [
        `${sel}[data-appear]>*{animation:${animationName(a.id)} ${D}ms ${easingCss(a.easing)} calc(var(--si,0) * ${gap}ms) 1 normal both;animation-play-state:paused}`,
        `${sel}[data-appear].is-in>*{animation-play-state:running}`,
        ...order.map((o, i) => (o ? `${sel}>:nth-child(${i + 1}){--si:${o}}` : "")).filter(Boolean),
      ];
      out.push(...calm(rules));
    }
  }
  // v1.0e: shown / hidden by "Control a layer" steps
  for (const [r, cls] of [[e.enter, "nb-entering"], [e.exit, "nb-exiting"]] as const) {
    const a = r && animationById(proj, r.animation);
    if (r && a && live) out.push(...calm([`${sel}.${cls}{animation:${refAnimation(r, a, { iterations: 1 })}}`]));
  }
  if (!live) return out;
  if (e.loop) {
    const L = e.loop;
    const custom = L.preset === "custom" ? animationById(proj, L.animation) : undefined;
    const pre = L.preset !== "custom" ? LOOP_PRESETS[L.preset] : undefined;
    const name = custom ? `${animationName(custom.id)}-lp` : pre ? loopName(L.preset) : "";
    if (name) {
      const dur = Math.max(50, Math.round(L.duration || custom?.duration || pre?.duration || 1000));
      out.push(...calm([`${sel}{animation:${name} ${dur}ms ${easingCss(L.easing ?? custom?.easing ?? pre?.easing)} ${Math.max(0, Math.round(L.delay ?? 0))}ms infinite ${custom?.direction ?? pre?.direction ?? "normal"} both}`]));
    }
  }
  if (movesWithFx(e)) out.push(`${sel}{transform:${FX_TRANSFORM(e.pointer?.kind === "tilt")}${e.scroll || e.parallax || e.pointer ? ";will-change:transform" : ""}}`);
  if (e.scroll) {
    const keys = new Set([...Object.keys(e.scroll.from), ...Object.keys(e.scroll.to)]);
    const d = [keys.has("opacity") ? "opacity:var(--fx-o,1)" : "", keys.has("blur") ? "filter:blur(var(--fx-b,0px))" : ""].filter(Boolean);
    if (d.length) out.push(`${sel}[data-scroll]{${d.join(";")}}`);
  }
  // v1.0e: scroll-driven CSS animation (no JS), where the browser supports scroll timelines
  if (e.scrollTimeline) {
    const a = animationById(proj, e.scrollTimeline.animation);
    if (a) {
      const tl = e.scrollTimeline.source === "page" ? "scroll(root)" : "view()";
      const range = (e.scrollTimeline.range ?? (e.scrollTimeline.source === "page" ? "" : "entry 0% cover 50%")).replace(/[^a-z0-9% .-]/gi, "");
      out.push(...calm([`@supports (animation-timeline:view()){${sel}{animation:${animationName(a.id)} 1ms linear both;animation-timeline:${tl}${range ? `;animation-range:${range}` : ""}}}`]));
    }
  }
  if (e.morphName?.trim()) out.push(`${sel}{view-transition-name:${e.morphName.trim().replace(/[^A-Za-z0-9_-]/g, "-")}}`);
  if (e.scene) out.push(`${sel}[data-scene]{height:${Math.round((Math.max(0.5, Number(e.scene.length) || 1) + 1) * 100)}vh;min-height:0;max-height:none;overflow:visible}`);
  if (e.pointer?.glare) out.push(`:where(${sel}[data-pointer]){position:relative}`, `${sel}[data-pointer]::after{content:"";position:absolute;inset:0;border-radius:inherit;pointer-events:none;z-index:1;background:radial-gradient(circle at var(--fx-gx,50%) var(--fx-gy,50%),rgba(255,255,255,.5),rgba(255,255,255,0) 62%);opacity:var(--fx-ga,0);mix-blend-mode:overlay;transition:opacity .3s}`);
  return out;
}

/** Effects per breakpoint band: each band gets its own complete set (so switching one off is just leaving it out). */
function responsiveEffectRules(n: Node, sel: string, opts: FxOpts, bps: BpCtx): string[] {
  const out: string[] = [];
  const anyMove = !opts.editing && movesAnywhere(n);
  for (const band of bps.bands) {
    const e = effectsAt(n, band.id, bps.project);
    const rules = effectRules(sel, e, opts, bps, n.type, n);
    // Static 3D stays put on bands where the layer doesn't move (base styles left it to the composed transform).
    if (anyMove && !movesWithFx(e)) rules.push(`${sel}{transform:var(--nb-3d,none)}`);
    if (!rules.length) continue;
    const q = bandQuery(band);
    out.push(q ? `@media ${q}{${rules.join("")}}` : rules.join(""));
  }
  return out;
}

/** A breakpoint override with any 3D value: the full 3D (base + wider breakpoints) so partial overrides keep the rest. */
function with3d(n: Node, bpId: string, o: StyleTokens, bps: BpCtx): StyleTokens {
  const keys = ["rotateX", "rotateY", "skewX", "skewY"] as const;
  if (!keys.some((k) => o[k] !== undefined)) return o;
  const m: StyleTokens = {};
  for (const k of keys) m[k] = n.style?.[k];
  for (const c of cascadeOf(bps.project, bpId)) for (const k of keys) { const v = n.responsive?.[c.id]?.[k]; if (v !== undefined) m[k] = v; }
  return { ...o, ...Object.fromEntries(keys.map((k) => [k, m[k] ?? 0])) };
}

export function nodeRules(n: Node, opts: FxOpts = {}, vars?: Record<string, string>, bps: BpCtx = DEFAULT_BPS): string {
  if (!needsClass(n)) return "";
  // Instances double the class so their own overrides beat the master root's rules.
  const sel = n.type === "component.instance" ? `.${nodeClass(n)}.${nodeClass(n)}` : `.${nodeClass(n)}`;
  const out: string[] = [];
  const fx = !opts.editing && (hasResponsiveFx(n) ? movesAnywhere(n) : movesWithFx(n.effects));
  const base = withVars([...propDeclarations(n), ...declarations(n.style ?? {}, { ...opts, fx, range: bps.range })], vars);
  if (base.length) out.push(`${sel}{${base.join(";")}}`);
  if (hasResponsiveFx(n)) out.push(...responsiveEffectRules(n, sel, opts, bps));
  else if (n.effects) out.push(...effectRules(sel, n.effects, opts, bps, n.type, n));
  if (n.style?.selectionColor !== undefined) out.push(`${sel}::selection,${sel} ::selection{background-color:${color(n.style.selectionColor)}}`);
  // Wide → narrow, then big screens: each breakpoint's automatic grid columns, then its own overrides.
  const auto = autoColumnRules(n, sel, bps);
  for (const bp of bps.list) {
    const a = auto.get(bp.id);
    if (a) out.push(a);
    const o = n.responsive?.[bp.id];
    if (!o || !hasKeys(o)) continue;
    const decl = withVars(declarations(with3d(n, bp.id, o, bps), { ...opts, fx, range: bps.range }), vars);
    if (decl.length) out.push(`@media ${mediaOf(bp)}{${sel}{${decl.join(";")}}}`);
  }
  out.push(...spanRules(n, sel, bps));
  out.push(...hiddenRules(n, sel, opts, bps));
  // Layer CSS rules (v0.9b): any selector off this layer, last so they can override everything above.
  for (const r of n.rules ?? []) { const css = ruleCss(r, sel); if (css) out.push(css); }
  return out.join("\n");
}

/** Visibility uses non-overlapping width bands, so "hidden on tablet, shown on phone" needs no un-hide rule. */
function hiddenRules(n: Pick<Node, "style" | "responsive">, sel: string, opts: { editing?: boolean }, bps: BpCtx): string[] {
  const hide = opts.editing ? "opacity:.28;outline:1.5px dashed rgba(142,142,147,.8);outline-offset:-1.5px" : "display:none";
  const flags = bps.bands.map((b) => {
    let h = n.style?.hidden === true;
    for (const c of cascadeOf(bps.project, b.id)) { const v = n.responsive?.[c.id]?.hidden; if (v !== undefined) h = v === true; }
    return { band: b, hidden: h };
  });
  if (flags.every((f) => f.hidden)) return [`${sel}{${hide}}`];
  return flags.filter((f) => f.hidden).map((f) => { const q = bandQuery(f.band); return q ? `@media ${q}{${sel}{${hide}}}` : `${sel}{${hide}}`; });
}

/** Grids collapse to 2 columns on tablet and 1 on phone unless columns are set for that device. */
function autoColumnRules(n: Node, sel: string, bps: BpCtx): Map<string, string> {
  const out = new Map<string, string>();
  const base = n.style?.columns;
  if (n.style?.gridMin) return out;
  for (const id of ["tablet", "phone"]) {
    const bp = bps.list.find((b) => b.id === id);
    if (!bp) continue;
    const before = bps.list[bps.list.indexOf(bp) - 1];
    // Named areas: kept on tablet, stacked one per row on phone (unless set there).
    if (n.responsive?.[id]?.gridAreas !== undefined) continue;
    const areasAbove = before && before.kind === "max" ? areasAt(n, before.id, bps.project) : n.style?.gridAreas;
    if (areasAbove?.trim()) {
      if (id === "phone" && areaColumns(areasAbove) > 1) out.set(id, `@media ${mediaOf(bp)}{${sel}{grid-template-columns:minmax(0, 1fr);grid-template-areas:${areasCss(stackAreas(areasAbove))}}}`);
      continue;
    }
    if (base === undefined || n.responsive?.[id]?.columns !== undefined) continue;
    const above = before && before.kind === "max" ? columnsAt(n, before.id, bps.project) : base;
    const want = id === "tablet" ? Math.min(above ?? base, 2) : 1;
    if ((above ?? base) > want) out.set(id, `@media ${mediaOf(bp)}{${sel}{grid-template-columns:${want === 1 ? "minmax(0, 1fr)" : `repeat(${want}, minmax(0, 1fr))`}}}`);
  }
  return out;
}

/** Spans only apply on the breakpoint they're set for (desktop spans would break a 1-column phone grid). */
function spanRules(n: Pick<Node, "style" | "responsive">, sel: string, bps: BpCtx): string[] {
  const out: string[] = [];
  for (const b of bps.bands) {
    const sp = spansAt(n, b.id, bps.project);
    const d = [sp.colSpan ? `grid-column:span ${sp.colSpan}` : "", sp.rowSpan ? `grid-row:span ${sp.rowSpan}` : ""].filter(Boolean).join(";");
    if (!d) continue;
    const q = bandQuery(b);
    out.push(q ? `@media ${q}{${sel}{${d}}}` : `${sel}{${d}}`);
  }
  return out;
}

const STATE_TRANSITION = `${TRANSITION_PROPS},border-radius,padding,gap,width,height`;

/**
 * Variant styles: `.c-<component>--<variant> .n-<node>` (root: `.c-…--….n-<root>`).
 * Interactive states hang off the component class: `.c-<component>:hover .n-<node>` (pressed = :active);
 * in the editor the state's class forces it on, so it can be previewed and styled.
 * Color props reset their variable on every root so nested copies fall back to their own master color.
 */
export function componentVariantCss(p: Project, opts: FxOpts = {}, vars = colorVarMap(p)): string {
  const out: string[] = [];
  for (const c of p.components ?? []) {
    const movers = new Set<string>();
    if (!opts.editing) { const st = [c.root]; while (st.length) { const x = st.pop()!; if (movesWithFx(x.effects)) movers.add(x.id); st.push(...(x.children ?? [])); } }
    const base = componentClass(c.id);
    const resets = c.props.filter((x) => x.type === "color").map((x) => `${cpVar(c.id, x.key)}:initial`);
    if (resets.length) out.push(`.${base}{${resets.join(";")}}`);
    const containers = c.variants.filter((x) => x.state === "container" && Number(x.maxWidth) > 0).sort((a, b) => Number(b.maxWidth) - Number(a.maxWidth));
    // Container sizes: the component's own width decides (a box can't query itself, so they restyle what's inside).
    if (containers.length) out.push(`.${base}{container-type:inline-size;container-name:${cqName(c.id)}}`);
    // Copies animate between variants (picked, switched by actions, or interactive states) unless the component snaps.
    if (c.variantMotion !== "off" && c.variants.some((v) => v.state !== "container" && Object.keys(v.styles).length)) {
      out.push(`.${base},.${base} *{transition-property:${STATE_TRANSITION};transition-duration:${c.transition ?? 200}ms;transition-timing-function:${easingCss(c.easing)}}`);
      // A variant's own transition: CSS uses the destination's timing, so it shapes the change into that variant.
      for (const v of c.variants) {
        if (!v.transition || v.state === "container") continue;
        const decl = [v.transition.duration != null ? `transition-duration:${v.transition.duration}ms` : "", v.transition.easing ? `transition-timing-function:${easingCss(v.transition.easing)}` : ""].filter(Boolean);
        if (!decl.length) continue;
        const vc = variantClass(c.id, v.id);
        const hosts = !v.state ? [`.${vc}`] : [...STATE_HOSTS[v.state](`.${base}`), ...(opts.editing ? [`.${vc}`] : [])];
        out.push(`${hosts.flatMap((h) => [h, `${h} *`]).join(",")}{${decl.join(";")}}`);
      }
    }
    const ordered = [...c.variants.filter((x) => !x.state), ...containers, ...(["active", "hover", "pressed", "disabled"] as const).flatMap((st) => c.variants.filter((x) => x.state === st))];
    for (const v of ordered) {
      const vc = variantClass(c.id, v.id);
      const hosts = !v.state ? [`.${vc}`]
        : v.state === "container" ? []
        : [...STATE_HOSTS[v.state](`.${base}`), ...(opts.editing ? [`.${vc}`] : [])];
      for (const [nid, st] of Object.entries(v.styles)) {
        const decl = withVars(declarations(st, { ...opts, fx: movers.has(nid), range: fluidRange(p.theme) }), vars.get(nid));
        if (st.hidden) decl.push(opts.editing ? "opacity:.28" : "display:none");
        if (!decl.length) continue;
        const cls = `n-${nid.replace(/[^A-Za-z0-9_-]/g, "")}`;
        if (v.state === "container") {
          if (nid === c.root.id) continue;
          out.push(`@container ${cqName(c.id)} (max-width:${Number(v.maxWidth)}px){.${base} .${cls}{${decl.join(";")}}}`);
          if (opts.editing) out.push(`.${vc} .${cls}{${decl.join(";")}}`);
          continue;
        }
        out.push(`${hosts.map((h) => (nid === c.root.id ? `${h}.${cls}` : `${h} .${cls}`)).join(",")}{${decl.join(";")}}`);
      }
    }
  }
  return out.join("\n");
}

/** Selectors that switch an interactive state on for a component root. */
const STATE_HOSTS: Record<"hover" | "pressed" | "active" | "disabled", (b: string) => string[]> = {
  hover: (b) => [`${b}:hover`],
  pressed: (b) => [`${b}:active`],
  active: (b) => [`${b}[data-active="true"]`, `${b}[aria-current="page"]`, `${b}:has([aria-current="page"])`],
  disabled: (b) => [`${b}[aria-disabled="true"]`, `${b}:disabled`],
};
export const cqName = (componentId: string) => `cq-${componentId.replace(/[^A-Za-z0-9_-]/g, "")}`;

/** Reusable style classes: emitted before per-layer rules, in project order (later classes win ties). */
export function classCss(p: Project, opts: { editing?: boolean } = {}, bps: BpCtx = bpCtx(p)): string {
  const out: string[] = [];
  for (const c of p.styles ?? []) {
    const sel = `.s-${c.id.replace(/[^A-Za-z0-9_-]/g, "")}`;
    const base = declarations(c.style ?? {}, { ...opts, range: bps.range });
    if (base.length) out.push(`${sel}{${base.join(";")}}`);
    for (const bp of bps.list) {
      const o = c.responsive?.[bp.id];
      if (!o || !hasKeys(o)) continue;
      const decl = declarations(o, { ...opts, range: bps.range });
      if (decl.length) out.push(`@media ${mediaOf(bp)}{${sel}{${decl.join(";")}}}`);
    }
    out.push(...spanRules({ style: c.style, responsive: c.responsive }, sel, bps));
  }
  return out.join("\n");
}

export function projectNodeCss(p: Project, opts: FxOpts = {}): string {
  const bps = bpCtx(p);
  const master: string[] = [classCss(p, opts, bps)];
  const rules: string[] = [];
  const vars = colorVarMap(p);
  // Masters first so instance + page rules win ties.
  for (const { node, pageId } of walkProject(p)) {
    const inMaster = pageId.startsWith("cmp:");
    const r = nodeRules(node, opts, inMaster ? vars.get(node.id) : undefined, bps);
    if (r) (inMaster ? master : rules).push(r);
  }
  return [...master, componentVariantCss(p, opts, vars), ...rules, motionCss(p, opts)].filter(Boolean).join("\n");
}

/** Attributes that switch on runtime effects (read by the motion runtime). `targets`: layers a Play animation step points at. */
export function effectAttrs(n: Node, targets?: ReadonlySet<string>, project?: Pick<Project, "breakpoints" | "motion"> | null): Record<string, string> {
  const a = fxAttrs(n, n.effects, project);
  if (targets?.has(n.id)) a["data-mid"] = n.id;
  // v1.0e: per-breakpoint effects. The runtime swaps the attributes when the width crosses a breakpoint.
  if (hasResponsiveFx(n)) {
    const bands: [string, Record<string, string>][] = [];
    const base = JSON.stringify(a);
    for (const band of bandsOf(project)) {
      const q = bandQuery(band);
      if (!q) continue;
      const at = fxAttrs(n, effectsAt(n, band.id, project), project);
      if (targets?.has(n.id)) at["data-mid"] = n.id;
      if (JSON.stringify(at) !== base) bands.push([q, at]);
    }
    if (bands.length) a["data-fx-bp"] = encodeURIComponent(JSON.stringify(bands));
    // Split text + scenes are structural: render them when any breakpoint uses them.
    const u = effectsUnion(n);
    if (u.appear?.split && SPLIT_TYPES.has(n.type) && !a["data-stagger"]) a["data-split"] = "1";
  }
  return a;
}

function fxAttrs(n: Node, e: Effects | undefined, project?: Pick<Project, "motion"> | null): Record<string, string> {
  const a: Record<string, string> = {};
  const clean = (v: string) => v.replace(/["\\\r\n{}<>]/g, "").slice(0, 60);
  if (e?.appear || e?.stagger) {
    const sg = e.stagger ? (staggerCount(n) - 1) * Math.max(0, e.stagger.gap ?? 80) + Math.max(0, e.stagger.duration ?? animationById(project, e.stagger.animation || DEFAULT_STAGGER)?.duration ?? 700) : 0;
    a["data-appear"] = String(Math.max(appearTotal(e.appear), sg));
    if (e.appear?.split && SPLIT_TYPES.has(n.type)) a["data-stagger"] = String(Math.max(0, Math.round(e.appear.stagger ?? 40)));
    if (e.appear?.repeat || e.appear?.exit) a["data-appear-repeat"] = "1";
    if (e.appear?.threshold !== undefined) a["data-appear-at"] = String(Math.min(1, Math.max(0, Number(e.appear.threshold) || 0)));
    if (e.appear?.trigger === "load") a["data-appear-load"] = "1";
  }
  if (e?.parallax) a["data-parallax"] = String(e.parallax);
  if (e?.scroll) a["data-scroll"] = scrollSpec(e.scroll);
  if (e?.scene && n.children) a["data-scene"] = String(Math.max(0.5, Number(e.scene.length) || 1));
  if (e?.pointer) a["data-pointer"] = pointerSpec(e.pointer);
  if (e?.drag) a["data-drag"] = dragSpec(e.drag);
  if (e?.cursor?.hide) a["data-cursor-hide"] = "1";
  else {
    if (e?.cursor?.label?.trim()) a["data-cursor-label"] = clean(e.cursor.label.trim());
    if (e?.cursor?.scale) a["data-cursor-scale"] = String(e.cursor.scale);
  }
  // v1.0e
  if (e?.layout) a["data-layout"] = `${Math.max(50, Math.round(e.layout.duration || 400))}|${easingCss(e.layout.easing)}`.replace(/"/g, "");
  for (const [r, k] of [[e?.enter, "data-enter"], [e?.exit, "data-exit"]] as const) {
    const an = r && animationById(project, r.animation);
    if (r && an) a[k] = String(Math.max(1, Math.round(r.duration ?? an.duration)) + Math.max(0, Math.round(r.delay ?? 0)));
  }
  if (e && fxAnimations(e).some((r) => drawsLines(animationById(project, r)))) a["data-draw"] = "1";
  return a;
}
const targetCache = new WeakMap<Project, Set<string>>();
/** Layers some Play animation step targets (cached per project version). */
export function motionTargets(p: Project): Set<string> {
  let t = targetCache.get(p);
  if (!t) {
    // Play animation targets + layers a "Control a layer" step points at (both found by data-mid).
    t = new Set(motionUsage(p).targets);
    for (const a of p.logic.actions) for (const s of walkSteps(a.steps)) if (s.kind === "element" && s.target) t.add(s.target);
    targetCache.set(p, t);
  }
  return t;
}

/** Tiny runtime for appear-on-scroll + parallax. Same code runs in the canvas preview and the exported app. */
export const EFFECTS_RUNTIME = `
export function startEffects(doc: Document = document): () => void {
  const win = doc.defaultView ?? window;
  const io = new win.IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      const el = e.target as HTMLElement;
      io.unobserve(el);
      el.classList.add("is-in");
      const total = Number(el.dataset.appear || 800) + 60;
      win.setTimeout(() => { el.removeAttribute("data-appear"); el.classList.remove("is-in"); }, total);
    }
  }, { threshold: 0.12, rootMargin: "0px 0px -6% 0px" });
  const seen = new WeakSet<Element>();
  const scan = () => doc.querySelectorAll("[data-appear]").forEach((el) => { if (!seen.has(el)) { seen.add(el); io.observe(el); } });
  const parallax = () => {
    const vh = win.innerHeight;
    doc.querySelectorAll<HTMLElement>("[data-parallax]").forEach((el) => {
      const r = el.getBoundingClientRect();
      const speed = Number(el.dataset.parallax || 0);
      el.style.setProperty("--nb-py", ((r.top + r.height / 2 - vh / 2) * -speed).toFixed(1) + "px");
    });
  };
  const mo = new win.MutationObserver(() => { scan(); parallax(); });
  mo.observe(doc.body, { childList: true, subtree: true });
  win.addEventListener("scroll", parallax, { passive: true });
  win.addEventListener("resize", parallax);
  scan(); parallax();
  return () => { io.disconnect(); mo.disconnect(); win.removeEventListener("scroll", parallax); win.removeEventListener("resize", parallax); };
}
`;
