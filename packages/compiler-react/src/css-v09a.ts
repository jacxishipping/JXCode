import type { Easing, Node, PageTransition, Project } from "../../core/src/types.ts";
import { animationById, easingCss, keyframesCss, loopKeyframesCss, loopName, animationName, LOOP_PRESETS, motionUsage } from "../../core/src/motion.ts";
import { parseToken } from "../../core/src/theme.ts";

/**
 * v0.9a motion: one composed transform per moving layer. Runtime effects (scroll, pointer, drag, parallax) write
 * --fx-* variables, loops animate --lp-* variables, static 3D lives in --nb-3d. Hover/press keep using
 * translate/scale/rotate, which CSS applies before `transform`, so everything stacks.
 */
const PROPS: [string, string, string][] = [
  ["--fx-x", "<length>", "0px"], ["--fx-y", "<length>", "0px"], ["--fx-px", "<length>", "0px"], ["--fx-py", "<length>", "0px"],
  ["--fx-dx", "<length>", "0px"], ["--fx-dy", "<length>", "0px"], ["--nb-py", "<length>", "0px"], ["--fx-b", "<length>", "0px"],
  ["--fx-rx", "<angle>", "0deg"], ["--fx-ry", "<angle>", "0deg"], ["--fx-r", "<angle>", "0deg"],
  ["--fx-s", "<number>", "1"], ["--fx-o", "<number>", "1"], ["--fx-ga", "<number>", "0"],
  ["--fx-gx", "<percentage>", "50%"], ["--fx-gy", "<percentage>", "50%"],
  ["--lp-x", "<length>", "0px"], ["--lp-y", "<length>", "0px"], ["--lp-s", "<number>", "1"], ["--lp-sx", "<number>", "1"], ["--lp-sy", "<number>", "1"],
  ["--lp-r", "<angle>", "0deg"], ["--lp-rx", "<angle>", "0deg"], ["--lp-ry", "<angle>", "0deg"], ["--lp-kx", "<angle>", "0deg"], ["--lp-ky", "<angle>", "0deg"],
  ["--lp-xp", "<percentage>", "0%"], ["--lp-yp", "<percentage>", "0%"], ["--lp-z", "<length>", "0px"], ["--lp-pe", "<length>", "100000px"],
];

export const FX_TRANSFORM = (tilt = false) => `${tilt ? "perspective(900px) " : ""}perspective(var(--lp-pe,100000px)) translate3d(calc(var(--fx-x,0px) + var(--fx-px,0px) + var(--fx-dx,0px) + var(--lp-x,0px) + var(--lp-xp,0%)),calc(var(--fx-y,0px) + var(--fx-py,0px) + var(--fx-dy,0px) + var(--nb-py,0px) + var(--lp-y,0px) + var(--lp-yp,0%)),var(--lp-z,0px)) rotateX(calc(var(--fx-rx,0deg) + var(--lp-rx,0deg))) rotateY(calc(var(--fx-ry,0deg) + var(--lp-ry,0deg))) rotate(calc(var(--fx-r,0deg) + var(--lp-r,0deg))) skew(var(--lp-kx,0deg),var(--lp-ky,0deg)) scale(calc(var(--fx-s,1) * var(--lp-s,1) * var(--lp-sx,1)),calc(var(--fx-s,1) * var(--lp-s,1) * var(--lp-sy,1))) var(--nb-3d,)`;

/** Shared motion styles (canvas + every export). */
export const V09A_CSS = `
/* ---- v0.9a motion ---- */
${PROPS.map(([n, s, v]) => `@property ${n} { syntax: "${s}"; inherits: false; initial-value: ${v}; }`).join("\n")}
@property --nb-3d { syntax: "*"; inherits: false; }
.nb-split { display: inline; }
[data-nb-hidden] { display: none !important; }
[data-appear].is-in .nb-w, [data-appear].is-out .nb-w { will-change: transform, opacity; }
.nb-wd { display: inline-block; white-space: nowrap; }
.nb-sr { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; }
[data-appear] .nb-w { display: inline-block; }
.nb-pin { position: sticky; top: 0; height: 100vh; height: 100svh; width: 100%; overflow: hidden; display: inherit; flex-direction: inherit; flex-wrap: inherit; align-items: inherit; justify-content: inherit; gap: inherit; grid-template-columns: inherit; grid-template-areas: inherit; grid-auto-rows: inherit; }
[data-drag] { touch-action: none; cursor: grab; -webkit-user-select: none; user-select: none; }
.nb-dragging { cursor: grabbing !important; z-index: 30; }
.nb-drag-return { transition: --fx-dx .5s cubic-bezier(.2,.8,.2,1), --fx-dy .5s cubic-bezier(.2,.8,.2,1) !important; }
.nb-cursor { position: fixed; left: 0; top: 0; z-index: 2147483000; pointer-events: none; --cs: 10px; --cc: #111; --ch: 3; }
.nb-cursor__dot, .nb-cursor__ring, .nb-cursor__label { position: absolute; left: 0; top: 0; translate: -50% -50%; will-change: transform; }
.nb-cursor__dot { width: var(--cs); height: var(--cs); border-radius: 50%; background: var(--cc); transition: scale .25s cubic-bezier(.2,.8,.2,1), opacity .2s; }
.nb-cursor__ring { width: calc(var(--cs) * 3.6); height: calc(var(--cs) * 3.6); border-radius: 50%; border: 1.5px solid var(--cc); opacity: .55; transition: scale .3s cubic-bezier(.2,.8,.2,1), opacity .2s, background-color .2s; }
.nb-cursor__label { font: 600 12px/1 var(--font-body, system-ui); color: #fff; background: var(--cc); padding: 8px 12px; border-radius: 999px; white-space: nowrap; opacity: 0; scale: .6; transition: opacity .2s, scale .25s cubic-bezier(.2,.8,.2,1); }
.nb-cursor--dot .nb-cursor__ring, .nb-cursor--ring .nb-cursor__dot { display: none; }
.nb-cursor--blend { mix-blend-mode: difference; --cc: #fff !important; }
.nb-cursor--blend .nb-cursor__ring { display: none; }
.nb-cursor.is-hover .nb-cursor__ring { scale: var(--ch); opacity: .3; background-color: color-mix(in srgb, var(--cc) 12%, transparent); }
.nb-cursor--dot.is-hover .nb-cursor__dot, .nb-cursor--blend.is-hover .nb-cursor__dot { scale: var(--ch); }
.nb-cursor.is-label .nb-cursor__label { opacity: 1; scale: 1; }
.nb-cursor.is-label .nb-cursor__dot, .nb-cursor.is-label .nb-cursor__ring, .nb-cursor.is-hidden > * { opacity: 0; }
.nb-cursor.is-out > * { opacity: 0; }
html.nb-cursor-hide, html.nb-cursor-hide * { cursor: none !important; }
@media (pointer: coarse) { .nb-cursor { display: none; } }
.el-player { position: relative; display: block; width: 100%; height: var(--pl-h, 280px); }
.el-player > canvas { display: block; width: 100%; height: 100%; }
.el-player__fail { position: absolute; inset: 0; display: grid; place-items: center; text-align: center; padding: 12px; font-size: 13px; color: var(--color-muted, #888); border: 1px dashed currentColor; border-radius: 12px; }
`;

const colorOf = (v: string) => { const t = parseToken(v); return t ? `var(--${t.kind}-${t.name})` : v; };

/** Page transitions: [new page starts from, old page ends at, new page pivot, old page pivot]. "custom" + "glitch" use animations. */
export const PAGE_IN: Record<Exclude<PageTransition["preset"], "none" | "custom" | "glitch">, [string, string, string?, string?]> = {
  fade: ["opacity:0", "opacity:0"],
  slide: ["opacity:0;translate:48px 0", "opacity:0;translate:-48px 0"],
  slideUp: ["opacity:0;translate:0 40px", "opacity:0;translate:0 -16px"],
  scale: ["opacity:0;scale:.96", "opacity:0;scale:1.03"],
  blur: ["opacity:0;filter:blur(12px)", "opacity:0;filter:blur(12px)"],
  slideDown: ["opacity:0;translate:0 -40px", "opacity:0;translate:0 16px"],
  slideRight: ["opacity:0;translate:-48px 0", "opacity:0;translate:48px 0"],
  zoomOut: ["opacity:0;scale:1.06", "opacity:0;scale:.94"],
  flip: ["opacity:0;translate:0 30px;transform:perspective(1200px) rotateX(-12deg)", "opacity:0;transform:perspective(1200px) rotateX(10deg)"],
  flipY: ["opacity:0;transform:perspective(1400px) rotateY(-70deg)", "opacity:0;transform:perspective(1400px) rotateY(70deg)"],
  rotate: ["opacity:0;rotate:-4deg;scale:.96", "opacity:0;rotate:3deg;scale:1.02"],
  wipe: ["clip-path:inset(0 0 0 100%)", "filter:brightness(.7)"],
  wipeLeft: ["clip-path:inset(0 100% 0 0)", "filter:brightness(.7)"],
  wipeUp: ["clip-path:inset(100% 0 0 0)", "filter:brightness(.7)"],
  wipeDown: ["clip-path:inset(0 0 100% 0)", "filter:brightness(.7)"],
  circle: ["clip-path:circle(0% at 50% 50%)", "filter:brightness(.7)"],
  diamond: ["clip-path:polygon(50% 50%,50% 50%,50% 50%,50% 50%)", "filter:brightness(.7)"],
  curtain: ["clip-path:inset(0 50% 0 50%)", "filter:brightness(.7)"],
  blinds: ["clip-path:polygon(0 0,0 0,0 0,0 0)", "filter:brightness(.7)"],
  push: ["translate:100% 0", "translate:-100% 0"],
  pushUp: ["translate:0 100%", "translate:0 -100%"],
  cube: ["transform:perspective(1600px) rotateY(90deg)", "transform:perspective(1600px) rotateY(-90deg)", "left center", "right center"],
  swing: ["opacity:0;transform:perspective(1200px) rotateX(-70deg)", "opacity:0;scale:.96", "top center"],
  fold: ["opacity:0;transform:perspective(1400px) rotateY(-60deg)", "opacity:0;transform:perspective(1400px) rotateY(60deg)", "left center", "right center"],
  morph: ["opacity:0", "opacity:0"],
};
/** Clip-path page reveals need the end shape too (CSS can't interpolate from a shape to "none"). */
const PAGE_IN_TO: Partial<Record<keyof typeof PAGE_IN, string>> = {
  wipe: "clip-path:inset(0 0 0 0%)", wipeLeft: "clip-path:inset(0 0% 0 0)", wipeUp: "clip-path:inset(0% 0 0 0)", wipeDown: "clip-path:inset(0 0 0% 0)",
  circle: "clip-path:circle(150% at 50% 50%)", diamond: "clip-path:polygon(50% -50%,150% 50%,50% 150%,-50% 50%)", curtain: "clip-path:inset(0 0% 0 0%)",
  blinds: "clip-path:polygon(0 0,200% 0,0 200%,0 0)",
};
const GLITCH = { in: "cat:glitchIn", out: "cat:glitchOut" };

/** Project-level motion CSS: keyframes for the animations + loops in use, and the page transition. */
export function motionCss(p: Project, opts: { editing?: boolean; motion?: "respect" | "ignore" } = {}): string {
  const u = motionUsage(p);
  const anims = p.motion?.animations ?? [];
  const out: string[] = [];
  void anims;
  for (const id of [...u.animations].sort()) {
    const a = animationById(p, id);
    if (!a) continue;
    out.push(keyframesCss(a, animationName(a.id), colorOf));
    // Custom loops use the var-driven copy so they stack with other movement.
    if (usedAsLoop(p, a.id)) out.push(loopKeyframesCss(a, `${animationName(a.id)}-lp`, colorOf));
  }
  for (const preset of [...u.loops].sort()) {
    const pre = LOOP_PRESETS[preset as keyof typeof LOOP_PRESETS];
    if (pre) out.push(loopKeyframesCss(pre, loopName(preset), colorOf));
  }
  const t = p.motion?.pageTransition;
  if (t && t.preset !== "none" && !opts.editing) {
    const d = Math.max(80, Math.round(t.duration || 320));
    const e = easingCss(t.easing as Easing | undefined);
    let ok = true, oIn = "", oOut = "";
    if (t.preset === "custom" || t.preset === "glitch") {
      const refs = t.preset === "glitch" ? GLITCH : { in: t.in, out: t.out };
      const ai = animationById(p, refs.in), ao = animationById(p, refs.out);
      if (ai) out.push(keyframesCss(ai, "nb-pt-in", colorOf)); else out.push("@keyframes nb-pt-in{from{opacity:0}}");
      if (ao) out.push(keyframesCss(ao, "nb-pt-out", colorOf)); else out.push("@keyframes nb-pt-out{to{opacity:0}}");
    } else if (PAGE_IN[t.preset]) {
      const [inn, outt, io, oo] = PAGE_IN[t.preset];
      const to = PAGE_IN_TO[t.preset];
      out.push(`@keyframes nb-pt-in{from{${inn}}${to ? `to{${to}}` : ""}}`, `@keyframes nb-pt-out{to{${outt}}}`);
      if (io) oIn = `;transform-origin:${io}`;
      if (oo) oOut = `;transform-origin:${oo}`;
    } else ok = false;
    if (ok) {
      const rules = `::view-transition-old(root){animation:nb-pt-out ${Math.round(d * 0.6)}ms ${e} both${oOut}}::view-transition-new(root){animation:nb-pt-in ${d}ms ${e} both${oIn}}.nb-page-enter{animation:nb-pt-in ${d}ms ${e} both${oIn}}`;
      // Shared-element morphs (layers with a morph name) glide between pages with the same timing.
      const morph = hasMorphs(p) ? `::view-transition-group(*){animation-duration:${d}ms;animation-timing-function:${e}}` : "";
      out.push(respects(p, opts) ? `@media (prefers-reduced-motion:no-preference){${rules}${morph}}` : rules + morph);
    }
  }
  return out.join("\n");
}

export const respects = (p: Pick<Project, "motion">, opts: { motion?: "respect" | "ignore" }) => (opts.motion ?? p.motion?.reducedMotion ?? "respect") !== "ignore";

function usedAsLoop(p: Project, id: string): boolean {
  const stack = [...p.pages.map((x) => x.root), ...(p.components ?? []).map((c) => c.root)];
  const isLoop = (e: Node["effects"] | null | undefined) => e?.loop?.preset === "custom" && e.loop.animation === id;
  while (stack.length) {
    const n = stack.pop()!;
    if (isLoop(n.effects) || Object.values(n.responsiveEffects ?? {}).some((o) => o?.loop && isLoop(o as Node["effects"]))) return true;
    stack.push(...(n.children ?? []));
  }
  return false;
}
function hasMorphs(p: Project): boolean {
  const stack = [...p.pages.map((x) => x.root), ...(p.components ?? []).map((c) => c.root)];
  while (stack.length) { const n = stack.pop()!; if (n.effects?.morphName) return true; stack.push(...(n.children ?? [])); }
  return false;
}
