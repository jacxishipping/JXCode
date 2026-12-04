import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ANIMATION_TEMPLATES, addAnimation, addKeyframe, animationUsage, createNode, createProject, easingCss, insertNode, keyframesCss, loopKeyframesCss, motionIssues,
  parseScrollSpec, playableAnimation, webKeyframes, removeAnimation, removeKeyframe, scrollSpec, setEffects, springDuration, updateKeyframe, validateProject, type Project,
} from "../packages/core/src/index.ts";
import { compileReact } from "../packages/compiler-react/src/index.ts";
import { effectAttrs, nodeRules, projectNodeCss } from "../packages/compiler-react/src/css.ts";
import { kineticProject } from "./fixtures/v09a.ts";

test("easing: presets are curves, springs + bounce become linear()", () => {
  assert.equal(easingCss("snappy"), "cubic-bezier(.16,1,.3,1)");
  assert.equal(easingCss({ type: "bezier", x1: 0.1, y1: 0.2, x2: 0.3, y2: 1 }), "cubic-bezier(0.1,0.2,0.3,1)");
  assert.match(easingCss({ type: "spring", stiffness: 180, damping: 10 }), /^linear\(0, .*1\)$/);
  assert.match(easingCss("bounce"), /^linear\(/);
  const wobbly = springDuration({ type: "spring", stiffness: 180, damping: 10 }), stiff = springDuration({ type: "spring", stiffness: 320, damping: 28 });
  assert.ok(wobbly > stiff && stiff >= 150, `${wobbly} vs ${stiff}`);
});

test("keyframes: partner values fill in, loops move through --lp-* variables", () => {
  const a = { keyframes: [{ at: 0, opacity: 0, y: 20 }, { at: 60, x: 10 }, { at: 100, opacity: 1, y: 0, x: 0 }] };
  const css = keyframesCss(a, "nb-a-t");
  // The last frame's "back to normal" values are left out, so the layer lands on its own style (no snap at the end).
  assert.match(css, /^@keyframes nb-a-t\{0%\{opacity:0;translate:0px 20px\}60%\{translate:10px 8px\}\}$/);
  assert.match(keyframesCss({ keyframes: [{ at: 0, opacity: 0 }, { at: 100, opacity: 0.5, y: 0, rotate: 8 }] }, "e"), /100%\{opacity:0\.5;rotate:8deg\}/, "a real end value stays");
  const wk = webKeyframes({ keyframes: [{ at: 0, opacity: 0, scale: 0.6 }, { at: 100, opacity: 1, scale: 1 }] });
  assert.deepEqual(wk[1], { offset: 1 }, "Web Animations: implicit end = the layer's own style");
  assert.equal(loopKeyframesCss({ keyframes: [{ at: 0, y: 0, rotate: 0 }, { at: 100, y: -12, rotate: 8 }] }, "nb-loop-x"), "@keyframes nb-loop-x{0%{--lp-y:0px;--lp-r:0deg}100%{--lp-y:-12px;--lp-r:8deg}}");
  const pa = playableAnimation({ id: "a", name: "A", duration: 500, easing: "easeOut", keyframes: [{ at: 0, scale: 0.5 }, { at: 100, scale: 1 }] });
  assert.deepEqual(pa.keyframes[0], { easing: "cubic-bezier(0,0,.2,1)", offset: 0, scale: "0.5" });
});

test("library: keyframe edits, deleting cleans every reference", () => {
  let p: Project = createProject("m");
  const made = addAnimation(p, "Pop", ANIMATION_TEMPLATES.find((t) => t.id === "popIn")); p = made.project;
  p = addKeyframe(p, made.id, 50);
  assert.deepEqual(p.motion!.animations[0]!.keyframes.map((k) => k.at), [0, 50, 100]);
  assert.equal(p.motion!.animations[0]!.keyframes[1]!.opacity, 0.5, "new keyframe starts from the in-between value");
  p = updateKeyframe(p, made.id, 1, { at: 40, rotate: 12 });
  assert.equal(p.motion!.animations[0]!.keyframes[1]!.rotate, 12);
  p = removeKeyframe(p, made.id, 1);
  assert.equal(p.motion!.animations[0]!.keyframes.length, 2);
  assert.equal(removeKeyframe(p, made.id, 0), p, "keeps at least two keyframes");
  p = insertNode(p, p.pages[0]!.root.id, createNode("element.heading", { id: "h", effects: { appear: { preset: "fade", duration: 600, delay: 0, animation: made.id }, loop: { preset: "custom", animation: made.id, duration: 900 } } }));
  p = { ...p, logic: { ...p.logic, actions: [{ id: "act", name: "Go", steps: [{ kind: "playAnimation", target: "h", animation: made.id }] }] } };
  assert.deepEqual(animationUsage(p, made.id), { layers: 1, steps: 1 });
  const q = removeAnimation(p, made.id);
  const h = q.pages[0]!.root.children!.find((n) => n.id === "h")!;
  assert.equal(h.effects?.appear?.animation, undefined); assert.equal(h.effects?.loop, undefined);
  assert.ok(motionIssues(q).some((i) => i.level === "error" && /needs an animation/.test(i.message)));
});

test("scroll specs round-trip; effect attributes for the runtime", () => {
  const fx = { from: { opacity: 0, y: 80 }, to: { opacity: 1, y: 0 }, start: 100, end: 50, source: "scene" as const };
  assert.equal(scrollSpec(fx), "o0>1 y80>0 @100-50 ~");
  assert.deepEqual(parseScrollSpec(scrollSpec(fx)), fx);
  const n = createNode("element.text", { id: "t", effects: { appear: { preset: "slideUp", duration: 500, delay: 100, split: "words", stagger: 30 }, pointer: { kind: "tilt", strength: 0.5, glare: true }, drag: { axis: "x", bounds: "none" }, cursor: { label: 'Say "hi"' } } });
  assert.deepEqual(effectAttrs(n, new Set(["t"])), { "data-appear": "600", "data-stagger": "30", "data-pointer": "tilt:0.5:g", "data-drag": "x:none", "data-cursor-label": "Say hi", "data-mid": "t" });
});

test("css: movers get the composed transform, static 3D merges across breakpoints, reduced motion wraps loops", () => {
  const mover = createNode("element.image", { id: "m", style: { rotateY: 20 }, responsive: { phone: { rotateX: 10 } }, effects: { loop: { preset: "float", duration: 0 }, scroll: { from: { opacity: 0 }, to: { opacity: 1 }, start: 100, end: 50 } } });
  const live = nodeRules(mover);
  assert.match(live, /\.n-m\{[^}]*--nb-3d:rotateY\(20deg\)/);
  assert.doesNotMatch(live, /transform:var\(--nb-3d,none\)/, "movers don't use the static transform");
  assert.match(live, /\.n-m\{transform:perspective\(var\(--lp-pe,100000px\)\) translate3d\(calc\(var\(--fx-x,0px\)/);
  assert.match(live, /--nb-3d:rotateX\(10deg\) rotateY\(20deg\)/, "phone keeps the desktop Y turn");
  assert.match(live, /\.n-m\[data-scroll\]\{opacity:var\(--fx-o,1\)\}/);
  const editing = nodeRules(mover, { editing: true });
  assert.match(editing, /transform:var\(--nb-3d,none\)/); assert.doesNotMatch(editing, /nb-loop-float/, "loops don't play while editing");
  let p = createProject("r");
  p = insertNode(p, p.pages[0]!.root.id, mover);
  assert.match(projectNodeCss(p), /@media \(prefers-reduced-motion:no-preference\)\{\.n-m\{animation:nb-loop-float 3200ms/);
  assert.match(projectNodeCss(p, { motion: "ignore" }), /\n\.n-m\{animation:nb-loop-float/);
  assert.match(projectNodeCss(p), /@keyframes nb-loop-float\{0%\{--lp-y:0px\}50%\{--lp-y:-12px\}/);
  p = setEffects(p, "m", { loop: undefined });
  assert.doesNotMatch(projectNodeCss(p), /nb-loop-float/);
});

test("export: Kinetic ships the motion runtime, data, players + transitions", () => {
  const p = kineticProject();
  assert.equal(validateProject(p).filter((i) => i.level === "error").length, 0);
  const { files } = compileReact(p, undefined, { today: "2026-11-05" });
  assert.ok(files["src/runtime/fx.ts"] && files["src/runtime/players.tsx"] && files["src/motion.ts"]);
  assert.match(files["src/main.tsx"]!, /setPlayerLoaders\(\{ lottie: \(\) => import\("@lottiefiles\/dotlottie-web"\), rive: \(\) => import\("@rive-app\/canvas"\) \}\)/);
  assert.match(files["src/main.tsx"]!, /startFx\(document, \{"cursor":\{"kind":"dotRing"/);
  assert.match(files["src/logic/actions.ts"]!, /await playAnimation\("badge", ANIMATIONS\["anim_[a-z0-9]+"\], "reverse"\);/);
  assert.match(files["src/runtime/router.tsx"]!, /startViewTransition/);
  assert.match(files["src/styles/nodes.css"]!, /::view-transition-new\(root\)\{animation:nb-pt-in 360ms/);
  assert.match(files["src/pages/HomePage.tsx"]!, /<div className="nb-pin">/);
  const pkg = JSON.parse(files["package.json"]!);
  assert.ok(pkg.dependencies["@lottiefiles/dotlottie-web"] && pkg.dependencies["@rive-app/canvas"]);
  const plain = compileReact(createProject("plain")).files;
  assert.equal(plain["src/runtime/fx.ts"], undefined); assert.doesNotMatch(plain["src/runtime/router.tsx"]!, /startViewTransition/);
});

test("component variants animate (easing, own transitions, snap, glide export)", async () => {
  const { componentVariantCss } = await import("../packages/compiler-react/src/css.ts");
  const { compileReact } = await import("../packages/compiler-react/src/index.ts");
  const core = await import("../packages/core/src/index.ts");
  const { kineticProject } = await import("./fixtures/v09a.ts");
  let p = kineticProject();
  const sw = p.components!.find((c) => c.name === "Switch")!;
  const on = sw.variants.find((v) => v.name === "On")!;
  let css = componentVariantCss(p);
  assert.match(css, new RegExp(`\\.${core.componentClass(sw.id)},\\.${core.componentClass(sw.id)} \\*\\{transition-property:[^}]*width[^}]*;transition-duration:320ms;transition-timing-function:linear\\(`), "plain variants animate with the spring");
  p = core.setVariantTransition(p, sw.id, on.id, { duration: 700, easing: "back" });
  css = componentVariantCss(p);
  assert.ok(css.includes(`.${core.variantClass(sw.id, on.id)},.${core.variantClass(sw.id, on.id)} *{transition-duration:700ms;transition-timing-function:cubic-bezier(`), "a variant's own transition shapes the change into it");
  assert.equal(core.setVariantTransition(p, sw.id, on.id, null).components!.find((c) => c.id === sw.id)!.variants.find((v) => v.id === on.id)!.transition, undefined);
  const snap = core.setComponentMotion(p, sw.id, { variantMotion: "off" });
  assert.ok(!componentVariantCss(snap).includes(`.${core.componentClass(sw.id)},.${core.componentClass(sw.id)} *{transition-property`), "snap: no transition");
  assert.equal(core.setComponentMotion(snap, sw.id, { variantMotion: null, layoutMotion: false }).components!.find((c) => c.id === sw.id)!.layoutMotion, undefined, "false clears glide");
  const { files } = compileReact(kineticProject(), undefined, { today: "2026-11-05" });
  const file = Object.entries(files).find(([f, src]) => f.startsWith("src/components/user/") && src.includes("Component: Switch"));
  assert.ok(file, "switch component emitted");
  assert.match(file![1], /useVariantFlip\(variant, \{ duration: 320, easing: "linear\(/);
  assert.match(file![1], / ref=\{flip\}/);
  assert.ok(files["src/runtime/flip.ts"]?.includes("export function useVariantFlip"), "flip runtime shipped");
});
