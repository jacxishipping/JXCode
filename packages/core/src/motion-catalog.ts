import type { Easing, Keyframe, MotionAnimation } from "./types.ts";

/**
 * v1.0e motion catalog: every classic CSS animation (the full Animate.css set, re-authored as Wren keyframes)
 * plus reveals, clip-path wipes, SVG line drawing, 3D, text, glitch, glow, ambient loops and more.
 *
 * Catalog animations behave like library animations whose id is "cat:<id>": appear, exit, loops, hover / press /
 * focus, scroll timelines, page transitions and Play animation steps can all use them, and "Copy to library"
 * turns one into an editable animation. Nothing is emitted unless a layer uses it.
 */

export type CatalogCategory = "entrance" | "exit" | "attention" | "loop" | "reveal" | "text" | "3d" | "svg" | "hover" | "background";
export interface CatalogAnimation {
  id: string; name: string; category: CatalogCategory;
  duration: number; easing: Easing; keyframes: Keyframe[];
  origin?: string; iterations?: number | "infinite"; direction?: "normal" | "reverse" | "alternate";
  /** What it's good for, shown in pickers. */
  hint?: string;
}

const E = {
  out: { type: "bezier", x1: 0.215, y1: 0.61, x2: 0.355, y2: 1 } as Easing,
  inn: { type: "bezier", x1: 0.55, y1: 0.055, x2: 0.675, y2: 0.19 } as Easing,
  io: "easeInOut" as Easing, smooth: "smooth" as Easing, snappy: "snappy" as Easing, back: "back" as Easing, lin: "linear" as Easing,
  expo: { type: "bezier", x1: 0.16, y1: 1, x2: 0.3, y2: 1 } as Easing,
  spring: { type: "spring", stiffness: 220, damping: 14 } as Easing,
  softSpring: { type: "spring", stiffness: 140, damping: 16 } as Easing,
};
type K = Omit<Keyframe, "at">;
const kf = (...frames: [number | number[], K][]): Keyframe[] => frames.flatMap(([at, v]) => (Array.isArray(at) ? at : [at]).map((a) => ({ at: a, ...v })));
const A = (id: string, name: string, category: CatalogCategory, duration: number, easing: Easing, keyframes: Keyframe[], more: Partial<CatalogAnimation> = {}): CatalogAnimation =>
  ({ id, name, category, duration, easing, keyframes, ...more });

// ---------------------------------------------------------------- attention seekers
const attention: CatalogAnimation[] = [
  A("bounce", "Bounce", "attention", 1000, E.out, kf([[0, 20, 53, 100], { y: 0, scaleY: 1 }], [[40, 43], { y: -30, scaleY: 1.1 }], [70, { y: -15, scaleY: 1.05 }], [80, { y: 0, scaleY: 0.95 }], [90, { y: -4, scaleY: 1.02 }]), { origin: "center bottom" }),
  A("flash", "Flash", "attention", 1000, E.lin, kf([[0, 50, 100], { opacity: 1 }], [[25, 75], { opacity: 0 }])),
  A("pulse", "Pulse", "attention", 1000, E.io, kf([0, { scale: 1 }], [50, { scale: 1.05 }], [100, { scale: 1 }])),
  A("rubberBand", "Rubber band", "attention", 1000, E.smooth, kf([0, { scaleX: 1, scaleY: 1 }], [30, { scaleX: 1.25, scaleY: 0.75 }], [40, { scaleX: 0.75, scaleY: 1.25 }], [50, { scaleX: 1.15, scaleY: 0.85 }], [65, { scaleX: 0.95, scaleY: 1.05 }], [75, { scaleX: 1.05, scaleY: 0.95 }], [100, { scaleX: 1, scaleY: 1 }])),
  A("shakeX", "Shake sideways", "attention", 1000, E.lin, kf([[0, 100], { x: 0 }], [[10, 30, 50, 70, 90], { x: -10 }], [[20, 40, 60, 80], { x: 10 }])),
  A("shakeY", "Shake up + down", "attention", 1000, E.lin, kf([[0, 100], { y: 0 }], [[10, 30, 50, 70, 90], { y: -10 }], [[20, 40, 60, 80], { y: 10 }])),
  A("headShake", "Head shake", "attention", 1000, E.io, kf([0, { x: 0, rotateY: 0 }], [6.5, { x: -6, rotateY: -9 }], [18.5, { x: 5, rotateY: 7 }], [31.5, { x: -3, rotateY: -5 }], [43.5, { x: 2, rotateY: 3 }], [[50, 100], { x: 0, rotateY: 0 }])),
  A("swing", "Swing", "attention", 1000, E.io, kf([0, { rotate: 0 }], [20, { rotate: 15 }], [40, { rotate: -10 }], [60, { rotate: 5 }], [80, { rotate: -5 }], [100, { rotate: 0 }]), { origin: "top center" }),
  A("tada", "Tada", "attention", 1000, E.io, kf([0, { scale: 1, rotate: 0 }], [[10, 20], { scale: 0.9, rotate: -3 }], [[30, 50, 70, 90], { scale: 1.1, rotate: 3 }], [[40, 60, 80], { scale: 1.1, rotate: -3 }], [100, { scale: 1, rotate: 0 }])),
  A("wobble", "Wobble", "attention", 1000, E.io, kf([0, { xp: 0, rotate: 0 }], [15, { xp: -25, rotate: -5 }], [30, { xp: 20, rotate: 3 }], [45, { xp: -15, rotate: -3 }], [60, { xp: 10, rotate: 2 }], [75, { xp: -5, rotate: -1 }], [100, { xp: 0, rotate: 0 }])),
  A("jello", "Jello", "attention", 1000, E.io, kf([[0, 11.1, 100], { skewX: 0, skewY: 0 }], [22.2, { skewX: -12.5, skewY: -12.5 }], [33.3, { skewX: 6.25, skewY: 6.25 }], [44.4, { skewX: -3.125, skewY: -3.125 }], [55.5, { skewX: 1.5625, skewY: 1.5625 }], [66.6, { skewX: -0.78, skewY: -0.78 }], [77.7, { skewX: 0.39, skewY: 0.39 }], [88.8, { skewX: -0.2, skewY: -0.2 }])),
  A("heartBeat", "Heartbeat", "attention", 1300, E.io, kf([0, { scale: 1 }], [14, { scale: 1.3 }], [28, { scale: 1 }], [42, { scale: 1.3 }], [[70, 100], { scale: 1 }])),
  A("vibrate", "Vibrate", "attention", 300, E.lin, kf([[0, 100], { x: 0, y: 0 }], [20, { x: -2, y: 2 }], [40, { x: -2, y: -2 }], [60, { x: 2, y: 2 }], [80, { x: 2, y: -2 }])),
  A("jiggle", "Jiggle", "attention", 600, E.io, kf([0, { scaleX: 1, scaleY: 1 }], [25, { scaleX: 0.92, scaleY: 1.08 }], [50, { scaleX: 1.06, scaleY: 0.94 }], [75, { scaleX: 0.98, scaleY: 1.02 }], [100, { scaleX: 1, scaleY: 1 }])),
  A("nod", "Nod", "attention", 900, E.io, kf([[0, 100], { rotateX: 0 }], [25, { rotateX: 18 }], [50, { rotateX: -6 }], [75, { rotateX: 8 }]), { hint: "3D yes-nod" }),
  A("blink", "Blink", "attention", 900, E.lin, kf([[0, 49, 100], { opacity: 1 }], [[50, 99], { opacity: 0 }])),
  A("flicker", "Neon flicker", "attention", 1600, E.lin, kf([[0, 19, 21, 23, 25, 54, 56, 100], { opacity: 1 }], [[20, 24, 55], { opacity: 0.2 }])),
  A("glow", "Glow", "attention", 1400, E.io, kf([[0, 100], { shadow: "0 0 0 0 rgba(255,255,255,0)" }], [50, { shadow: "0 0 32px 4px color-mix(in srgb, currentColor 45%, transparent)" }])),
  A("ping", "Ping", "attention", 1000, { type: "bezier", x1: 0, y1: 0, x2: 0.2, y2: 1 }, kf([0, { scale: 1, opacity: 1 }], [[75, 100], { scale: 2, opacity: 0 }]), { hint: "Notification dot" }),
  A("squish", "Squish", "attention", 700, E.back, kf([0, { scaleX: 1, scaleY: 1 }], [30, { scaleX: 1.2, scaleY: 0.8 }], [60, { scaleX: 0.9, scaleY: 1.1 }], [100, { scaleX: 1, scaleY: 1 }]), { origin: "center bottom" }),
  A("recoil", "Recoil", "attention", 500, E.back, kf([0, { scale: 1 }], [40, { scale: 0.88 }], [100, { scale: 1 }])),
  A("popAttention", "Pop", "attention", 450, E.back, kf([0, { scale: 1 }], [50, { scale: 1.18 }], [100, { scale: 1 }])),
  A("spinOnce", "Spin once", "attention", 700, E.io, kf([0, { rotate: 0 }], [100, { rotate: 360 }])),
  A("flipOnce", "Flip once", "attention", 800, E.io, kf([0, { perspective: 600, rotateY: 0 }], [100, { perspective: 600, rotateY: 360 }])),
  A("wiggleSoft", "Wiggle", "attention", 800, E.io, kf([[0, 100], { rotate: 0 }], [20, { rotate: -4 }], [40, { rotate: 4 }], [60, { rotate: -2 }], [80, { rotate: 2 }])),
  A("colorPop", "Brighten", "attention", 700, E.io, kf([[0, 100], { brightness: 100, saturate: 100 }], [50, { brightness: 125, saturate: 140 }])),
  A("rubberSoft", "Boing", "attention", 900, E.spring, kf([0, { scaleY: 1 }], [30, { scaleY: 0.7 }], [100, { scaleY: 1 }]), { origin: "center bottom" }),
];

// ---------------------------------------------------------------- entrances (Animate.css)
const big = 2000;
const entrances: CatalogAnimation[] = [
  // back
  A("backInDown", "Back in from top", "entrance", 1000, E.smooth, kf([0, { y: -1200, scale: 0.7, opacity: 0.7 }], [80, { y: 0, scale: 0.7, opacity: 0.7 }], [100, { scale: 1, opacity: 1 }])),
  A("backInLeft", "Back in from left", "entrance", 1000, E.smooth, kf([0, { x: -big, scale: 0.7, opacity: 0.7 }], [80, { x: 0, scale: 0.7, opacity: 0.7 }], [100, { scale: 1, opacity: 1 }])),
  A("backInRight", "Back in from right", "entrance", 1000, E.smooth, kf([0, { x: big, scale: 0.7, opacity: 0.7 }], [80, { x: 0, scale: 0.7, opacity: 0.7 }], [100, { scale: 1, opacity: 1 }])),
  A("backInUp", "Back in from bottom", "entrance", 1000, E.smooth, kf([0, { y: 1200, scale: 0.7, opacity: 0.7 }], [80, { y: 0, scale: 0.7, opacity: 0.7 }], [100, { scale: 1, opacity: 1 }])),
  // bounce
  A("bounceIn", "Bounce in", "entrance", 750, E.out, kf([0, { opacity: 0, scale: 0.3 }], [20, { scale: 1.1 }], [40, { scale: 0.9 }], [60, { opacity: 1, scale: 1.03 }], [80, { scale: 0.97 }], [100, { opacity: 1, scale: 1 }])),
  A("bounceInDown", "Bounce in from top", "entrance", 1000, E.out, kf([0, { opacity: 0, y: -3000, scaleY: 3 }], [60, { opacity: 1, y: 25, scaleY: 0.9 }], [75, { y: -10, scaleY: 0.95 }], [90, { y: 5, scaleY: 0.985 }], [100, { y: 0, scaleY: 1 }])),
  A("bounceInLeft", "Bounce in from left", "entrance", 1000, E.out, kf([0, { opacity: 0, x: -3000, scaleX: 3 }], [60, { opacity: 1, x: 25, scaleX: 1 }], [75, { x: -10, scaleX: 0.98 }], [90, { x: 5, scaleX: 0.995 }], [100, { x: 0, scaleX: 1 }])),
  A("bounceInRight", "Bounce in from right", "entrance", 1000, E.out, kf([0, { opacity: 0, x: 3000, scaleX: 3 }], [60, { opacity: 1, x: -25, scaleX: 1 }], [75, { x: 10, scaleX: 0.98 }], [90, { x: -5, scaleX: 0.995 }], [100, { x: 0, scaleX: 1 }])),
  A("bounceInUp", "Bounce in from bottom", "entrance", 1000, E.out, kf([0, { opacity: 0, y: 3000, scaleY: 5 }], [60, { opacity: 1, y: -20, scaleY: 0.9 }], [75, { y: 10, scaleY: 0.95 }], [90, { y: -5, scaleY: 0.985 }], [100, { y: 0, scaleY: 1 }])),
  // fade
  A("fadeIn", "Fade in", "entrance", 700, E.smooth, kf([0, { opacity: 0 }], [100, { opacity: 1 }])),
  A("fadeInDown", "Fade in down", "entrance", 800, E.smooth, kf([0, { opacity: 0, yp: -100 }], [100, { opacity: 1, yp: 0 }])),
  A("fadeInDownBig", "Fade in down (far)", "entrance", 1000, E.smooth, kf([0, { opacity: 0, y: -big }], [100, { opacity: 1, y: 0 }])),
  A("fadeInLeft", "Fade in from left", "entrance", 800, E.smooth, kf([0, { opacity: 0, xp: -100 }], [100, { opacity: 1, xp: 0 }])),
  A("fadeInLeftBig", "Fade in from left (far)", "entrance", 1000, E.smooth, kf([0, { opacity: 0, x: -big }], [100, { opacity: 1, x: 0 }])),
  A("fadeInRight", "Fade in from right", "entrance", 800, E.smooth, kf([0, { opacity: 0, xp: 100 }], [100, { opacity: 1, xp: 0 }])),
  A("fadeInRightBig", "Fade in from right (far)", "entrance", 1000, E.smooth, kf([0, { opacity: 0, x: big }], [100, { opacity: 1, x: 0 }])),
  A("fadeInUp", "Fade in up", "entrance", 800, E.smooth, kf([0, { opacity: 0, yp: 100 }], [100, { opacity: 1, yp: 0 }])),
  A("fadeInUpSoft", "Fade up (soft)", "entrance", 900, E.expo, kf([0, { opacity: 0, y: 28 }], [100, { opacity: 1, y: 0 }])),
  A("fadeInUpBig", "Fade in up (far)", "entrance", 1000, E.smooth, kf([0, { opacity: 0, y: big }], [100, { opacity: 1, y: 0 }])),
  A("fadeInTopLeft", "Fade in from top left", "entrance", 800, E.smooth, kf([0, { opacity: 0, xp: -100, yp: -100 }], [100, { opacity: 1, xp: 0, yp: 0 }])),
  A("fadeInTopRight", "Fade in from top right", "entrance", 800, E.smooth, kf([0, { opacity: 0, xp: 100, yp: -100 }], [100, { opacity: 1, xp: 0, yp: 0 }])),
  A("fadeInBottomLeft", "Fade in from bottom left", "entrance", 800, E.smooth, kf([0, { opacity: 0, xp: -100, yp: 100 }], [100, { opacity: 1, xp: 0, yp: 0 }])),
  A("fadeInBottomRight", "Fade in from bottom right", "entrance", 800, E.smooth, kf([0, { opacity: 0, xp: 100, yp: 100 }], [100, { opacity: 1, xp: 0, yp: 0 }])),
  // flip
  A("flip", "Flip", "3d", 1000, E.io, kf([0, { perspective: 400, scale: 1, z: 0, rotateY: -360 }], [40, { perspective: 400, scale: 1, z: 150, rotateY: -190 }], [50, { perspective: 400, scale: 1, z: 150, rotateY: -170 }], [80, { perspective: 400, scale: 0.95, z: 0, rotateY: 0 }], [100, { perspective: 400, scale: 1, z: 0, rotateY: 0 }])),
  A("flipInX", "Flip in (X)", "entrance", 1000, E.inn, kf([0, { perspective: 400, rotateX: 90, opacity: 0 }], [40, { perspective: 400, rotateX: -20 }], [60, { perspective: 400, rotateX: 10, opacity: 1 }], [80, { perspective: 400, rotateX: -5 }], [100, { perspective: 400, rotateX: 0, opacity: 1 }])),
  A("flipInY", "Flip in (Y)", "entrance", 1000, E.inn, kf([0, { perspective: 400, rotateY: 90, opacity: 0 }], [40, { perspective: 400, rotateY: -20 }], [60, { perspective: 400, rotateY: 10, opacity: 1 }], [80, { perspective: 400, rotateY: -5 }], [100, { perspective: 400, rotateY: 0, opacity: 1 }])),
  // lightspeed
  A("lightSpeedInRight", "Light speed in from right", "entrance", 1000, "easeOut", kf([0, { xp: 100, skewX: -30, opacity: 0 }], [60, { xp: 0, skewX: 20, opacity: 1 }], [80, { skewX: -5 }], [100, { xp: 0, skewX: 0, opacity: 1 }])),
  A("lightSpeedInLeft", "Light speed in from left", "entrance", 1000, "easeOut", kf([0, { xp: -100, skewX: 30, opacity: 0 }], [60, { xp: 0, skewX: -20, opacity: 1 }], [80, { skewX: 5 }], [100, { xp: 0, skewX: 0, opacity: 1 }])),
  // rotate
  A("rotateIn", "Rotate in", "entrance", 1000, E.smooth, kf([0, { rotate: -200, opacity: 0 }], [100, { rotate: 0, opacity: 1 }])),
  A("rotateInDownLeft", "Rotate in down-left", "entrance", 1000, E.smooth, kf([0, { rotate: -45, opacity: 0 }], [100, { rotate: 0, opacity: 1 }]), { origin: "left bottom" }),
  A("rotateInDownRight", "Rotate in down-right", "entrance", 1000, E.smooth, kf([0, { rotate: 45, opacity: 0 }], [100, { rotate: 0, opacity: 1 }]), { origin: "right bottom" }),
  A("rotateInUpLeft", "Rotate in up-left", "entrance", 1000, E.smooth, kf([0, { rotate: 45, opacity: 0 }], [100, { rotate: 0, opacity: 1 }]), { origin: "left bottom" }),
  A("rotateInUpRight", "Rotate in up-right", "entrance", 1000, E.smooth, kf([0, { rotate: -90, opacity: 0 }], [100, { rotate: 0, opacity: 1 }]), { origin: "right bottom" }),
  // specials
  A("jackInTheBox", "Jack in the box", "entrance", 1000, E.smooth, kf([0, { opacity: 0, scale: 0.1, rotate: 30 }], [50, { rotate: -10 }], [70, { rotate: 3 }], [100, { opacity: 1, scale: 1, rotate: 0 }]), { origin: "center bottom" }),
  A("rollIn", "Roll in", "entrance", 1000, E.smooth, kf([0, { opacity: 0, xp: -100, rotate: -120 }], [100, { opacity: 1, xp: 0, rotate: 0 }])),
  // zoom
  A("zoomIn", "Zoom in", "entrance", 700, E.smooth, kf([0, { opacity: 0, scale: 0.3 }], [50, { opacity: 1 }], [100, { opacity: 1, scale: 1 }])),
  A("zoomInDown", "Zoom in from top", "entrance", 1000, E.inn, kf([0, { opacity: 0, scale: 0.1, y: -1000 }], [60, { opacity: 1, scale: 0.475, y: 60, easing: E.out }], [100, { opacity: 1, scale: 1, y: 0 }])),
  A("zoomInLeft", "Zoom in from left", "entrance", 1000, E.inn, kf([0, { opacity: 0, scale: 0.1, x: -1000 }], [60, { opacity: 1, scale: 0.475, x: 10, easing: E.out }], [100, { opacity: 1, scale: 1, x: 0 }])),
  A("zoomInRight", "Zoom in from right", "entrance", 1000, E.inn, kf([0, { opacity: 0, scale: 0.1, x: 1000 }], [60, { opacity: 1, scale: 0.475, x: -10, easing: E.out }], [100, { opacity: 1, scale: 1, x: 0 }])),
  A("zoomInUp", "Zoom in from bottom", "entrance", 1000, E.inn, kf([0, { opacity: 0, scale: 0.1, y: 1000 }], [60, { opacity: 1, scale: 0.475, y: -60, easing: E.out }], [100, { opacity: 1, scale: 1, y: 0 }])),
  // slide
  A("slideInDown", "Slide in from top", "entrance", 700, E.smooth, kf([0, { yp: -100 }], [100, { yp: 0 }])),
  A("slideInLeft", "Slide in from left", "entrance", 700, E.smooth, kf([0, { xp: -100 }], [100, { xp: 0 }])),
  A("slideInRight", "Slide in from right", "entrance", 700, E.smooth, kf([0, { xp: 100 }], [100, { xp: 0 }])),
  A("slideInUp", "Slide in from bottom", "entrance", 700, E.smooth, kf([0, { yp: 100 }], [100, { yp: 0 }])),
  // modern extras
  A("blurIn", "Blur in", "entrance", 800, "easeOut", kf([0, { opacity: 0, blur: 16, scale: 1.04 }], [100, { opacity: 1, blur: 0, scale: 1 }])),
  A("blurInUp", "Blur in up", "entrance", 900, E.expo, kf([0, { opacity: 0, blur: 12, y: 30 }], [100, { opacity: 1, blur: 0, y: 0 }])),
  A("focusIn", "Focus in", "entrance", 900, E.smooth, kf([0, { opacity: 0, blur: 20, letterSpacing: 6 }], [100, { opacity: 1, blur: 0, letterSpacing: 0 }])),
  A("puffIn", "Puff in", "entrance", 700, E.smooth, kf([0, { opacity: 0, scale: 2, blur: 4 }], [100, { opacity: 1, scale: 1, blur: 0 }])),
  A("popIn", "Pop in (spring)", "entrance", 650, E.spring, kf([0, { opacity: 0, scale: 0.6 }], [100, { opacity: 1, scale: 1 }])),
  A("springUp", "Spring up", "entrance", 800, E.softSpring, kf([0, { opacity: 0, y: 60 }], [100, { opacity: 1, y: 0 }])),
  A("scaleUp", "Scale up", "entrance", 600, E.snappy, kf([0, { opacity: 0, scale: 0.85 }], [100, { opacity: 1, scale: 1 }])),
  A("scaleDown", "Scale down", "entrance", 700, E.snappy, kf([0, { opacity: 0, scale: 1.25 }], [100, { opacity: 1, scale: 1 }])),
  A("growX", "Grow sideways", "entrance", 700, E.snappy, kf([0, { scaleX: 0 }], [100, { scaleX: 1 }]), { origin: "left center", hint: "Lines, bars, underlines" }),
  A("growY", "Grow up", "entrance", 700, E.snappy, kf([0, { scaleY: 0 }], [100, { scaleY: 1 }]), { origin: "center bottom", hint: "Charts, bars" }),
  A("unfold", "Unfold", "entrance", 900, E.io, kf([0, { scaleX: 0.02, scaleY: 0.005 }], [50, { scaleX: 1, scaleY: 0.005 }], [100, { scaleX: 1, scaleY: 1 }])),
  A("swingInTop", "Swing in from top", "3d", 800, E.back, kf([0, { perspective: 800, rotateX: -100, opacity: 0 }], [100, { perspective: 800, rotateX: 0, opacity: 1 }]), { origin: "top center" }),
  A("swingInBottom", "Swing in from bottom", "3d", 800, E.back, kf([0, { perspective: 800, rotateX: 100, opacity: 0 }], [100, { perspective: 800, rotateX: 0, opacity: 1 }]), { origin: "bottom center" }),
  A("swingInLeft", "Swing in from left", "3d", 800, E.back, kf([0, { perspective: 800, rotateY: 100, opacity: 0 }], [100, { perspective: 800, rotateY: 0, opacity: 1 }]), { origin: "left center" }),
  A("swingInRight", "Swing in from right", "3d", 800, E.back, kf([0, { perspective: 800, rotateY: -100, opacity: 0 }], [100, { perspective: 800, rotateY: 0, opacity: 1 }]), { origin: "right center" }),
  A("tiltIn", "Tilt in (3D)", "3d", 900, E.expo, kf([0, { perspective: 1000, rotateX: 35, y: 60, opacity: 0 }], [100, { perspective: 1000, rotateX: 0, y: 0, opacity: 1 }])),
  A("riseIn3d", "Rise in (3D)", "3d", 1000, E.expo, kf([0, { perspective: 1200, rotateX: -25, z: -200, y: 80, opacity: 0 }], [100, { perspective: 1200, rotateX: 0, z: 0, y: 0, opacity: 1 }])),
  A("slitInV", "Slit in (vertical)", "3d", 800, "easeOut", kf([0, { perspective: 1000, z: -800, rotateY: 90, opacity: 0 }], [54, { perspective: 1000, z: -160, rotateY: 87, opacity: 1 }], [100, { perspective: 1000, z: 0, rotateY: 0 }])),
  A("slitInH", "Slit in (horizontal)", "3d", 800, "easeOut", kf([0, { perspective: 1000, z: -800, rotateX: -90, opacity: 0 }], [54, { perspective: 1000, z: -160, rotateX: -87, opacity: 1 }], [100, { perspective: 1000, z: 0, rotateX: 0 }])),
  A("skewIn", "Skew in", "entrance", 800, E.expo, kf([0, { opacity: 0, x: -60, skewX: 20 }], [100, { opacity: 1, x: 0, skewX: 0 }])),
  A("fallIn", "Fall in", "entrance", 900, E.softSpring, kf([0, { opacity: 0, y: -80, rotate: -8 }], [100, { opacity: 1, y: 0, rotate: 0 }])),
  A("dropIn", "Drop in", "entrance", 900, "bounce", kf([0, { opacity: 0, y: -240 }], [30, { opacity: 1 }], [100, { opacity: 1, y: 0 }])),
  A("floatIn", "Float in", "entrance", 1400, E.expo, kf([0, { opacity: 0, y: 20, blur: 4 }], [100, { opacity: 1, y: 0, blur: 0 }])),
  A("glitchIn", "Glitch in", "entrance", 700, E.lin, kf([0, { opacity: 0, x: -12, hue: 90 }], [20, { opacity: 1, x: 10, skewX: 12, hue: -60 }], [40, { x: -6, skewX: -8, hue: 40 }], [60, { x: 4, skewX: 4, hue: 0, clip: "inset(10% 0 40% 0)" }], [80, { x: -2, skewX: 0, clip: "inset(0 0 0 0)" }], [100, { opacity: 1, x: 0, skewX: 0, hue: 0, clip: "inset(0 0 0 0)" }])),
  A("neonOn", "Neon on", "entrance", 1400, E.lin, kf([0, { opacity: 0 }], [[10, 30, 34], { opacity: 1 }], [[12, 32], { opacity: 0.1 }], [[50, 100], { opacity: 1, brightness: 100 }], [60, { brightness: 160 }])),
  A("expandIn", "Expand in", "entrance", 900, E.expo, kf([0, { opacity: 0, letterSpacing: -12 }], [40, { opacity: 0.6 }], [100, { opacity: 1, letterSpacing: 0 }]), { hint: "Headlines" }),
  A("trackingIn", "Tracking in", "text", 800, E.expo, kf([0, { opacity: 0, letterSpacing: 24 }], [40, { opacity: 0.6 }], [100, { opacity: 1, letterSpacing: 0 }])),
  A("colorIn", "Colour in", "entrance", 1000, E.smooth, kf([0, { grayscale: 100, opacity: 0.3 }], [100, { grayscale: 0, opacity: 1 }])),
  A("developIn", "Develop (photo)", "entrance", 1600, E.smooth, kf([0, { brightness: 300, contrast: 40, saturate: 0, blur: 8 }], [100, { brightness: 100, contrast: 100, saturate: 100, blur: 0 }])),
  A("sharpenIn", "Sharpen", "entrance", 900, E.smooth, kf([0, { blur: 24, scale: 1.08 }], [100, { blur: 0, scale: 1 }])),
  A("bounceInSoft", "Soft bounce in", "entrance", 900, E.spring, kf([0, { opacity: 0, scale: 0.85, y: 20 }], [100, { opacity: 1, scale: 1, y: 0 }])),
  A("rotateInSoft", "Twist in", "entrance", 900, E.expo, kf([0, { opacity: 0, rotate: -12, scale: 0.92 }], [100, { opacity: 1, rotate: 0, scale: 1 }])),
  A("cardIn", "Card deal", "entrance", 900, E.expo, kf([0, { opacity: 0, x: 120, y: 60, rotate: 18 }], [100, { opacity: 1, x: 0, y: 0, rotate: 0 }])),
  A("rollInRight", "Roll in from right", "entrance", 1000, E.smooth, kf([0, { opacity: 0, xp: 100, rotate: 120 }], [100, { opacity: 1, xp: 0, rotate: 0 }])),
  A("radiusIn", "Round to square", "entrance", 900, E.smooth, kf([0, { opacity: 0, radius: 400, scale: 0.6 }], [100, { opacity: 1, radius: 0, scale: 1 }])),
  A("sizeIn", "Size in (width)", "entrance", 900, E.snappy, kf([0, { width: "0%", opacity: 0 }], [100, { width: "100%", opacity: 1 }]), { hint: "Changes real width (layout)" }),
];

// ---------------------------------------------------------------- reveals (clip-path, mask-like)
const reveals: CatalogAnimation[] = [
  A("wipeRight", "Wipe in →", "reveal", 900, E.expo, kf([0, { clip: "inset(0 100% 0 0)" }], [100, { clip: "inset(0 0% 0 0)" }])),
  A("wipeLeft", "Wipe in ←", "reveal", 900, E.expo, kf([0, { clip: "inset(0 0 0 100%)" }], [100, { clip: "inset(0 0 0 0%)" }])),
  A("wipeUp", "Wipe in ↑", "reveal", 900, E.expo, kf([0, { clip: "inset(100% 0 0 0)" }], [100, { clip: "inset(0% 0 0 0)" }])),
  A("wipeDown", "Wipe in ↓", "reveal", 900, E.expo, kf([0, { clip: "inset(0 0 100% 0)" }], [100, { clip: "inset(0 0 0% 0)" }])),
  A("revealUp", "Rise from a mask", "reveal", 1000, E.expo, kf([0, { clip: "inset(100% 0 0 0)", yp: 40 }], [100, { clip: "inset(0% 0 0 0)", yp: 0 }]), { hint: "Editorial headlines" }),
  A("curtainOpen", "Curtain open", "reveal", 1000, E.expo, kf([0, { clip: "inset(0 50% 0 50%)" }], [100, { clip: "inset(0 0% 0 0%)" }])),
  A("curtainOpenV", "Shutter open", "reveal", 1000, E.expo, kf([0, { clip: "inset(50% 0 50% 0)" }], [100, { clip: "inset(0% 0 0% 0)" }])),
  A("circleReveal", "Circle reveal", "reveal", 1000, E.expo, kf([0, { clip: "circle(0% at 50% 50%)" }], [100, { clip: "circle(75% at 50% 50%)" }])),
  A("circleRevealCorner", "Circle from corner", "reveal", 1100, E.expo, kf([0, { clip: "circle(0% at 0% 100%)" }], [100, { clip: "circle(150% at 0% 100%)" }])),
  A("diamondReveal", "Diamond reveal", "reveal", 1000, E.expo, kf([0, { clip: "polygon(50% 50%, 50% 50%, 50% 50%, 50% 50%)" }], [100, { clip: "polygon(50% -50%, 150% 50%, 50% 150%, -50% 50%)" }])),
  A("irisIn", "Iris in", "reveal", 900, E.smooth, kf([0, { clip: "ellipse(0% 0% at 50% 50%)", scale: 1.15 }], [100, { clip: "ellipse(80% 80% at 50% 50%)", scale: 1 }])),
  A("blindsIn", "Diagonal wipe", "reveal", 1000, E.expo, kf([0, { clip: "polygon(0 0, 0 0, 0 0, 0 0)" }], [100, { clip: "polygon(0 0, 200% 0, 0 200%, 0 0)" }])),
  A("splitReveal", "Split reveal", "reveal", 1000, E.expo, kf([0, { clip: "polygon(0 0, 0 0, 0 100%, 0 100%)", x: -30 }], [100, { clip: "polygon(0 0, 100% 0, 100% 100%, 0 100%)", x: 0 }])),
  A("roundedReveal", "Rounded reveal", "reveal", 1100, E.expo, kf([0, { clip: "inset(40% 30% round 999px)", scale: 0.9 }], [100, { clip: "inset(0% 0% round 0px)", scale: 1 }])),
];

// ---------------------------------------------------------------- exits
const exits: CatalogAnimation[] = [
  A("backOutDown", "Back out down", "exit", 1000, E.smooth, kf([0, { scale: 1, opacity: 1 }], [20, { y: 0, scale: 0.7, opacity: 0.7 }], [100, { y: 700, scale: 0.7, opacity: 0.7 }])),
  A("backOutLeft", "Back out left", "exit", 1000, E.smooth, kf([0, { scale: 1, opacity: 1 }], [20, { x: 0, scale: 0.7, opacity: 0.7 }], [100, { x: -big, scale: 0.7, opacity: 0.7 }])),
  A("backOutRight", "Back out right", "exit", 1000, E.smooth, kf([0, { scale: 1, opacity: 1 }], [20, { x: 0, scale: 0.7, opacity: 0.7 }], [100, { x: big, scale: 0.7, opacity: 0.7 }])),
  A("backOutUp", "Back out up", "exit", 1000, E.smooth, kf([0, { scale: 1, opacity: 1 }], [20, { y: 0, scale: 0.7, opacity: 0.7 }], [100, { y: -700, scale: 0.7, opacity: 0.7 }])),
  A("bounceOut", "Bounce out", "exit", 750, E.smooth, kf([0, { scale: 1 }], [20, { scale: 0.9 }], [[50, 55], { opacity: 1, scale: 1.1 }], [100, { opacity: 0, scale: 0.3 }])),
  A("bounceOutDown", "Bounce out down", "exit", 1000, E.smooth, kf([20, { y: 10, scaleY: 0.985 }], [[40, 45], { opacity: 1, y: -20, scaleY: 0.9 }], [100, { opacity: 0, y: big, scaleY: 3 }])),
  A("bounceOutLeft", "Bounce out left", "exit", 1000, E.smooth, kf([20, { opacity: 1, x: 20, scaleX: 0.9 }], [100, { opacity: 0, x: -big, scaleX: 2 }])),
  A("bounceOutRight", "Bounce out right", "exit", 1000, E.smooth, kf([20, { opacity: 1, x: -20, scaleX: 0.9 }], [100, { opacity: 0, x: big, scaleX: 2 }])),
  A("bounceOutUp", "Bounce out up", "exit", 1000, E.smooth, kf([20, { y: -10, scaleY: 0.985 }], [[40, 45], { opacity: 1, y: 20, scaleY: 0.9 }], [100, { opacity: 0, y: -big, scaleY: 3 }])),
  A("fadeOut", "Fade out", "exit", 600, E.smooth, kf([0, { opacity: 1 }], [100, { opacity: 0 }])),
  A("fadeOutDown", "Fade out down", "exit", 700, E.smooth, kf([0, { opacity: 1 }], [100, { opacity: 0, yp: 100 }])),
  A("fadeOutDownBig", "Fade out down (far)", "exit", 900, E.smooth, kf([0, { opacity: 1 }], [100, { opacity: 0, y: big }])),
  A("fadeOutLeft", "Fade out left", "exit", 700, E.smooth, kf([0, { opacity: 1 }], [100, { opacity: 0, xp: -100 }])),
  A("fadeOutLeftBig", "Fade out left (far)", "exit", 900, E.smooth, kf([0, { opacity: 1 }], [100, { opacity: 0, x: -big }])),
  A("fadeOutRight", "Fade out right", "exit", 700, E.smooth, kf([0, { opacity: 1 }], [100, { opacity: 0, xp: 100 }])),
  A("fadeOutRightBig", "Fade out right (far)", "exit", 900, E.smooth, kf([0, { opacity: 1 }], [100, { opacity: 0, x: big }])),
  A("fadeOutUp", "Fade out up", "exit", 700, E.smooth, kf([0, { opacity: 1 }], [100, { opacity: 0, yp: -100 }])),
  A("fadeOutUpBig", "Fade out up (far)", "exit", 900, E.smooth, kf([0, { opacity: 1 }], [100, { opacity: 0, y: -big }])),
  A("fadeOutTopLeft", "Fade out to top left", "exit", 700, E.smooth, kf([0, { opacity: 1, xp: 0, yp: 0 }], [100, { opacity: 0, xp: -100, yp: -100 }])),
  A("fadeOutTopRight", "Fade out to top right", "exit", 700, E.smooth, kf([0, { opacity: 1, xp: 0, yp: 0 }], [100, { opacity: 0, xp: 100, yp: -100 }])),
  A("fadeOutBottomLeft", "Fade out to bottom left", "exit", 700, E.smooth, kf([0, { opacity: 1, xp: 0, yp: 0 }], [100, { opacity: 0, xp: -100, yp: 100 }])),
  A("fadeOutBottomRight", "Fade out to bottom right", "exit", 700, E.smooth, kf([0, { opacity: 1, xp: 0, yp: 0 }], [100, { opacity: 0, xp: 100, yp: 100 }])),
  A("flipOutX", "Flip out (X)", "exit", 750, E.smooth, kf([0, { perspective: 400, rotateX: 0 }], [30, { perspective: 400, rotateX: -20, opacity: 1 }], [100, { perspective: 400, rotateX: 90, opacity: 0 }])),
  A("flipOutY", "Flip out (Y)", "exit", 750, E.smooth, kf([0, { perspective: 400, rotateY: 0 }], [30, { perspective: 400, rotateY: -15, opacity: 1 }], [100, { perspective: 400, rotateY: 90, opacity: 0 }])),
  A("lightSpeedOutRight", "Light speed out right", "exit", 800, "easeIn", kf([0, { opacity: 1 }], [100, { xp: 100, skewX: 30, opacity: 0 }])),
  A("lightSpeedOutLeft", "Light speed out left", "exit", 800, "easeIn", kf([0, { opacity: 1 }], [100, { xp: -100, skewX: -30, opacity: 0 }])),
  A("rotateOut", "Rotate out", "exit", 1000, E.smooth, kf([0, { opacity: 1 }], [100, { rotate: 200, opacity: 0 }])),
  A("rotateOutDownLeft", "Rotate out down-left", "exit", 1000, E.smooth, kf([0, { opacity: 1 }], [100, { rotate: 45, opacity: 0 }]), { origin: "left bottom" }),
  A("rotateOutDownRight", "Rotate out down-right", "exit", 1000, E.smooth, kf([0, { opacity: 1 }], [100, { rotate: -45, opacity: 0 }]), { origin: "right bottom" }),
  A("rotateOutUpLeft", "Rotate out up-left", "exit", 1000, E.smooth, kf([0, { opacity: 1 }], [100, { rotate: -45, opacity: 0 }]), { origin: "left bottom" }),
  A("rotateOutUpRight", "Rotate out up-right", "exit", 1000, E.smooth, kf([0, { opacity: 1 }], [100, { rotate: 90, opacity: 0 }]), { origin: "right bottom" }),
  A("hinge", "Hinge (falls off)", "exit", 2000, E.io, kf([0, { rotate: 0 }], [[20, 60], { rotate: 80 }], [[40, 80], { rotate: 60, opacity: 1 }], [100, { y: 700, opacity: 0 }]), { origin: "top left" }),
  A("rollOut", "Roll out", "exit", 1000, E.smooth, kf([0, { opacity: 1 }], [100, { opacity: 0, xp: 100, rotate: 120 }])),
  A("zoomOut", "Zoom out", "exit", 700, E.smooth, kf([0, { opacity: 1 }], [50, { opacity: 0, scale: 0.3 }], [100, { opacity: 0, scale: 0.3 }])),
  A("zoomOutDown", "Zoom out down", "exit", 1000, E.inn, kf([40, { opacity: 1, scale: 0.475, y: -60 }], [100, { opacity: 0, scale: 0.1, y: big }]), { origin: "center bottom" }),
  A("zoomOutLeft", "Zoom out left", "exit", 1000, E.smooth, kf([40, { opacity: 1, scale: 0.475, x: 42 }], [100, { opacity: 0, scale: 0.1, x: -big }]), { origin: "left center" }),
  A("zoomOutRight", "Zoom out right", "exit", 1000, E.smooth, kf([40, { opacity: 1, scale: 0.475, x: -42 }], [100, { opacity: 0, scale: 0.1, x: big }]), { origin: "right center" }),
  A("zoomOutUp", "Zoom out up", "exit", 1000, E.inn, kf([40, { opacity: 1, scale: 0.475, y: 60 }], [100, { opacity: 0, scale: 0.1, y: -big }]), { origin: "center bottom" }),
  A("slideOutDown", "Slide out down", "exit", 700, E.smooth, kf([0, { yp: 0 }], [100, { yp: 100 }])),
  A("slideOutLeft", "Slide out left", "exit", 700, E.smooth, kf([0, { xp: 0 }], [100, { xp: -100 }])),
  A("slideOutRight", "Slide out right", "exit", 700, E.smooth, kf([0, { xp: 0 }], [100, { xp: 100 }])),
  A("slideOutUp", "Slide out up", "exit", 700, E.smooth, kf([0, { yp: 0 }], [100, { yp: -100 }])),
  A("blurOut", "Blur out", "exit", 700, "easeIn", kf([0, { opacity: 1, blur: 0 }], [100, { opacity: 0, blur: 16, scale: 0.96 }])),
  A("puffOut", "Puff out", "exit", 600, E.smooth, kf([0, { opacity: 1, scale: 1, blur: 0 }], [100, { opacity: 0, scale: 2, blur: 4 }])),
  A("scaleOut", "Scale out", "exit", 500, E.snappy, kf([0, { opacity: 1, scale: 1 }], [100, { opacity: 0, scale: 0.85 }])),
  A("wipeOutRight", "Wipe out →", "exit", 800, E.expo, kf([0, { clip: "inset(0 0 0 0%)" }], [100, { clip: "inset(0 0 0 100%)" }])),
  A("wipeOutLeft", "Wipe out ←", "exit", 800, E.expo, kf([0, { clip: "inset(0 0% 0 0)" }], [100, { clip: "inset(0 100% 0 0)" }])),
  A("wipeOutUp", "Wipe out ↑", "exit", 800, E.expo, kf([0, { clip: "inset(0 0 0% 0)" }], [100, { clip: "inset(0 0 100% 0)" }])),
  A("wipeOutDown", "Wipe out ↓", "exit", 800, E.expo, kf([0, { clip: "inset(0% 0 0 0)" }], [100, { clip: "inset(100% 0 0 0)" }])),
  A("circleClose", "Circle close", "exit", 900, E.expo, kf([0, { clip: "circle(75% at 50% 50%)" }], [100, { clip: "circle(0% at 50% 50%)" }])),
  A("curtainClose", "Curtain close", "exit", 900, E.expo, kf([0, { clip: "inset(0 0% 0 0%)" }], [100, { clip: "inset(0 50% 0 50%)" }])),
  A("glitchOut", "Glitch out", "exit", 600, E.lin, kf([0, { opacity: 1, x: 0 }], [30, { x: 8, skewX: -10, hue: 60 }], [60, { x: -10, skewX: 10, clip: "inset(30% 0 20% 0)", hue: -60 }], [100, { opacity: 0, x: 20, clip: "inset(50% 0 50% 0)" }])),
  A("slitOutV", "Slit out", "exit", 700, "easeIn", kf([0, { perspective: 1000, z: 0, rotateY: 0, opacity: 1 }], [54, { perspective: 1000, z: -160, rotateY: 87, opacity: 1 }], [100, { perspective: 1000, z: -800, rotateY: 90, opacity: 0 }])),
  A("fallAway", "Fall away", "exit", 900, "easeIn", kf([0, { opacity: 1, y: 0, rotate: 0 }], [100, { opacity: 0, y: 300, rotate: 24 }])),
  A("swingOutTop", "Swing out top", "exit", 700, "easeIn", kf([0, { perspective: 800, rotateX: 0, opacity: 1 }], [100, { perspective: 800, rotateX: -100, opacity: 0 }]), { origin: "top center" }),
];

// ---------------------------------------------------------------- ambient loops
const loops: CatalogAnimation[] = [
  A("spin", "Spin", "loop", 2400, E.lin, kf([0, { rotate: 0 }], [100, { rotate: 360 }])),
  A("spinReverse", "Spin backwards", "loop", 2400, E.lin, kf([0, { rotate: 0 }], [100, { rotate: -360 }])),
  A("spinSlow", "Slow spin", "loop", 18000, E.lin, kf([0, { rotate: 0 }], [100, { rotate: 360 }]), { hint: "Badges, orbit text" }),
  A("spin3d", "Spin in 3D", "loop", 4000, E.lin, kf([0, { perspective: 800, rotateY: 0 }], [100, { perspective: 800, rotateY: 360 }])),
  A("float", "Float", "loop", 3200, E.io, kf([[0, 100], { y: 0 }], [50, { y: -12 }])),
  A("floatX", "Drift sideways", "loop", 4000, E.io, kf([[0, 100], { x: 0 }], [50, { x: 14 }])),
  A("bob", "Bob", "loop", 2000, E.io, kf([[0, 100], { y: 0, rotate: 0 }], [50, { y: -6, rotate: 2 }])),
  A("levitate", "Levitate", "loop", 4200, E.io, kf([[0, 100], { y: 0, shadow: "0 18px 30px -12px rgba(0,0,0,.35)" }], [50, { y: -16, shadow: "0 34px 40px -18px rgba(0,0,0,.18)" }])),
  A("sway", "Sway", "loop", 3000, E.io, kf([[0, 100], { rotate: -4 }], [50, { rotate: 4 }]), { origin: "bottom center" }),
  A("pendulum", "Pendulum", "loop", 2200, E.io, kf([[0, 100], { rotate: -18 }], [50, { rotate: 18 }]), { origin: "top center" }),
  A("rock", "Rock", "loop", 1600, E.io, kf([[0, 100], { rotate: -3 }], [50, { rotate: 3 }])),
  A("orbit", "Orbit", "loop", 6000, E.lin, kf([0, { x: 30, y: 0 }], [12.5, { x: 21, y: 21 }], [25, { x: 0, y: 30 }], [37.5, { x: -21, y: 21 }], [50, { x: -30, y: 0 }], [62.5, { x: -21, y: -21 }], [75, { x: 0, y: -30 }], [87.5, { x: 21, y: -21 }], [100, { x: 30, y: 0 }])),
  A("figure8", "Figure eight", "loop", 7000, E.lin, kf([0, { x: 0, y: 0 }], [25, { x: 24, y: -12 }], [50, { x: 0, y: 0 }], [75, { x: -24, y: 12 }], [100, { x: 0, y: 0 }])),
  A("wander", "Wander", "loop", 12000, E.io, kf([[0, 100], { x: 0, y: 0, rotate: 0 }], [25, { x: 20, y: -14, rotate: 3 }], [50, { x: -10, y: -24, rotate: -2 }], [75, { x: -22, y: 6, rotate: 2 }]), { hint: "Blobs, background shapes" }),
  A("breathe", "Breathe", "loop", 3600, E.io, kf([[0, 100], { opacity: 1, scale: 1 }], [50, { opacity: 0.72, scale: 0.97 }])),
  A("pulseLoop", "Pulse", "loop", 1600, E.io, kf([[0, 100], { scale: 1 }], [50, { scale: 1.06 }])),
  A("pulseRing", "Pulse ring", "loop", 1800, "easeOut", kf([0, { shadow: "0 0 0 0 color-mix(in srgb, currentColor 45%, transparent)" }], [100, { shadow: "0 0 0 18px color-mix(in srgb, currentColor 0%, transparent)" }]), { hint: "Live dots, CTAs" }),
  A("heartbeatLoop", "Heartbeat", "loop", 1300, E.io, kf([0, { scale: 1 }], [14, { scale: 1.3 }], [28, { scale: 1 }], [42, { scale: 1.3 }], [[70, 100], { scale: 1 }])),
  A("wave", "Wave (hand)", "loop", 2400, E.io, kf([[0, 60, 100], { rotate: 0 }], [10, { rotate: 14 }], [20, { rotate: -8 }], [30, { rotate: 14 }], [40, { rotate: -4 }], [50, { rotate: 10 }]), { origin: "70% 70%" }),
  A("jellyLoop", "Jelly", "loop", 2000, E.io, kf([[0, 100], { scaleX: 1, scaleY: 1 }], [30, { scaleX: 1.08, scaleY: 0.92 }], [60, { scaleX: 0.95, scaleY: 1.05 }])),
  A("tilt3dLoop", "Tilt around (3D)", "loop", 6000, E.io, kf([[0, 100], { perspective: 900, rotateX: 8, rotateY: -10 }], [50, { perspective: 900, rotateX: -8, rotateY: 10 }])),
  A("flipLoop", "Flip over (loop)", "loop", 3000, E.io, kf([0, { perspective: 800, rotateY: 0 }], [[40, 50], { perspective: 800, rotateY: 180 }], [[90, 100], { perspective: 800, rotateY: 360 }])),
  A("marqueeX", "Marquee (own width)", "loop", 14000, E.lin, kf([0, { xp: 0 }], [100, { xp: -50 }]), { hint: "Put two copies inside" }),
  A("marqueeY", "Vertical marquee", "loop", 14000, E.lin, kf([0, { yp: 0 }], [100, { yp: -50 }])),
  A("hueCycle", "Hue cycle", "background", 8000, E.lin, kf([0, { hue: 0 }], [100, { hue: 360 }])),
  A("gradientPan", "Moving gradient", "background", 8000, E.io, kf([[0, 100], { bgPos: "0% 50%", bgSize: "300% 300%" }], [50, { bgPos: "100% 50%", bgSize: "300% 300%" }]), { hint: "Give it a gradient fill" }),
  A("shimmer", "Shimmer", "background", 2200, E.lin, kf([0, { bgPos: "-200% 0", bgSize: "200% 100%" }], [100, { bgPos: "200% 0", bgSize: "200% 100%" }]), { hint: "Skeletons, shiny text" }),
  A("aurora", "Aurora", "background", 14000, E.io, kf([[0, 100], { bgPos: "0% 0%", bgSize: "200% 200%", hue: 0 }], [33, { bgPos: "100% 30%", bgSize: "200% 200%", hue: 25 }], [66, { bgPos: "40% 100%", bgSize: "200% 200%", hue: -20 }])),
  A("glowLoop", "Glow", "loop", 2400, E.io, kf([[0, 100], { shadow: "0 0 0 0 rgba(255,255,255,0)" }], [50, { shadow: "0 0 36px 6px color-mix(in srgb, currentColor 40%, transparent)" }])),
  A("textGlow", "Text glow", "text", 2400, E.io, kf([[0, 100], { textShadow: "0 0 0 transparent" }], [50, { textShadow: "0 0 18px currentColor" }])),
  A("blinkLoop", "Blink", "loop", 1000, E.lin, kf([[0, 49, 100], { opacity: 1 }], [[50, 99], { opacity: 0 }]), { hint: "Carets, recording dots" }),
  A("flickerLoop", "Neon flicker", "loop", 3000, E.lin, kf([[0, 19, 21, 23, 25, 54, 56, 100], { opacity: 1 }], [[20, 24, 55], { opacity: 0.25 }])),
  A("glitchLoop", "Glitch", "loop", 2400, E.lin, kf([[0, 88, 100], { x: 0, skewX: 0, hue: 0, clip: "inset(0 0 0 0)" }], [90, { x: -6, skewX: 10, hue: 80, clip: "inset(20% 0 50% 0)" }], [93, { x: 6, skewX: -8, hue: -60, clip: "inset(60% 0 10% 0)" }], [96, { x: -3, skewX: 4, hue: 30, clip: "inset(40% 0 30% 0)" }])),
  A("morphRadius", "Squircle morph", "loop", 6000, E.io, kf([[0, 100], { radius: 24 }], [50, { radius: 200 }])),
  A("weightPulse", "Weight pulse (variable font)", "text", 2400, E.io, kf([[0, 100], { weight: 300 }], [50, { weight: 800 }])),
  A("spacingBreathe", "Letter breathe", "text", 3000, E.io, kf([[0, 100], { letterSpacing: 0 }], [50, { letterSpacing: 4 }])),
  A("colorCycle", "Colour cycle", "loop", 6000, E.lin, kf([0, { color: "color.primary" }], [50, { color: "color.accent" }], [100, { color: "color.primary" }])),
  A("bgCycle", "Background cycle", "background", 8000, E.lin, kf([0, { background: "color.primary" }], [50, { background: "color.accent" }], [100, { background: "color.primary" }])),
  A("scanline", "Scan line", "loop", 2400, E.lin, kf([0, { clip: "inset(0 0 100% 0)" }], [50, { clip: "inset(0 0 0% 0)" }], [100, { clip: "inset(100% 0 0 0)" }])),
  A("typingSteps", "Type out (one line)", "text", 2400, { type: "bezier", x1: 0.5, y1: 0, x2: 0.5, y2: 1 }, kf([0, { width: "0ch" }], [100, { width: "100%" }]), { hint: "Pair with No wrap + overflow hidden" }),
];

// ---------------------------------------------------------------- SVG
const svg: CatalogAnimation[] = [
  A("drawIn", "Draw lines in", "svg", 1800, E.io, kf([0, { draw: 0 }], [100, { draw: 1 }]), { hint: "SVG / icon strokes" }),
  A("drawOut", "Erase lines", "svg", 1200, E.io, kf([0, { draw: 1 }], [100, { draw: 0 }])),
  A("drawLoop", "Draw + erase (loop)", "svg", 3200, E.io, kf([0, { draw: 0 }], [[45, 55], { draw: 1 }], [100, { draw: 0 }])),
  A("drawFill", "Draw then fill", "svg", 2400, E.io, kf([0, { draw: 0, opacity: 1 }], [70, { draw: 1 }], [100, { draw: 1 }])),
  A("strokePulse", "Stroke colour pulse", "svg", 2000, E.io, kf([[0, 100], { stroke: "currentColor" }], [50, { stroke: "color.accent" }])),
  A("fillIn", "Fill colour in", "svg", 1200, E.smooth, kf([0, { fill: "transparent" }], [100, { fill: "currentColor" }])),
];

// ---------------------------------------------------------------- text (great with word / letter reveals)
const text: CatalogAnimation[] = [
  A("letterDrop", "Letters drop", "text", 700, E.spring, kf([0, { opacity: 0, y: -40, rotate: -10 }], [100, { opacity: 1, y: 0, rotate: 0 }])),
  A("wordRise", "Words rise", "text", 900, E.expo, kf([0, { opacity: 0, yp: 110 }], [100, { opacity: 1, yp: 0 }])),
  A("letterFlip", "Letters flip", "text", 700, E.back, kf([0, { perspective: 600, rotateX: -90, opacity: 0 }], [100, { perspective: 600, rotateX: 0, opacity: 1 }]), { origin: "center bottom" }),
  A("letterSpin", "Letters spin in", "text", 800, E.back, kf([0, { rotate: -180, scale: 0, opacity: 0 }], [100, { rotate: 0, scale: 1, opacity: 1 }])),
  A("blurWords", "Words blur in", "text", 800, "easeOut", kf([0, { opacity: 0, blur: 10, y: 8 }], [100, { opacity: 1, blur: 0, y: 0 }])),
  A("typeIn", "Type in (pieces)", "text", 1, E.lin, kf([0, { opacity: 0 }], [99, { opacity: 0 }], [100, { opacity: 1 }]), { hint: "Letters + small stagger = typing" }),
  A("waveIn", "Wave in", "text", 900, E.spring, kf([0, { opacity: 0, y: 30, scaleY: 1.4 }], [100, { opacity: 1, y: 0, scaleY: 1 }])),
  A("scatterIn", "Scatter in", "text", 1000, E.expo, kf([0, { opacity: 0, x: -40, y: 30, rotate: -40, blur: 4 }], [100, { opacity: 1, x: 0, y: 0, rotate: 0, blur: 0 }])),
  A("zoomLetters", "Letters zoom in", "text", 600, E.back, kf([0, { opacity: 0, scale: 3, blur: 6 }], [100, { opacity: 1, scale: 1, blur: 0 }])),
  A("slideMask", "Slide out of a line", "text", 800, E.expo, kf([0, { yp: 100, clip: "inset(0 0 100% 0)" }], [100, { yp: 0, clip: "inset(0 0 0% 0)" }])),
  A("highlightSweep", "Highlighter sweep", "text", 900, E.expo, kf([0, { bgSize: "0% 40%", bgPos: "0 88%" }], [100, { bgSize: "100% 40%", bgPos: "0 88%" }]), { hint: "Give the text a background image or gradient" }),
  A("underlineGrow", "Underline grows", "hover", 400, E.snappy, kf([0, { bgSize: "0% 2px", bgPos: "0 100%" }], [100, { bgSize: "100% 2px", bgPos: "0 100%" }])),
];

// ---------------------------------------------------------------- hover-sized moves
const hover: CatalogAnimation[] = [
  A("hoverLift", "Lift", "hover", 300, E.snappy, kf([0, { y: 0 }], [100, { y: -6, shadow: "0 18px 40px -16px rgba(0,0,0,.35)" }]), { hint: "Plays forward while hovered" }),
  A("hoverGrow", "Grow", "hover", 300, E.snappy, kf([0, { scale: 1 }], [100, { scale: 1.05 }])),
  A("hoverShrink", "Shrink", "hover", 250, E.snappy, kf([0, { scale: 1 }], [100, { scale: 0.95 }])),
  A("hoverTilt", "Tilt", "hover", 350, E.snappy, kf([0, { rotate: 0 }], [100, { rotate: -3 }])),
  A("hoverSkew", "Skew", "hover", 350, E.snappy, kf([0, { skewX: 0 }], [100, { skewX: -8 }])),
  A("hoverFloat", "Float (while hovered)", "hover", 1600, E.io, kf([[0, 100], { y: -4 }], [50, { y: -10 }]), { iterations: "infinite" }),
  A("hoverBuzz", "Buzz", "hover", 150, E.lin, kf([[0, 100], { x: 0, rotate: 0 }], [50, { x: 2, rotate: 1 }]), { iterations: "infinite" }),
  A("hoverWobble", "Wobble", "hover", 900, E.io, kf([0, { x: 0 }], [16, { x: -10, skewX: -6 }], [33, { x: 6, skewX: 4 }], [50, { x: -4, skewX: -2 }], [66, { x: 2 }], [100, { x: 0, skewX: 0 }])),
  A("hoverPush", "Push", "hover", 300, E.snappy, kf([0, { scale: 1 }], [50, { scale: 0.9 }], [100, { scale: 1 }])),
  A("hoverPop", "Pop", "hover", 300, E.back, kf([0, { scale: 1 }], [50, { scale: 1.12 }], [100, { scale: 1 }])),
  A("hoverGlow", "Glow", "hover", 400, E.smooth, kf([0, { shadow: "0 0 0 0 transparent" }], [100, { shadow: "0 0 28px 2px color-mix(in srgb, currentColor 45%, transparent)" }])),
  A("hoverShine", "Shine sweep", "hover", 900, E.smooth, kf([0, { bgPos: "-150% 0", bgSize: "250% 100%" }], [100, { bgPos: "150% 0", bgSize: "250% 100%" }]), { hint: "Needs a gradient fill with a light band" }),
  A("hoverBrighten", "Brighten", "hover", 300, E.smooth, kf([0, { brightness: 100 }], [100, { brightness: 115 }])),
  A("hoverGrayscaleOff", "Colour on hover", "hover", 400, E.smooth, kf([0, { grayscale: 100 }], [100, { grayscale: 0 }])),
  A("hoverForward", "Nudge forward", "hover", 300, E.snappy, kf([0, { x: 0 }], [100, { x: 6 }])),
  A("hoverBack", "Nudge back", "hover", 300, E.snappy, kf([0, { x: 0 }], [100, { x: -6 }])),
  A("hoverSink", "Sink", "hover", 300, E.snappy, kf([0, { y: 0 }], [100, { y: 4 }])),
  A("hoverRotate", "Rotate a bit", "hover", 400, E.snappy, kf([0, { rotate: 0 }], [100, { rotate: 8 }])),
  A("hoverSpin", "Spin", "hover", 600, E.io, kf([0, { rotate: 0 }], [100, { rotate: 360 }])),
  A("hoverFlip", "Flip (3D)", "hover", 700, E.io, kf([0, { perspective: 600, rotateY: 0 }], [100, { perspective: 600, rotateY: 180 }])),
];

export const MOTION_CATALOG: CatalogAnimation[] = [...attention, ...entrances, ...reveals, ...text, ...svg, ...exits, ...loops, ...hover];
const BY_ID = new Map(MOTION_CATALOG.map((a) => [a.id, a]));
if (BY_ID.size !== MOTION_CATALOG.length) throw new Error("motion catalog: duplicate ids");

export const CATALOG_PREFIX = "cat:";
export const catalogRef = (id: string) => `${CATALOG_PREFIX}${id}`;
export const isCatalogRef = (ref: string | undefined): ref is string => !!ref && ref.startsWith(CATALOG_PREFIX);
export const catalogEntry = (ref: string | undefined): CatalogAnimation | undefined => (isCatalogRef(ref) ? BY_ID.get(ref.slice(CATALOG_PREFIX.length)) : ref ? BY_ID.get(ref) : undefined);

/** A catalog entry as a (read-only) library animation with id "cat:<id>". */
export function catalogAnimation(ref: string): MotionAnimation | undefined {
  const c = catalogEntry(ref);
  if (!c) return undefined;
  return { id: catalogRef(c.id), name: c.name, duration: c.duration, easing: c.easing, iterations: c.iterations ?? 1, direction: c.direction ?? "normal", keyframes: c.keyframes.map((k) => ({ ...k })), ...(c.origin ? { origin: c.origin } : {}) };
}

export const CATALOG_LABELS: Record<CatalogCategory, string> = {
  entrance: "Entrances", reveal: "Reveals (masks + wipes)", text: "Text", "3d": "3D", svg: "SVG lines", attention: "Attention",
  exit: "Exits", loop: "Loops", background: "Backgrounds + colour", hover: "Hover",
};
/** Which categories each picker offers (everything is allowed everywhere; these are the sensible ones first). */
export const CATALOG_USE: Record<"appear" | "exit" | "loop" | "hover" | "page" | "play" | "scroll", CatalogCategory[]> = {
  appear: ["entrance", "reveal", "text", "3d", "svg", "attention"],
  exit: ["exit"],
  loop: ["loop", "background", "attention", "text", "svg", "3d"],
  hover: ["hover", "attention", "3d", "background"],
  page: ["entrance", "reveal", "3d", "exit"],
  play: ["attention", "entrance", "exit", "reveal", "3d", "svg", "text", "loop", "background", "hover"],
  scroll: ["entrance", "reveal", "3d", "svg", "background", "text", "loop", "exit"],
};

/** Grouped picker options: "cat:<id>" values. */
export function catalogOptions(use: keyof typeof CATALOG_USE): { group: string; options: { value: string; label: string }[] }[] {
  return CATALOG_USE[use].map((cat) => ({ group: CATALOG_LABELS[cat], options: MOTION_CATALOG.filter((a) => a.category === cat).map((a) => ({ value: catalogRef(a.id), label: a.name })) })).filter((g) => g.options.length);
}
