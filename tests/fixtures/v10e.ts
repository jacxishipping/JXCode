import { createNode, createProject, insertNode, setBreakpointEffects, type Project } from "../../packages/core/src/index.ts";

/** v1.0e motion fixture: catalog animations everywhere, per-breakpoint effects, stagger, show / hide, SVG drawing, new CSS. */
export function motionV10eProject(): Project {
  let p = createProject("Motion 10e");
  const root = p.pages[0]!.root.id;
  const add = (n: ReturnType<typeof createNode>) => { p = insertNode(p, root, n); };
  add(createNode("element.heading", { id: "hero", props: { text: "Every motion there is", level: "1" }, effects: {
    appear: { preset: "fade", duration: 700, delay: 0, animation: "cat:wordRise", split: "words", stagger: 60, staggerFrom: "center", trigger: "load" },
    hoverAnimation: { animation: "cat:rubberBand" } } }));
  add(createNode("layout.stack", { id: "cards", style: { direction: "row", gap: 16, scrollSnapType: "x mandatory", overflowX: "auto", outlineWidth: 2, outlineStyle: "dashed", outlineColor: "#333" } as never,
    effects: { stagger: { gap: 120, animation: "cat:bounceInUp", from: "start" } },
    children: [1, 2, 3, 4].map((i) => createNode("layout.card", { id: `c${i}`, style: { width: 160, minHeight: 120, scrollSnapAlign: "start", radiusTopLeft: 32 } as never, children: [createNode("element.text", { id: `ct${i}`, props: { text: `Card ${i}` } })] })) }));
  add(createNode("element.button", { id: "spin", props: { label: "Loops" }, effects: { loop: { preset: "custom", animation: "cat:spinSlow", duration: 0 }, pressAnimation: { animation: "cat:hoverPush" } } }));
  add(createNode("element.text", { id: "panel", props: { text: "Shown + hidden with animations" }, effects: { enter: { animation: "cat:zoomIn", duration: 300 }, exit: { animation: "cat:fadeOutDown", duration: 300 } } }));
  add(createNode("html.element", { id: "logo", props: { tag: "svg", attrs: { viewBox: "0 0 100 100", width: "120", height: "120" } },
    effects: { appear: { preset: "fade", duration: 1200, delay: 0, animation: "cat:drawIn", trigger: "load" } },
    children: [createNode("html.element", { id: "logo-c", props: { tag: "circle", attrs: { cx: "50", cy: "50", r: "40", fill: "none", stroke: "currentColor", "stroke-width": "4" } } })] }));
  add(createNode("element.text", { id: "drift", props: { text: "Parallax on desktop, off on phones" }, effects: { parallax: 0.3, loop: { preset: "float", duration: 0 } } }));
  add(createNode("layout.section", { id: "tall", style: { minHeight: 1400 } }));
  add(createNode("element.text", { id: "outro", props: { text: "Bye" }, effects: { appear: { preset: "fade", duration: 400, delay: 0, animation: "cat:flipInX", exit: "cat:fadeOut", repeat: true } } }));
  add(createNode("layout.section", { id: "after", style: { minHeight: 600 } }));
  p = setBreakpointEffects(p, "drift", "phone", { parallax: undefined, loop: { preset: "custom", animation: "cat:pulseLoop", duration: 0 } });
  p = { ...p, motion: { animations: [], pageTransition: { preset: "circle", duration: 500 } },
    logic: { ...p.logic, actions: [{ id: "hide", name: "Hide panel", steps: [{ kind: "element", target: "panel", op: "hide" }] }, { id: "show", name: "Show panel", steps: [{ kind: "element", target: "panel", op: "show" }] }] } };
  return p;
}
