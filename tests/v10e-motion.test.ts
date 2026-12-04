import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CSS_PROPS, MOTION_CATALOG, PAGE_TRANSITIONS, animationById, catalogAnimation, createNode, createProject, effectsAt, effectsUnion, findNode, insertNode,
  keyframesCss, loopKeyframesCss, motionIssues, motionUsage, overriddenFx, resetBreakpointEffects, setBreakpointEffects, webKeyframes, type Project,
} from "../packages/core/src/index.ts";
import { compileReact } from "../packages/compiler-react/src/index.ts";
import { declarations, effectAttrs, nodeRules, projectNodeCss, staggerOrder } from "../packages/compiler-react/src/css.ts";
import { motionCss, PAGE_IN } from "../packages/compiler-react/src/css-v09a.ts";

const withNode = (n: ReturnType<typeof createNode>, p: Project = createProject("x")) => insertNode(p, p.pages[0]!.root.id, n);

test("catalog: every animation compiles to valid keyframes (CSS + Web Animations)", () => {
  assert.ok(MOTION_CATALOG.length >= 200, `catalog has ${MOTION_CATALOG.length}`);
  const ids = new Set<string>();
  for (const c of MOTION_CATALOG) {
    assert.ok(!ids.has(c.id), `duplicate ${c.id}`); ids.add(c.id);
    assert.ok(c.keyframes.length >= 2, `${c.id} needs 2 keyframes`);
    assert.ok(c.keyframes.every((k) => k.at >= 0 && k.at <= 100), `${c.id} keyframe range`);
    const a = catalogAnimation(`cat:${c.id}`)!;
    const css = keyframesCss(a, "k");
    assert.match(css, /^@keyframes k\{/);
    assert.doesNotMatch(css, /undefined|NaN|\{\}/, `${c.id}: ${css.slice(0, 200)}`);
    assert.doesNotMatch(loopKeyframesCss(a, "l"), /undefined|NaN/);
    for (const f of webKeyframes(a)) for (const v of Object.values(f)) assert.ok(!String(v).includes("undefined") && !String(v).includes("NaN"), c.id);
  }
  // every Animate.css name is there
  for (const id of ["bounce", "flash", "pulse", "rubberBand", "shakeX", "shakeY", "headShake", "swing", "tada", "wobble", "jello", "heartBeat", "backInDown", "backOutUp", "bounceInLeft", "bounceOutRight",
    "fadeInTopLeft", "fadeOutBottomRight", "flip", "flipInX", "flipOutY", "lightSpeedInRight", "lightSpeedOutLeft", "rotateInDownLeft", "rotateOutUpRight", "hinge", "jackInTheBox", "rollIn", "rollOut",
    "zoomInDown", "zoomOutUp", "slideInLeft", "slideOutDown"]) assert.ok(animationById(null, `cat:${id}`), id);
});

test("keyframes: % moves, depth, every filter, clip shapes, SVG drawing, text + size values", () => {
  const css = keyframesCss({ origin: "top left", keyframes: [
    { at: 0, xp: -100, z: -200, perspective: 600, rotateY: 90, brightness: 50, hue: 90, clip: "inset(0 100% 0 0)", draw: 0, letterSpacing: 8, weight: 300, width: "0%", shadow: "0 0 0 color.primary" },
    { at: 100, xp: 0, z: 0, perspective: 600, rotateY: 0, brightness: 100, hue: 0, clip: "inset(0 0% 0 0)", draw: 1, letterSpacing: 0, weight: 800, width: "100%" },
  ] }, "k", (v) => (v.startsWith("color.") ? "var(--c)" : v));
  assert.match(css, /translate:-100% 0px -200px/);
  assert.match(css, /transform:perspective\(600px\) rotateY\(90deg\)/);
  assert.match(css, /filter:brightness\(50%\) hue-rotate\(90deg\)/);
  assert.match(css, /clip-path:inset\(0 100% 0 0\)/);
  assert.match(css, /stroke-dashoffset:1/); assert.match(css, /stroke-dashoffset:0/);
  assert.match(css, /letter-spacing:8px/); assert.match(css, /font-weight:800/); assert.match(css, /width:0%/);
  assert.match(css, /transform-origin:top left/);
  // loops keep movement in variables
  const lp = loopKeyframesCss({ keyframes: [{ at: 0, xp: 0, z: 0 }, { at: 100, xp: -50, z: 40 }] }, "l");
  assert.match(lp, /--lp-xp:-50%/); assert.match(lp, /--lp-z:40px/); assert.doesNotMatch(lp, /translate:/);
  // free text can't break out of the declaration
  assert.doesNotMatch(keyframesCss({ keyframes: [{ at: 0, clip: "x;}body{color:red" }, { at: 100, opacity: 1 }] }, "k"), /\}body/);
});

test("catalog refs work everywhere: appear, exit, loop, states, stagger, scroll timeline, page transition", () => {
  let p = withNode(createNode("layout.stack", { id: "s", children: [createNode("element.text", { id: "a" }), createNode("element.text", { id: "b" }), createNode("element.text", { id: "c" })],
    effects: { appear: { preset: "fade", duration: 600, delay: 0, animation: "cat:backInDown", exit: "cat:fadeOut", repeat: true, threshold: 0.4 }, loop: { preset: "custom", animation: "cat:float", duration: 0 },
      hoverAnimation: { animation: "cat:tada" }, pressAnimation: { animation: "cat:hoverPush" }, stagger: { gap: 100, from: "center" }, scrollTimeline: { animation: "cat:wipeUp", source: "view" },
      enter: { animation: "cat:zoomIn" }, exit: { animation: "cat:zoomOut", duration: 300 }, layout: { duration: 400 }, morphName: "hero card" } }));
  p = { ...p, motion: { animations: [], pageTransition: { preset: "custom", duration: 500, in: "cat:flipInY", out: "cat:fadeOutLeft" } } };
  const u = motionUsage(p);
  for (const id of ["cat:backInDown", "cat:fadeOut", "cat:float", "cat:tada", "cat:hoverPush", "cat:fadeInUpSoft", "cat:wipeUp", "cat:zoomIn", "cat:zoomOut"]) assert.ok(u.animations.has(id), id);
  assert.equal(motionIssues(p).filter((i) => /no longer exists|pick an animation|deleted/.test(i.message)).length, 0, JSON.stringify(motionIssues(p)));
  const css = projectNodeCss(p);
  assert.match(css, /@keyframes nb-a-catbackInDown\{/);
  assert.match(css, /\.n-s\[data-appear\]\.is-out\{animation:nb-a-catfadeOut/);
  assert.match(css, /\.n-s:hover\{animation:nb-a-cattada /);
  assert.match(css, /\.n-s:active\{animation:nb-a-cathoverPush /);
  assert.match(css, /\.n-s\[data-appear\]>\*\{animation:nb-a-catfadeInUpSoft .*calc\(var\(--si,0\) \* 100ms\)/);
  assert.match(css, /\.n-s>:nth-child\(1\)\{--si:1\}/, "centre-out order");
  assert.match(css, /@supports \(animation-timeline:view\(\)\)\{\.n-s\{animation:nb-a-catwipeUp 1ms linear both;animation-timeline:view\(\)/);
  assert.match(css, /\.n-s\.nb-exiting\{animation:nb-a-catzoomOut 300ms/);
  assert.match(css, /view-transition-name:hero-card/);
  assert.match(css, /@keyframes nb-a-catfloat-lp\{/);
  assert.match(css, /@keyframes nb-pt-in\{/); assert.match(css, /::view-transition-group\(\*\)/);
  const attrs = effectAttrs(findNode(p, "s")!.node, undefined, p);
  assert.equal(attrs["data-appear-repeat"], "1"); assert.equal(attrs["data-appear-at"], "0.4");
  assert.equal(attrs["data-enter"], String(catalogAnimation("cat:zoomIn")!.duration)); assert.equal(attrs["data-exit"], "300");
  assert.match(attrs["data-layout"]!, /^400\|/);
  // the export compiles and ships the runtime
  const files = compileReact(p).files;
  assert.ok(files["src/runtime/fx.ts"]); assert.match(files["src/styles/nodes.css"]!, /nb-a-cattada/);
});

test("stagger order: start, end, centre, edges, random (stable)", () => {
  assert.deepEqual(staggerOrder(5), [0, 1, 2, 3, 4]);
  assert.deepEqual(staggerOrder(5, "end"), [4, 3, 2, 1, 0]);
  assert.deepEqual(staggerOrder(5, "center"), [2, 1, 0, 1, 2]);
  assert.deepEqual(staggerOrder(5, "edges"), [0, 1, 2, 1, 0]);
  assert.deepEqual(staggerOrder(6, "random"), staggerOrder(6, "random"));
  assert.deepEqual([...staggerOrder(6, "random")].sort(), [0, 1, 2, 3, 4, 5]);
});

test("effects per breakpoint: override, switch off, cascade, reset, CSS per band, runtime attributes", () => {
  let p = withNode(createNode("element.heading", { id: "h", props: { text: "Hello world" }, effects: { appear: { preset: "slideUp", duration: 600, delay: 0 }, parallax: 0.3, loop: { preset: "float", duration: 0 } } }));
  p = setBreakpointEffects(p, "h", "tablet", { loop: { preset: "spin", duration: 2000 } });
  p = setBreakpointEffects(p, "h", "phone", { parallax: undefined, appear: { preset: "fade", duration: 300, delay: 0, split: "words" } });
  const h = findNode(p, "h")!.node;
  assert.deepEqual(overriddenFx(h, "phone"), { parallax: "off", appear: "changed" });
  assert.equal(effectsAt(h, "desktop", p).loop?.preset, "float");
  assert.equal(effectsAt(h, "tablet", p).loop?.preset, "spin");
  assert.equal(effectsAt(h, "phone", p).loop?.preset, "spin", "phone inherits tablet");
  assert.equal(effectsAt(h, "phone", p).parallax, undefined, "switched off on phone");
  assert.equal(effectsAt(h, "tablet", p).parallax, 0.3);
  assert.equal(effectsUnion(h).appear?.split, "words", "split text renders when any breakpoint uses it");
  // setting the inherited value again drops the override
  const same = setBreakpointEffects(p, "h", "tablet", { loop: { preset: "float", duration: 0 } });
  assert.equal(findNode(same, "h")!.node.responsiveEffects?.tablet, undefined);
  const css = projectNodeCss(p);
  assert.match(css, /@media \(min-width:1024px\)\{.*nb-loop-float/);
  assert.match(css, /@media \(min-width:600px\) and \(max-width:1023px\)\{.*nb-loop-spin/);
  assert.match(css, /@media \(max-width:599px\)\{.*\.n-h\[data-appear\]:not\(\.is-in\) \.nb-w\{opacity:0/);
  const attrs = effectAttrs(h, undefined, p);
  assert.equal(attrs["data-parallax"], "0.3");
  const bands = JSON.parse(decodeURIComponent(attrs["data-fx-bp"]!)) as [string, Record<string, string>][];
  const phone = bands.find(([q]) => q === "(max-width:599px)")![1];
  assert.equal(phone["data-parallax"], undefined); assert.equal(phone["data-appear"], "300");
  const r = resetBreakpointEffects(p, "h", "phone");
  assert.equal(findNode(r, "h")!.node.responsiveEffects?.phone, undefined);
  assert.match(compileReact(p).files["src/pages/Home.tsx"] ?? Object.values(compileReact(p).files).join("\n"), /SplitText|data-fx-bp/);
});

test("all CSS: every schema property writes real CSS, enums are checked, values can't escape", () => {
  for (const prop of CSS_PROPS) {
    if (prop.key === "selectionColor") continue; // a ::selection rule (checked below)
    const sample = prop.kind === "enum" ? prop.options![0]! : prop.kind === "number" ? 2 : prop.kind === "color" ? "#123456" : prop.kind === "length" ? 12 : prop.placeholder?.split(" · ")[0] ?? "x";
    const d = declarations({ [prop.key]: sample } as never);
    assert.ok(d.some((x) => x.startsWith(prop.css.startsWith("--nb-") ? "" : `${prop.css}:`)), `${prop.key} → ${prop.css}: ${d.join(";")}`);
  }
  assert.deepEqual(declarations({ scrollSnapType: "bogus" } as never), []);
  assert.ok(declarations({ outlineWidth: 2, outlineStyle: "dashed", outlineOffset: 4, borderTopWidth: 3, radiusTopLeft: 24, overflowX: "auto", scrollSnapType: "x mandatory" } as never)
    .join(";").includes("outline-width:2px;outline-style:dashed;outline-offset:4px"));
  assert.doesNotMatch(declarations({ clipPath: "circle(50%);}body{x:y" } as never).join(";"), /\}/);
  const glass = declarations({ backdropBlur: 20, backdropBrightness: 120 } as never).join(";");
  assert.match(glass, /backdrop-filter:blur\(20px\) saturate\(160%\) brightness\(120%\)/);
  assert.match(declarations({ dropShadow: "0 8px 12px rgba(0,0,0,.3)", grayscale: 50 } as never).join(";"), /filter:grayscale\(50%\) drop-shadow\(0 8px 12px rgba\(0,0,0,.3\)\)/);
  assert.match(declarations({ transformRaw: "skewY(3deg)" } as never).join(";"), /--nb-3d:skewY\(3deg\)/);
  assert.match(nodeRules(createNode("element.text", { id: "t", style: { selectionColor: "#ff0" } as never })), /\.n-t::selection/);
});

test("page transitions: 26 presets, each with keyframes; custom + glitch use animations", () => {
  assert.ok(PAGE_TRANSITIONS.length >= 27);
  for (const t of PAGE_TRANSITIONS) {
    if (t.value === "none") continue;
    if (t.value !== "custom" && t.value !== "glitch") assert.ok((PAGE_IN as Record<string, unknown>)[t.value], t.value);
    const css = motionCss({ ...createProject("p"), motion: { animations: [], pageTransition: { preset: t.value, duration: 400 } } });
    assert.match(css, /@keyframes nb-pt-in\{/, t.value); assert.match(css, /::view-transition-new\(root\)/, t.value);
  }
  assert.match(motionCss({ ...createProject("p"), motion: { animations: [], pageTransition: { preset: "circle", duration: 400 } } }), /nb-pt-in\{from\{clip-path:circle\(0% at 50% 50%\)\}to\{clip-path:circle\(150%/);
});
