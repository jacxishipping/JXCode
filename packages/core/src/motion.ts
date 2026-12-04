import type {
  AppearPreset, CursorSettings, DragFx, Easing, Effects, EasingPreset, Keyframe, LoopFx, LoopPreset, MotionAnimation, MotionSettings, MotionValues,
  Node, PageTransition, PageTransitionPreset, PointerFx, Project, ScrollFx, SpringEasing, Step, StyleTokens,
} from "./types.ts";
import type { Issue } from "./validate.ts";
import { newId, walkProject } from "./walk.ts";
import { catalogAnimation, isCatalogRef } from "./motion-catalog.ts";

// ======================================================================= easing

export const EASING_PRESETS: { value: EasingPreset; label: string }[] = [
  { value: "smooth", label: "Smooth" }, { value: "snappy", label: "Snappy" }, { value: "ease", label: "Ease" },
  { value: "easeIn", label: "Ease in" }, { value: "easeOut", label: "Ease out" }, { value: "easeInOut", label: "Ease in + out" },
  { value: "back", label: "Overshoot" }, { value: "bounce", label: "Bounce" }, { value: "linear", label: "Linear" },
];
export const SPRING_PRESETS: { id: string; label: string; spring: SpringEasing }[] = [
  { id: "gentle", label: "Gentle", spring: { type: "spring", stiffness: 120, damping: 14 } },
  { id: "wobbly", label: "Wobbly", spring: { type: "spring", stiffness: 180, damping: 10 } },
  { id: "stiff", label: "Stiff", spring: { type: "spring", stiffness: 320, damping: 28 } },
  { id: "slow", label: "Slow", spring: { type: "spring", stiffness: 70, damping: 16 } },
];

const BEZIER: Record<Exclude<EasingPreset, "bounce">, string> = {
  linear: "linear", ease: "ease", easeIn: "cubic-bezier(.4,0,1,1)", easeOut: "cubic-bezier(0,0,.2,1)", easeInOut: "cubic-bezier(.4,0,.2,1)",
  smooth: "cubic-bezier(.2,.8,.2,1)", snappy: "cubic-bezier(.16,1,.3,1)", back: "cubic-bezier(.34,1.56,.64,1)",
};

const round = (v: number, d = 4) => Math.round(v * 10 ** d) / 10 ** d;

/** Position of a damped spring going 0 → 1 at time t (seconds). */
function springAt(sp: SpringEasing, t: number): number {
  const m = sp.mass ?? 1, k = Math.max(1, sp.stiffness), c = Math.max(0, sp.damping);
  const w0 = Math.sqrt(k / m), z = c / (2 * Math.sqrt(k * m));
  if (z < 1) { const wd = w0 * Math.sqrt(1 - z * z); return 1 - Math.exp(-z * w0 * t) * (Math.cos(wd * t) + ((z * w0) / wd) * Math.sin(wd * t)); }
  if (z === 1) return 1 - Math.exp(-w0 * t) * (1 + w0 * t);
  const r1 = -w0 * (z - Math.sqrt(z * z - 1)), r2 = -w0 * (z + Math.sqrt(z * z - 1));
  return 1 + (r2 * Math.exp(r1 * t) - r1 * Math.exp(r2 * t)) / (r1 - r2);
}

/** How long a spring takes to settle (ms), its natural duration. */
export function springDuration(sp: SpringEasing): number {
  const step = 1 / 120;
  let settled = 0;
  for (let t = 0; t < 10; t += step) {
    if (Math.abs(1 - springAt(sp, t)) > 0.002) settled = t;
  }
  return Math.max(150, Math.round((settled + step) * 1000));
}

/** A spring sampled into points (0..1, may overshoot), evenly spread over its natural duration. */
export function springPoints(sp: SpringEasing, n = 48): number[] {
  const T = springDuration(sp) / 1000;
  const pts: number[] = [];
  for (let i = 0; i <= n; i++) pts.push(i === n ? 1 : round(springAt(sp, (T * i) / n)));
  return pts;
}

function bounceAt(x: number): number {
  const n = 7.5625, d = 2.75;
  if (x < 1 / d) return n * x * x;
  if (x < 2 / d) return n * (x -= 1.5 / d) * x + 0.75;
  if (x < 2.5 / d) return n * (x -= 2.25 / d) * x + 0.9375;
  return n * (x -= 2.625 / d) * x + 0.984375;
}

/** CSS timing function for an easing: cubic-bezier for curves, linear(...) for springs + bounce. */
export function easingCss(e: Easing | undefined, fallback = BEZIER.smooth): string {
  if (!e) return fallback;
  if (typeof e === "string") {
    if (e === "bounce") return `linear(${Array.from({ length: 41 }, (_, i) => round(bounceAt(i / 40), 3)).join(", ")})`;
    return BEZIER[e] ?? fallback;
  }
  if (e.type === "bezier") return `cubic-bezier(${[e.x1, e.y1, e.x2, e.y2].map((v) => round(v, 3)).join(",")})`;
  return `linear(${springPoints(e).join(", ")})`;
}

/** Samples any easing for previews (curve drawings), t in 0..1. */
export function easingAt(e: Easing | undefined, t: number): number {
  const x = Math.min(1, Math.max(0, t));
  if (!e || typeof e === "string") {
    const pre = e ?? "smooth";
    if (pre === "bounce") return bounceAt(x);
    if (pre === "linear") return x;
    const m = /cubic-bezier\(([^)]+)\)/.exec(BEZIER[pre as Exclude<EasingPreset, "bounce">] ?? "")?.[1]?.split(",").map(Number);
    const [x1, y1, x2, y2] = m ?? (pre === "ease" ? [0.25, 0.1, 0.25, 1] : [0.2, 0.8, 0.2, 1]);
    return bezierAt(x1!, y1!, x2!, y2!, x);
  }
  if (e.type === "bezier") return bezierAt(e.x1, e.y1, e.x2, e.y2, x);
  return springAt(e, (springDuration(e) / 1000) * x);
}

function bezierAt(x1: number, y1: number, x2: number, y2: number, x: number): number {
  const cx = (t: number) => 3 * x1 * t * (1 - t) ** 2 + 3 * x2 * t * t * (1 - t) + t ** 3;
  const cy = (t: number) => 3 * y1 * t * (1 - t) ** 2 + 3 * y2 * t * t * (1 - t) + t ** 3;
  let lo = 0, hi = 1;
  for (let i = 0; i < 30; i++) { const mid = (lo + hi) / 2; if (cx(mid) < x) lo = mid; else hi = mid; }
  return cy((lo + hi) / 2);
}

export const easingLabel = (e: Easing | undefined): string => (!e ? "Smooth" : typeof e === "string" ? EASING_PRESETS.find((x) => x.value === e)?.label ?? e : e.type === "spring" ? `Spring ${e.stiffness}/${e.damping}` : "Custom curve");

// ======================================================================= keyframes

const VALUE_KEYS = ["opacity", "x", "y", "scale", "scaleX", "scaleY", "rotate", "rotateX", "rotateY", "skewX", "skewY", "blur", "radius", "background", "color",
  "xp", "yp", "z", "perspective", "brightness", "contrast", "saturate", "grayscale", "hue", "sepia", "invert",
  "letterSpacing", "wordSpacing", "draw", "weight", "clip", "shadow", "textShadow", "borderColor", "bgPos", "bgSize", "fill", "stroke", "width", "height"] as const;
/** Values that are free text / colors rather than numbers (no in-between maths, CSS interpolates them). */
const TEXT_KEYS = new Set(["background", "color", "clip", "shadow", "textShadow", "borderColor", "bgPos", "bgSize", "fill", "stroke", "width", "height"]);
type ValueKey = (typeof VALUE_KEYS)[number];
type NumKey = Exclude<ValueKey, "background" | "color" | "clip" | "shadow" | "textShadow" | "borderColor" | "bgPos" | "bgSize" | "fill" | "stroke" | "width" | "height">;
export const isTextValue = (k: string) => TEXT_KEYS.has(k);

export const MOTION_VALUE_LABELS: Record<ValueKey, { label: string; unit: string; min: number; max: number; step: number; rest: number | string; group?: string; placeholder?: string }> = {
  opacity: { label: "Opacity", unit: "", min: 0, max: 1, step: 0.01, rest: 1 },
  x: { label: "Move X", unit: "px", min: -600, max: 600, step: 1, rest: 0 },
  y: { label: "Move Y", unit: "px", min: -600, max: 600, step: 1, rest: 0 },
  scale: { label: "Scale", unit: "×", min: 0, max: 3, step: 0.01, rest: 1 },
  scaleX: { label: "Scale X", unit: "×", min: 0, max: 3, step: 0.01, rest: 1 },
  scaleY: { label: "Scale Y", unit: "×", min: 0, max: 3, step: 0.01, rest: 1 },
  rotate: { label: "Rotate", unit: "°", min: -720, max: 720, step: 1, rest: 0 },
  rotateX: { label: "Rotate X (3D)", unit: "°", min: -180, max: 180, step: 1, rest: 0 },
  rotateY: { label: "Rotate Y (3D)", unit: "°", min: -180, max: 180, step: 1, rest: 0 },
  skewX: { label: "Skew X", unit: "°", min: -60, max: 60, step: 1, rest: 0 },
  skewY: { label: "Skew Y", unit: "°", min: -60, max: 60, step: 1, rest: 0 },
  blur: { label: "Blur", unit: "px", min: 0, max: 60, step: 1, rest: 0 },
  radius: { label: "Corner radius", unit: "px", min: 0, max: 400, step: 1, rest: 0 },
  background: { label: "Background", unit: "", min: 0, max: 0, step: 0, rest: "" },
  color: { label: "Text color", unit: "", min: 0, max: 0, step: 0, rest: "" },
  xp: { label: "Move X (% of own width)", unit: "%", min: -200, max: 200, step: 1, rest: 0, group: "Move" },
  yp: { label: "Move Y (% of own height)", unit: "%", min: -200, max: 200, step: 1, rest: 0, group: "Move" },
  z: { label: "Move Z (depth)", unit: "px", min: -2000, max: 2000, step: 1, rest: 0, group: "3D" },
  perspective: { label: "Perspective", unit: "px", min: 100, max: 4000, step: 10, rest: 100000, group: "3D" },
  brightness: { label: "Brightness", unit: "%", min: 0, max: 400, step: 1, rest: 100, group: "Filters" },
  contrast: { label: "Contrast", unit: "%", min: 0, max: 400, step: 1, rest: 100, group: "Filters" },
  saturate: { label: "Saturation", unit: "%", min: 0, max: 400, step: 1, rest: 100, group: "Filters" },
  grayscale: { label: "Grayscale", unit: "%", min: 0, max: 100, step: 1, rest: 0, group: "Filters" },
  hue: { label: "Hue shift", unit: "°", min: -360, max: 360, step: 1, rest: 0, group: "Filters" },
  sepia: { label: "Sepia", unit: "%", min: 0, max: 100, step: 1, rest: 0, group: "Filters" },
  invert: { label: "Invert", unit: "%", min: 0, max: 100, step: 1, rest: 0, group: "Filters" },
  letterSpacing: { label: "Letter spacing", unit: "px", min: -40, max: 80, step: 0.5, rest: 0, group: "Text" },
  wordSpacing: { label: "Word spacing", unit: "px", min: -20, max: 80, step: 0.5, rest: 0, group: "Text" },
  draw: { label: "Line drawn (SVG)", unit: "", min: 0, max: 1, step: 0.01, rest: 1, group: "SVG" },
  weight: { label: "Font weight", unit: "", min: 100, max: 1000, step: 1, rest: 400, group: "Text" },
  clip: { label: "Clip shape", unit: "", min: 0, max: 0, step: 0, rest: "", group: "Shape", placeholder: "inset(0 100% 0 0) · circle(0% at 50% 50%)" },
  shadow: { label: "Shadow", unit: "", min: 0, max: 0, step: 0, rest: "", group: "Look", placeholder: "0 20px 40px rgba(0,0,0,.3)" },
  textShadow: { label: "Text shadow", unit: "", min: 0, max: 0, step: 0, rest: "", group: "Text", placeholder: "0 0 18px currentColor" },
  borderColor: { label: "Border color", unit: "", min: 0, max: 0, step: 0, rest: "", group: "Look" },
  bgPos: { label: "Background position", unit: "", min: 0, max: 0, step: 0, rest: "", group: "Look", placeholder: "0% 50%" },
  bgSize: { label: "Background size", unit: "", min: 0, max: 0, step: 0, rest: "", group: "Look", placeholder: "200% 200%" },
  fill: { label: "Fill (SVG)", unit: "", min: 0, max: 0, step: 0, rest: "", group: "SVG" },
  stroke: { label: "Stroke (SVG)", unit: "", min: 0, max: 0, step: 0, rest: "", group: "SVG" },
  width: { label: "Width", unit: "", min: 0, max: 0, step: 0, rest: "", group: "Size", placeholder: "120px · 50%" },
  height: { label: "Height", unit: "", min: 0, max: 0, step: 0, rest: "", group: "Size", placeholder: "120px · 50%" },
};
export const MOTION_KEYS = VALUE_KEYS;
const NUM_KEYS = VALUE_KEYS.filter((k) => !TEXT_KEYS.has(k)) as NumKey[];
const FILTERS: [NumKey, (v: number) => string][] = [
  ["blur", (v) => `blur(${v}px)`], ["brightness", (v) => `brightness(${v}%)`], ["contrast", (v) => `contrast(${v}%)`], ["saturate", (v) => `saturate(${v}%)`],
  ["grayscale", (v) => `grayscale(${v}%)`], ["sepia", (v) => `sepia(${v}%)`], ["hue", (v) => `hue-rotate(${v}deg)`], ["invert", (v) => `invert(${v}%)`],
];
const FILTER_KEYS = FILTERS.map(([k]) => k);

/** A value at `at` from the keyframes that set it (linear between neighbours). */
function numAt(kfs: Keyframe[], key: NumKey, at: number): number | undefined {
  let prev: Keyframe | undefined, next: Keyframe | undefined;
  for (const k of kfs) {
    if (k[key] === undefined) continue;
    if (k.at <= at) prev = k;
    if (k.at >= at && !next) next = k;
  }
  if (!prev && !next) return undefined;
  // Like CSS: before the first / after the last keyframe that sets it, a value eases from / back to its resting value.
  const rest = Number(MOTION_VALUE_LABELS[key].rest);
  const p0 = prev ? { at: prev.at, v: prev[key]! } : { at: 0, v: rest };
  const n0 = next ? { at: next.at, v: next[key]! } : { at: 100, v: rest };
  return n0.at === p0.at ? p0.v : p0.v + ((n0.v - p0.v) * (at - p0.at)) / (n0.at - p0.at);
}

/** Movement that loops write as --lp-* variables (so it stacks with hover, scroll + pointer moves). */
export const LOOP_VARS: Partial<Record<NumKey, { v: string; unit: string }>> = {
  x: { v: "--lp-x", unit: "px" }, y: { v: "--lp-y", unit: "px" },
  scale: { v: "--lp-s", unit: "" }, scaleX: { v: "--lp-sx", unit: "" }, scaleY: { v: "--lp-sy", unit: "" },
  rotate: { v: "--lp-r", unit: "deg" }, rotateX: { v: "--lp-rx", unit: "deg" }, rotateY: { v: "--lp-ry", unit: "deg" },
  skewX: { v: "--lp-kx", unit: "deg" }, skewY: { v: "--lp-ky", unit: "deg" },
  xp: { v: "--lp-xp", unit: "%" }, yp: { v: "--lp-yp", unit: "%" }, z: { v: "--lp-z", unit: "px" }, perspective: { v: "--lp-pe", unit: "px" },
};

/**
 * CSS declarations for one keyframe, filling partner values (x with y, scaleX with scaleY, every filter…) so each
 * property animates on its own. `loop`: movement goes through --lp-* variables instead of translate / scale / rotate.
 */
function keyframeDecls(kfs: Keyframe[], k: Keyframe, color: (v: string) => string, loop = false, origin?: string): string[] {
  const d: string[] = [];
  const any = (keys: NumKey[]) => keys.some((x) => kfs.some((f) => f[x] !== undefined));
  const has = (keys: NumKey[]) => keys.some((x) => k[x] !== undefined);
  const v = (key: NumKey, rest: number) => round(numAt(kfs, key, k.at) ?? rest, 3);
  if (k.opacity !== undefined) d.push(`opacity:${round(k.opacity, 3)}`);
  if (loop) {
    for (const [key, m] of Object.entries(LOOP_VARS) as [NumKey, { v: string; unit: string }][]) if (k[key] !== undefined) d.push(`${m.v}:${round(k[key]!, 3)}${m.unit}`);
  } else {
    if (has(["x", "y", "xp", "yp", "z"])) {
      const ax = (px: NumKey, pc: NumKey) => {
        const a = any([px]) ? v(px, 0) : 0, b = any([pc]) ? v(pc, 0) : undefined;
        return b === undefined ? `${a}px` : a ? `calc(${a}px + ${b}%)` : `${b}%`;
      };
      d.push(`translate:${ax("x", "xp")} ${ax("y", "yp")}${any(["z"]) ? ` ${v("z", 0)}px` : ""}`);
    }
    if (has(["scale", "scaleX", "scaleY"])) {
      if (any(["scaleX", "scaleY"])) { const s = v("scale", 1); d.push(`scale:${round((numAt(kfs, "scaleX", k.at) ?? 1) * s, 3)} ${round((numAt(kfs, "scaleY", k.at) ?? 1) * s, 3)}`); }
      else d.push(`scale:${v("scale", 1)}`);
    }
    if (k.rotate !== undefined) d.push(`rotate:${round(k.rotate, 2)}deg`);
    if (has(["rotateX", "rotateY", "skewX", "skewY", "perspective"])) {
      const t: string[] = [];
      if (any(["perspective"])) t.push(`perspective(${v("perspective", 100000)}px)`);
      if (any(["rotateX"])) t.push(`rotateX(${v("rotateX", 0)}deg)`);
      if (any(["rotateY"])) t.push(`rotateY(${v("rotateY", 0)}deg)`);
      if (any(["skewX", "skewY"])) t.push(`skew(${v("skewX", 0)}deg,${v("skewY", 0)}deg)`);
      if (t.length) d.push(`transform:${t.join(" ")}`);
    }
  }
  if (has(FILTER_KEYS)) {
    const used = FILTERS.filter(([key]) => any([key]));
    // Blur alone keeps its own exact value (unchanged output for older projects).
    d.push(`filter:${used.length === 1 && used[0]![0] === "blur" ? `blur(${round(k.blur ?? v("blur", 0), 2)}px)` : used.map(([key, f]) => f(v(key, Number(MOTION_VALUE_LABELS[key].rest)))).join(" ")}`);
  }
  if (k.radius !== undefined) d.push(`border-radius:${round(k.radius, 2)}px`);
  if (k.background) d.push(`background-color:${color(k.background)}`);
  if (k.color) d.push(`color:${color(k.color)}`);
  if (k.letterSpacing !== undefined) d.push(`letter-spacing:${round(k.letterSpacing, 2)}px`);
  if (k.wordSpacing !== undefined) d.push(`word-spacing:${round(k.wordSpacing, 2)}px`);
  if (k.weight !== undefined) d.push(`font-weight:${Math.round(k.weight)}`);
  if (k.draw !== undefined) d.push(`stroke-dasharray:1`, `stroke-dashoffset:${round(1 - Math.min(1, Math.max(0, k.draw)), 4)}`);
  const txt = (x: string) => x.replace(/[;{}<>]/g, "");
  if (k.clip) d.push(`clip-path:${txt(k.clip)}`);
  if (k.shadow) d.push(`box-shadow:${color(txt(k.shadow))}`);
  if (k.textShadow) d.push(`text-shadow:${color(txt(k.textShadow))}`);
  if (k.borderColor) d.push(`border-color:${color(k.borderColor)}`);
  if (k.bgPos) d.push(`background-position:${txt(k.bgPos)}`);
  if (k.bgSize) d.push(`background-size:${txt(k.bgSize)}`);
  if (k.fill) d.push(`fill:${color(k.fill)}`);
  if (k.stroke) d.push(`stroke:${color(k.stroke)}`);
  if (k.width) d.push(`width:${txt(k.width)}`);
  if (k.height) d.push(`height:${txt(k.height)}`);
  if (origin) d.push(`transform-origin:${txt(origin)}`);
  if (k.easing) d.push(`animation-timing-function:${easingCss(k.easing)}`);
  return d;
}
/** Does this animation draw SVG lines (needs pathLength on the shapes inside)? */
export const drawsLines = (a: Pick<MotionAnimation, "keyframes"> | undefined) => !!a?.keyframes.some((k) => k.draw !== undefined);

const safe = (id: string) => id.replace(/[^a-zA-Z0-9_-]/g, "");
export const animationName = (id: string) => `nb-a-${safe(id)}`;
export const loopName = (preset: string) => `nb-loop-${safe(preset)}`;

export function sortedKeyframes(a: Pick<MotionAnimation, "keyframes">): Keyframe[] {
  return [...a.keyframes].sort((x, y) => x.at - y.at);
}

/**
 * The last keyframe's "back to normal" values (opacity 1, no offset / scale / turn / blur) are left out, so the layer
 * lands on its own style: a heading at 80% opacity fades up to 80%, instead of to 100% and then snapping back.
 */
const IDENTITY = new Set(["opacity:1", "translate:0px 0px", "translate:0px 0px 0px", "scale:1", "scale:1 1", "rotate:0deg", "filter:blur(0px)"]);
function landing(kfs: Keyframe[], k: Keyframe, decls: string[]): string[] {
  return k === kfs[kfs.length - 1] && k.at >= 100 && kfs.length > 1 ? decls.filter((d) => !IDENTITY.has(d)) : decls;
}
/** @keyframes block for an animation. */
export function keyframesCss(a: Pick<MotionAnimation, "keyframes"> & { origin?: string }, name: string, color: (v: string) => string = (v) => v): string {
  const kfs = sortedKeyframes(a);
  // A frame left with nothing to say is dropped (CSS then runs to the layer's own style, same as an empty frame).
  return `@keyframes ${name}{${kfs.map((k) => [k, landing(kfs, k, keyframeDecls(kfs, k, color, false, a.origin))] as const).filter(([, d]) => d.length).map(([k, d]) => `${round(Math.min(100, Math.max(0, k.at)), 2)}%{${d.join(";")}}`).join("")}}`;
}

/** The `animation` shorthand value. */
export function animationValue(a: Pick<MotionAnimation, "duration" | "delay" | "easing" | "iterations" | "direction">, name: string, over: { duration?: number; delay?: number; iterations?: number | "infinite"; fill?: string } = {}): string {
  const it = over.iterations ?? a.iterations ?? 1;
  return `${name} ${Math.max(1, Math.round(over.duration ?? a.duration))}ms ${easingCss(a.easing)} ${Math.round(over.delay ?? a.delay ?? 0)}ms ${it === "infinite" ? "infinite" : Math.max(1, it)} ${a.direction ?? "normal"} ${over.fill ?? "both"}`;
}

/** Keyframes for the Web Animations API (Play animation step). */
export function webKeyframes(a: Pick<MotionAnimation, "keyframes"> & { origin?: string }, color: (v: string) => string = (v) => v): Record<string, string | number>[] {
  const kfs = sortedKeyframes(a);
  return kfs.map((k) => {
    const o: Record<string, string | number> = { offset: Math.min(1, Math.max(0, k.at / 100)) };
    for (const decl of landing(kfs, k, keyframeDecls(kfs, { ...k, easing: undefined }, color, false, a.origin))) {
      const i = decl.indexOf(":");
      const prop = decl.slice(0, i).replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
      o[prop === "filter" ? "filter" : prop] = decl.slice(i + 1);
    }
    if (k.easing) o.easing = easingCss(k.easing);
    return o;
  });
}

// ======================================================================= loops

export const LOOP_PRESETS: Record<Exclude<LoopPreset, "custom">, { label: string; duration: number; easing: Easing; direction?: "normal" | "alternate"; keyframes: Keyframe[] }> = {
  pulse: { label: "Pulse", duration: 1600, easing: "easeInOut", keyframes: [{ at: 0, scale: 1 }, { at: 50, scale: 1.06 }, { at: 100, scale: 1 }] },
  float: { label: "Float", duration: 3200, easing: "easeInOut", keyframes: [{ at: 0, y: 0 }, { at: 50, y: -12 }, { at: 100, y: 0 }] },
  spin: { label: "Spin", duration: 2400, easing: "linear", keyframes: [{ at: 0, rotate: 0 }, { at: 100, rotate: 360 }] },
  bounce: { label: "Bounce", duration: 1400, easing: "easeOut", keyframes: [{ at: 0, y: 0 }, { at: 28, y: -18 }, { at: 50, y: 0 }, { at: 64, y: -7 }, { at: 78, y: 0 }, { at: 100, y: 0 }] },
  wiggle: { label: "Wiggle", duration: 1000, easing: "easeInOut", keyframes: [{ at: 0, rotate: 0 }, { at: 20, rotate: -6 }, { at: 40, rotate: 6 }, { at: 60, rotate: -3 }, { at: 80, rotate: 2 }, { at: 100, rotate: 0 }] },
  breathe: { label: "Breathe", duration: 3600, easing: "easeInOut", keyframes: [{ at: 0, opacity: 1, scale: 1 }, { at: 50, opacity: 0.72, scale: 0.97 }, { at: 100, opacity: 1, scale: 1 }] },
  shake: { label: "Shake", duration: 800, easing: "easeInOut", keyframes: [{ at: 0, x: 0 }, { at: 20, x: -8 }, { at: 40, x: 8 }, { at: 60, x: -5 }, { at: 80, x: 4 }, { at: 100, x: 0 }] },
  swing: { label: "Swing", duration: 2200, easing: "easeInOut", keyframes: [{ at: 0, rotate: -8 }, { at: 50, rotate: 8 }, { at: 100, rotate: -8 }] },
};
export const LOOP_OPTIONS: { value: LoopPreset; label: string }[] = [...(Object.keys(LOOP_PRESETS) as Exclude<LoopPreset, "custom">[]).map((k) => ({ value: k as LoopPreset, label: LOOP_PRESETS[k].label })), { value: "custom", label: "Custom animation…" }];

/** What a loop effect plays: its CSS name + the animation behind it. */
export function loopTarget(p: Project, fx: LoopFx): { name: string; anim: Pick<MotionAnimation, "keyframes" | "duration" | "easing" | "direction"> } | undefined {
  if (fx.preset === "custom") {
    const a = animationById(p, fx.animation);
    return a ? { name: animationName(a.id), anim: a } : undefined;
  }
  const pre = LOOP_PRESETS[fx.preset];
  return pre ? { name: loopName(fx.preset), anim: { keyframes: pre.keyframes, duration: pre.duration, easing: fx.easing ?? pre.easing, direction: pre.direction } } : undefined;
}

// ======================================================================= library

export const motionOf = (p: Pick<Project, "motion">): MotionSettings => p.motion ?? { animations: [] };
/** A library animation, or a catalog one ("cat:<id>"). */
export const animationById = (p: Pick<Project, "motion"> | null | undefined, id: string | undefined): MotionAnimation | undefined =>
  !id ? undefined : isCatalogRef(id) ? catalogAnimation(id) : (p?.motion?.animations ?? []).find((a) => a.id === id);
const withMotion = (p: Project, m: MotionSettings): Project => ({ ...p, version: p.version + 1, motion: m });

export const ANIMATION_TEMPLATES: { id: string; name: string; duration: number; easing: Easing; keyframes: Keyframe[] }[] = [
  { id: "fadeUp", name: "Fade up", duration: 700, easing: "smooth", keyframes: [{ at: 0, opacity: 0, y: 28 }, { at: 100, opacity: 1, y: 0 }] },
  { id: "popIn", name: "Pop in", duration: 600, easing: { type: "spring", stiffness: 220, damping: 14 }, keyframes: [{ at: 0, opacity: 0, scale: 0.6 }, { at: 100, opacity: 1, scale: 1 }] },
  { id: "slideLeft", name: "Slide in from left", duration: 700, easing: "snappy", keyframes: [{ at: 0, opacity: 0, x: -80 }, { at: 100, opacity: 1, x: 0 }] },
  { id: "flipIn", name: "Flip in", duration: 900, easing: "smooth", keyframes: [{ at: 0, opacity: 0, rotateX: -80 }, { at: 100, opacity: 1, rotateX: 0 }] },
  { id: "blurIn", name: "Blur in", duration: 800, easing: "easeOut", keyframes: [{ at: 0, opacity: 0, blur: 16, scale: 1.04 }, { at: 100, opacity: 1, blur: 0, scale: 1 }] },
  { id: "swingIn", name: "Swing in", duration: 1000, easing: "back", keyframes: [{ at: 0, opacity: 0, rotate: -12, y: 20 }, { at: 100, opacity: 1, rotate: 0, y: 0 }] },
  { id: "attention", name: "Attention", duration: 900, easing: "easeInOut", keyframes: [{ at: 0, scale: 1 }, { at: 30, scale: 1.12, rotate: -4 }, { at: 60, scale: 1.05, rotate: 4 }, { at: 100, scale: 1, rotate: 0 }] },
];

export function addAnimation(p: Project, name: string, from?: Partial<Omit<MotionAnimation, "id">>): { project: Project; id: string } {
  const m = motionOf(p);
  const taken = new Set(m.animations.map((a) => a.name));
  let n = name.trim() || "Animation", i = 2;
  const base = n;
  while (taken.has(n)) n = `${base} ${i++}`;
  const id = newId("anim");
  const a: MotionAnimation = {
    id, name: n, duration: from?.duration ?? 700, delay: from?.delay, easing: from?.easing ?? "smooth",
    iterations: from?.iterations ?? 1, direction: from?.direction ?? "normal",
    keyframes: from?.keyframes?.map((k) => ({ ...k })) ?? [{ at: 0, opacity: 0, y: 24 }, { at: 100, opacity: 1, y: 0 }],
  };
  return { project: withMotion(p, { ...m, animations: [...m.animations, a] }), id };
}

export function updateAnimation(p: Project, id: string, patch: Partial<Omit<MotionAnimation, "id">>): Project {
  const m = motionOf(p);
  return withMotion(p, { ...m, animations: m.animations.map((a) => (a.id === id ? { ...a, ...patch, ...(patch.keyframes ? { keyframes: sortedKeyframes({ keyframes: patch.keyframes }) } : {}) } : a)) });
}

export function duplicateAnimation(p: Project, id: string): { project: Project; id: string } {
  const a = animationById(p, id);
  if (!a) return { project: p, id: "" };
  return addAnimation(p, `${a.name} copy`, a);
}

/** Removes an animation and every reference to it (custom appears fall back to their preset, custom loops are removed, steps keep an empty pick). */
export function removeAnimation(p: Project, id: string): Project {
  const m = motionOf(p);
  const fixNode = (n: Node): Node => {
    let e = n.effects;
    if (e?.appear?.animation === id) { const { animation: _a, ...rest } = e.appear; e = { ...e, appear: rest }; }
    if (e?.loop?.preset === "custom" && e.loop.animation === id) { const { loop: _l, ...rest } = e; e = rest; }
    for (const k of ["hoverAnimation", "pressAnimation", "focusAnimation", "exit", "enter"] as const) if (e?.[k]?.animation === id) { const c: Effects = { ...e }; delete c[k]; e = c; }
    if (e?.appear?.exit === id) { const { exit: _x, ...rest } = e.appear; e = { ...e, appear: rest }; }
    if (e?.scrollTimeline?.animation === id) { const { scrollTimeline: _t, ...rest } = e; e = rest; }
    if (e?.stagger?.animation === id) { const { animation: _s, ...rest } = e.stagger; e = { ...e, stagger: rest }; }
    const kids = n.children?.map(fixNode);
    return e === n.effects && (!kids || kids.every((c, i) => c === n.children![i])) ? n : { ...n, effects: e, ...(kids ? { children: kids } : {}) };
  };
  const fixSteps = (steps: Step[]): Step[] => steps.map((s) => {
    if (s.kind === "playAnimation" && s.animation === id) return { ...s, animation: "" };
    if (s.kind === "if") return { ...s, then: fixSteps(s.then), else: fixSteps(s.else) };
    if (s.kind === "repeat") return { ...s, steps: fixSteps(s.steps) };
    if ((s.kind === "apiRequest" || s.kind === "mcpTool" || s.kind === "checkout") && s.onError) return { ...s, onError: fixSteps(s.onError) };
    return s;
  });
  return {
    ...p, version: p.version + 1,
    motion: { ...m, animations: m.animations.filter((a) => a.id !== id) },
    pages: p.pages.map((pg) => ({ ...pg, root: fixNode(pg.root) })),
    components: p.components?.map((c) => ({ ...c, root: fixNode(c.root) })),
    logic: { ...p.logic, actions: p.logic.actions.map((a) => ({ ...a, steps: fixSteps(a.steps) })) },
  };
}

/** A new keyframe at `at`, starting from the values the animation has there. */
export function addKeyframe(p: Project, id: string, at: number): Project {
  const a = animationById(p, id);
  if (!a) return p;
  const kfs = sortedKeyframes(a);
  const k: Keyframe = { at: Math.min(100, Math.max(0, Math.round(at))) };
  for (const key of NUM_KEYS) {
    if (kfs.some((f) => f[key] !== undefined)) { const v = numAt(kfs, key, k.at); if (v !== undefined) k[key] = round(v, 2); }
  }
  return updateAnimation(p, id, { keyframes: [...kfs.filter((f) => f.at !== k.at), k] });
}

export function updateKeyframe(p: Project, id: string, index: number, patch: Partial<Keyframe>): Project {
  const a = animationById(p, id);
  if (!a) return p;
  const kfs = sortedKeyframes(a).map((k, i) => {
    if (i !== index) return k;
    const next: Keyframe = { ...k, ...patch };
    for (const key of Object.keys(patch) as (keyof Keyframe)[]) if (patch[key] === undefined) delete next[key];
    next.at = Math.min(100, Math.max(0, Math.round(next.at)));
    return next;
  });
  return updateAnimation(p, id, { keyframes: kfs });
}

export function removeKeyframe(p: Project, id: string, index: number): Project {
  const a = animationById(p, id);
  if (!a || a.keyframes.length <= 2) return p;
  return updateAnimation(p, id, { keyframes: sortedKeyframes(a).filter((_, i) => i !== index) });
}

export function animationUsage(p: Project, id: string): { layers: number; steps: number } {
  let layers = 0, steps = 0;
  for (const { node } of walkProject(p)) if (fxVariants(node).some((e) => fxAnimations(e).includes(id))) layers++;
  for (const s of allSteps(p)) if (s.kind === "playAnimation" && s.animation === id) steps++;
  return { layers, steps };
}

export function setPageTransition(p: Project, t: PageTransition | undefined): Project { return withMotion(p, { ...motionOf(p), pageTransition: t }); }
export function setCursor(p: Project, c: CursorSettings | undefined): Project { return withMotion(p, { ...motionOf(p), cursor: c }); }
export function setReducedMotion(p: Project, v: "respect" | "ignore"): Project { return withMotion(p, { ...motionOf(p), reducedMotion: v }); }

export const PAGE_TRANSITIONS: { value: PageTransition["preset"]; label: string; group?: string }[] = [
  { value: "none", label: "None" }, { value: "fade", label: "Fade" }, { value: "slide", label: "Slide" },
  { value: "slideUp", label: "Slide up" }, { value: "scale", label: "Zoom" }, { value: "blur", label: "Blur" },
  { value: "slideDown", label: "Slide down", group: "Moves" }, { value: "slideRight", label: "Slide right", group: "Moves" },
  { value: "push", label: "Push sideways", group: "Moves" }, { value: "pushUp", label: "Push up", group: "Moves" },
  { value: "zoomOut", label: "Zoom out", group: "Moves" }, { value: "rotate", label: "Rotate", group: "Moves" },
  { value: "wipe", label: "Wipe ←", group: "Reveals" }, { value: "wipeLeft", label: "Wipe →", group: "Reveals" }, { value: "wipeUp", label: "Wipe ↑", group: "Reveals" },
  { value: "wipeDown", label: "Wipe ↓", group: "Reveals" }, { value: "circle", label: "Circle", group: "Reveals" }, { value: "diamond", label: "Diamond", group: "Reveals" },
  { value: "curtain", label: "Curtain", group: "Reveals" }, { value: "blinds", label: "Diagonal", group: "Reveals" },
  { value: "flip", label: "Tilt (3D)", group: "3D" }, { value: "flipY", label: "Turn (3D)", group: "3D" }, { value: "cube", label: "Cube", group: "3D" },
  { value: "swing", label: "Swing down", group: "3D" }, { value: "fold", label: "Fold", group: "3D" },
  { value: "glitch", label: "Glitch", group: "Special" }, { value: "morph", label: "Morph shared layers", group: "Special" },
  { value: "custom", label: "Pick animations…", group: "Special" },
];
export const DEFAULT_CURSOR: CursorSettings = { kind: "dotRing", color: "#111111", size: 10, hoverScale: 3, hideNative: false };

// ======================================================================= scroll, pointer, drag

export const SCROLL_PRESETS: { id: string; label: string; fx: ScrollFx }[] = [
  { id: "fade", label: "Fade in", fx: { from: { opacity: 0 }, to: { opacity: 1 }, start: 100, end: 55 } },
  { id: "rise", label: "Rise", fx: { from: { opacity: 0, y: 80 }, to: { opacity: 1, y: 0 }, start: 100, end: 50 } },
  { id: "zoomIn", label: "Zoom in", fx: { from: { scale: 0.8, opacity: 0.4 }, to: { scale: 1, opacity: 1 }, start: 100, end: 45 } },
  { id: "zoomOut", label: "Zoom out", fx: { from: { scale: 1.18 }, to: { scale: 1 }, start: 100, end: 20 } },
  { id: "rotate", label: "Rotate in", fx: { from: { rotate: -10, opacity: 0 }, to: { rotate: 0, opacity: 1 }, start: 100, end: 50 } },
  { id: "drift", label: "Drift up", fx: { from: { y: 0 }, to: { y: -140 }, start: 100, end: 0 } },
  { id: "blur", label: "Blur in", fx: { from: { blur: 14, opacity: 0.3 }, to: { blur: 0, opacity: 1 }, start: 100, end: 50 } },
];
const SCROLL_KEYS: [keyof MotionValues, string][] = [["opacity", "o"], ["x", "x"], ["y", "y"], ["scale", "s"], ["rotate", "r"], ["blur", "b"]];
export const SCROLL_VALUE_KEYS = SCROLL_KEYS.map(([k]) => k);

/** Compact attribute form, e.g. "o0>1 y80>0 @100-50" (+ " ~" when it follows the scene). Parsed by the runtime. */
export function scrollSpec(fx: ScrollFx): string {
  const parts: string[] = [];
  for (const [k, c] of SCROLL_KEYS) {
    const a = fx.from[k], b = fx.to[k];
    if (a === undefined && b === undefined) continue;
    const rest = k === "opacity" || k === "scale" ? 1 : 0;
    parts.push(`${c}${round(Number(a ?? rest), 3)}>${round(Number(b ?? rest), 3)}`);
  }
  parts.push(`@${round(fx.start, 1)}-${round(fx.end, 1)}`);
  if (fx.source === "scene") parts.push("~");
  return parts.join(" ");
}
export function parseScrollSpec(spec: string): ScrollFx {
  const fx: ScrollFx = { from: {}, to: {}, start: 100, end: 50 };
  for (const t of spec.trim().split(/\s+/)) {
    if (t === "~") { fx.source = "scene"; continue; }
    const r = /^@(-?[\d.]+)-(-?[\d.]+)$/.exec(t);
    if (r) { fx.start = Number(r[1]); fx.end = Number(r[2]); continue; }
    const m = /^([oxysrb])(-?[\d.]+)>(-?[\d.]+)$/.exec(t);
    if (!m) continue;
    const key = SCROLL_KEYS.find(([, c]) => c === m[1])![0] as "opacity";
    fx.from[key] = Number(m[2]); fx.to[key] = Number(m[3]);
  }
  return fx;
}
export const pointerSpec = (fx: PointerFx) => `${fx.kind}:${round(fx.strength, 2)}${fx.glare ? ":g" : ""}`;
export const dragSpec = (fx: DragFx) => `${fx.axis}:${fx.bounds}${fx.snapBack ? ":snap" : ""}`;

/** Static 3D part of a layer's transform (rotateX/Y + skew). */
export function transform3d(s: Pick<StyleTokens, "rotateX" | "rotateY" | "skewX" | "skewY">): string {
  const t: string[] = [];
  if (s.rotateX) t.push(`rotateX(${s.rotateX}deg)`);
  if (s.rotateY) t.push(`rotateY(${s.rotateY}deg)`);
  if (s.skewX || s.skewY) t.push(`skew(${s.skewX ?? 0}deg,${s.skewY ?? 0}deg)`);
  return t.join(" ");
}

// ======================================================================= usage + checks

function* walkStepTree(steps: Step[]): Generator<Step> {
  for (const s of steps) {
    yield s;
    if (s.kind === "if") { yield* walkStepTree(s.then); yield* walkStepTree(s.else); }
    if (s.kind === "repeat") yield* walkStepTree(s.steps);
    if ((s.kind === "apiRequest" || s.kind === "mcpTool" || s.kind === "checkout") && s.onError) yield* walkStepTree(s.onError);
  }
}
export function* allSteps(p: Project): Generator<Step> { for (const a of p.logic.actions) yield* walkStepTree(a.steps); }

export interface MotionUsage {
  /** Library animations used by layers or steps. */
  animations: Set<string>;
  loops: Set<string>;
  /** Layers a Play animation step targets. */
  targets: Set<string>;
  /** JS runtime needed (appear, parallax, scroll, scenes, pointer, drag, cursor, play steps). */
  runtime: boolean;
  split: boolean;
}
/** A layer's effects on every breakpoint (desktop first), with switched-off (null) values dropped. */
export function fxVariants(n: Pick<Node, "effects" | "responsiveEffects">): Effects[] {
  const out: Effects[] = n.effects ? [n.effects] : [];
  for (const o of Object.values(n.responsiveEffects ?? {})) {
    if (!o) continue;
    const e: Effects = {};
    for (const [k, v] of Object.entries(o)) if (v !== null && v !== undefined) (e as Record<string, unknown>)[k] = v;
    if (Object.keys(e).length) out.push(e);
  }
  return out;
}
/** Every animation an effects object plays (library ids or "cat:…"). */
export function fxAnimations(e: Effects): string[] {
  const out: string[] = [];
  if (e.appear?.animation) out.push(e.appear.animation);
  if (e.appear?.exit) out.push(e.appear.exit);
  if (e.loop?.preset === "custom" && e.loop.animation) out.push(e.loop.animation);
  for (const r of [e.hoverAnimation, e.pressAnimation, e.focusAnimation, e.exit, e.enter]) if (r?.animation) out.push(r.animation);
  if (e.stagger) out.push(e.stagger.animation || DEFAULT_STAGGER);
  if (e.scrollTimeline?.animation) out.push(e.scrollTimeline.animation);
  return out;
}
export const DEFAULT_STAGGER = "cat:fadeInUpSoft";

export function motionUsage(p: Project): MotionUsage {
  const m = motionOf(p);
  const u: MotionUsage = { animations: new Set(), loops: new Set(), targets: new Set(), runtime: !!m.cursor, split: false };
  for (const { node } of walkProject(p)) {
    for (const e of fxVariants(node)) {
      for (const id of fxAnimations(e)) u.animations.add(id);
      if (e.appear?.split) u.split = true;
      if (e.loop && e.loop.preset !== "custom") u.loops.add(e.loop.preset);
      if (e.appear || e.parallax || e.scroll || e.scene || e.pointer || e.drag || e.stagger || e.layout || e.exit || e.enter) u.runtime = true;
    }
    if (node.responsiveEffects && Object.keys(node.responsiveEffects).length) u.runtime = true;
  }
  const pt = m.pageTransition;
  if (pt?.preset === "custom") { if (pt.in) u.animations.add(pt.in); if (pt.out) u.animations.add(pt.out); }
  for (const s of allSteps(p)) if (s.kind === "playAnimation" && s.target) { u.runtime = true; u.targets.add(s.target); if (s.animation) u.animations.add(s.animation); }
  // Page transitions use their own keyframes (nb-pt-in / nb-pt-out), not the per-animation ones.
  return u;
}

/** Layers whose own text can reveal word by word / letter by letter (it gets split into .nb-w spans). */
export const SPLIT_TYPES: ReadonlySet<string> = new Set(["element.text", "element.heading", "element.badge", "element.quote", "html.element"]);
/** Containers that can be scroll scenes (their children get pinned in a .nb-pin wrapper). */
export const SCENE_TYPES: ReadonlySet<string> = new Set(["layout.section", "layout.container", "layout.stack", "layout.card", "layout.grid", "html.element"]);

const APPEAR_PRESET_IDS = new Set<string>(["fade", "slideUp", "slideDown", "slideLeft", "slideRight", "scale", "blur"] satisfies AppearPreset[]);
const PAGE_TRANSITION_IDS = new Set<string>(["none", "fade", "slide", "slideUp", "scale", "blur", "slideDown", "slideRight", "zoomOut", "flip", "flipY", "rotate", "wipe", "wipeUp", "wipeDown", "wipeLeft", "circle", "diamond", "curtain", "blinds", "push", "pushUp", "cube", "swing", "fold", "glitch", "morph", "custom"] satisfies PageTransitionPreset[]);

export function motionIssues(p: Project): Issue[] {
  const out: Issue[] = [];
  const err = (path: string, message: string) => out.push({ level: "error", path, message });
  const warn = (path: string, message: string) => out.push({ level: "warning", path, message });
  const m = motionOf(p);
  const ids = new Set<string>();
  m.animations.forEach((a, i) => {
    if (ids.has(a.id)) err(`motion.animations[${i}]`, `Two animations share the id ${a.id}`);
    ids.add(a.id);
    if (a.keyframes.length < 2) err(`motion.animations[${i}]`, `"${a.name}" needs at least 2 keyframes`);
    if (a.keyframes.some((k) => k.at < 0 || k.at > 100)) err(`motion.animations[${i}]`, `"${a.name}" has a keyframe outside 0–100%`);
    if (!(a.duration > 0)) err(`motion.animations[${i}]`, `"${a.name}" needs a duration above 0`);
  });
  const sceneIds = new Set<string>();
  const known = (ref: string | undefined) => !!ref && (ids.has(ref) || !!catalogAnimation(ref));
  for (const { node, path } of walkProject(p)) {
    for (const v of fxVariants(node).slice(node.effects ? 1 : 0)) for (const ref of fxAnimations(v)) if (!known(ref)) warn(path, `${node.name ?? node.type}: a breakpoint plays an animation that no longer exists`);
    for (const [vi, v] of fxVariants(node).entries()) {
      const at = vi === 0 && node.effects ? `${path}.effects` : `${path}.responsiveEffects`;
      if (v?.appear && !APPEAR_PRESET_IDS.has(v.appear.preset)) err(`${at}.appear.preset`, `${node.name ?? node.type}: appear preset "${String(v.appear.preset)}" doesn't exist (use ${[...APPEAR_PRESET_IDS].join(", ")})`);
      if (v?.loop && v.loop.preset !== "custom" && !(v.loop.preset in LOOP_PRESETS)) err(`${at}.loop.preset`, `${node.name ?? node.type}: loop preset "${String(v.loop.preset)}" doesn't exist (use ${Object.keys(LOOP_PRESETS).join(", ")} or custom)`);
    }
    const e = node.effects;
    if (!e) continue;
    if (e.appear?.animation && !known(e.appear.animation)) warn(path, `${node.name ?? node.type}: its appear animation was deleted (the preset plays instead)`);
    if (e.loop?.preset === "custom" && !known(e.loop.animation)) warn(path, `${node.name ?? node.type}: pick an animation for its loop`);
    for (const [label, r] of [["hover", e.hoverAnimation], ["press", e.pressAnimation], ["focus", e.focusAnimation], ["exit", e.exit], ["enter", e.enter]] as const) if (r && !known(r.animation)) warn(path, `${node.name ?? node.type}: its ${label} animation no longer exists`);
    if (e.appear?.exit && !known(e.appear.exit)) warn(path, `${node.name ?? node.type}: its scroll-out animation no longer exists`);
    if (e.scrollTimeline && !known(e.scrollTimeline.animation)) warn(path, `${node.name ?? node.type}: pick an animation for its scroll timeline`);
    if (e.stagger && !node.children?.length && !/repeat|collection/i.test(node.type)) warn(path, `${node.name ?? node.type}: staggering needs layers inside`);
    const drawn = fxAnimations(e).some((r) => drawsLines(animationById(p, r)));
    if (drawn && !/svg|icon|html\.element/.test(node.type) && !node.children?.length) warn(path, `${node.name ?? node.type}: line drawing only shows on SVG shapes (icons, SVG, HTML svg)`);
    if (e.scene) sceneIds.add(node.id);
    if (e.pointer && e.drag) warn(path, `${node.name ?? node.type}: pointer effects and dragging both move it; keep one`);
    // effects that only some layer types can play: say so instead of silently doing nothing
    if (e.appear?.split && !SPLIT_TYPES.has(node.type)) warn(path, `${node.name ?? node.type}: only text layers reveal word by word; this one reveals as a whole`);
    if (e.appear?.split && node.type === "html.element" && node.children?.length) warn(path, `${node.name ?? node.type}: word reveals split this tag's own text; set it on the text layers inside instead`);
    if (e.scene && (!SCENE_TYPES.has(node.type) || !node.children?.length)) warn(path, `${node.name ?? node.type}: only layouts with layers inside can be scroll scenes`);
  }
  // scroll effects that follow a scene need one above them
  const scan = (n: Node, inScene: boolean, path: string) => {
    if (n.effects?.scroll?.source === "scene" && !inScene) warn(path, `${n.name ?? n.type}: follows a scroll scene but isn't inside one`);
    n.children?.forEach((c, i) => scan(c, inScene || !!n.effects?.scene, `${path}.children[${i}]`));
  };
  p.pages.forEach((pg, i) => scan(pg.root, false, `pages[${i}].root`));
  const nodeIds = new Set([...walkProject(p)].map((v) => v.node.id));
  const pt = m.pageTransition;
  if (pt && !PAGE_TRANSITION_IDS.has(pt.preset)) err("motion.pageTransition.preset", `Page transition "${String(pt.preset)}" doesn't exist (use ${[...PAGE_TRANSITION_IDS].join(", ")})`);
  if (pt?.preset === "custom" && (!known(pt.in) && !known(pt.out))) warn("motion.pageTransition", "Pick the animations for the custom page transition");
  for (const s of allSteps(p)) {
    if (s.kind !== "playAnimation") continue;
    if (!s.target || !nodeIds.has(s.target)) err("logic", "A Play animation step points at a layer that no longer exists");
    if (s.mode !== "stop" && !known(s.animation)) err("logic", "A Play animation step needs an animation from the Motion library");
  }
  return out;
}

// ======================================================================= runtime helpers

/** @keyframes for a loop: movement through --lp-* variables, everything else as plain properties. */
export function loopKeyframesCss(a: Pick<MotionAnimation, "keyframes"> & { origin?: string }, name: string, color: (v: string) => string = (v) => v): string {
  const kfs = sortedKeyframes(a);
  return `@keyframes ${name}{${kfs.map((k) => `${round(Math.min(100, Math.max(0, k.at)), 2)}%{${keyframeDecls(kfs, k, color, true, a.origin).join(";")}}`).join("")}}`;
}

/** What the Play animation step hands the Web Animations API (per-keyframe easing, like CSS). */
export interface PlayableAnimation {
  keyframes: Record<string, string | number>[];
  duration: number; delay: number;
  iterations: number | "infinite";
  direction: "normal" | "reverse" | "alternate";
}
export function playableAnimation(a: MotionAnimation, color: (v: string) => string = (v) => v): PlayableAnimation {
  const ease = easingCss(a.easing);
  const kfs = webKeyframes(a, color).map((k) => ({ easing: ease, ...k }));
  return { keyframes: kfs, duration: Math.max(1, Math.round(a.duration)), delay: Math.max(0, Math.round(a.delay ?? 0)), iterations: a.iterations ?? 1, direction: a.direction ?? "normal" };
}

/** Effects that move a layer through the composed transform (runtime variables + loops). */
export const movesWithFx = (e: Node["effects"] | undefined): boolean => !!e && !!(e.scroll || e.pointer || e.drag || e.parallax || e.loop);
/** Moves on any breakpoint. */
export const movesAnywhere = (n: Pick<Node, "effects" | "responsiveEffects">): boolean => fxVariants(n).some(movesWithFx);
/** How long an appear takes (ms) before the runtime hands the layer back, excluding split stagger. */
export const appearTotal = (a: NonNullable<Node["effects"]>["appear"]): number => (a ? Math.max(0, a.duration ?? 600) + Math.max(0, a.delay ?? 0) : 0);
