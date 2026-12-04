import {
  ANIMATION_TEMPLATES, addAction, addAnimation, addPage, addVariant, createComponent, createNode, createProject, insertNode, setComponentMotion, setComponentTransition, setCursor, setPageTransition,
  setVariantStyle, updateSite, type Project,
} from "../../packages/core/src/index.ts";

/** v0.9a fixture "Kinetic": every motion feature (appear + split text, loops, scroll effects + a scene, pointer, drag, cursor, 3D, players, Play animation, page transitions). */
export function kineticProject(): Project {
  let p = createProject("Kinetic");
  p = updateSite(p, { url: "https://kinetic.example", lang: "en" });
  const fade = addAnimation(p, "Fade up", ANIMATION_TEMPLATES.find((t) => t.id === "fadeUp")); p = fade.project;
  const pop = addAnimation(p, "Pop in", ANIMATION_TEMPLATES.find((t) => t.id === "popIn")); p = pop.project;
  const glow = addAnimation(p, "Glow", { duration: 1800, easing: "easeInOut", keyframes: [{ at: 0, background: "color.primary", scale: 1 }, { at: 50, background: "#FF7A59", scale: 1.04 }, { at: 100, background: "color.primary", scale: 1 }] }); p = glow.project;
  p = setPageTransition(p, { preset: "slideUp", duration: 360, easing: "smooth" });
  p = setCursor(p, { kind: "dotRing", color: "#1C1E26", size: 10, hoverScale: 3 });
  const home = p.pages[0]!;

  // Hero: split heading (custom animation), letters (preset), looping + magnetic button.
  p = insertNode(p, home.root.id, createNode("layout.section", { id: "hero", style: { padding: 64, perspective: 1200 } }));
  p = insertNode(p, "hero", createNode("element.heading", { id: "title", props: { text: "Motion that feels alive", level: "1" }, effects: { appear: { preset: "fade", duration: 700, delay: 0, animation: fade.id, split: "words", stagger: 60 } } }));
  p = insertNode(p, "hero", createNode("element.text", { id: "sub", props: { text: "Scroll, hover, drag." }, effects: { appear: { preset: "slideUp", duration: 500, delay: 200, split: "letters", stagger: 18 } } }));
  p = insertNode(p, "hero", createNode("element.button", { id: "cta", props: { label: "Celebrate" }, effects: { hover: { scale: 1.06 }, easing: { type: "spring", stiffness: 220, damping: 16 }, loop: { preset: "pulse", duration: 1800 }, pointer: { kind: "magnetic", strength: 0.6 }, cursor: { label: "Tap me" } } }));
  p = insertNode(p, "hero", createNode("element.badge", { id: "badge", props: { text: "New" }, effects: { loop: { preset: "custom", animation: glow.id, duration: 1800 } } }));

  // Cards: 3D tilt with glare + a static 3D rotation, and a draggable sticker.
  p = insertNode(p, home.root.id, createNode("layout.grid", { id: "cards", style: { columns: 3, gap: 24, padding: 48 } }));
  p = insertNode(p, "cards", createNode("layout.card", { id: "tilt", style: { padding: 32, radius: 20, rotateX: 8, transformOrigin: "bottom" }, effects: { pointer: { kind: "tilt", strength: 0.8, glare: true }, cursor: { label: "View" } }, children: [createNode("element.heading", { id: "tilt_h", props: { text: "Tilt me", level: "3" } })] }));
  p = insertNode(p, "cards", createNode("layout.card", { id: "flip", style: { padding: 32, rotateY: 12, preserve3d: true, backfaceHidden: true }, children: [createNode("element.text", { id: "flip_t", props: { text: "Static 3D" } })] }));
  p = insertNode(p, "cards", createNode("layout.card", { id: "sticker", style: { padding: 24, radius: 999 }, effects: { drag: { axis: "both", bounds: "parent", snapBack: true } }, children: [createNode("element.text", { id: "sticker_t", props: { text: "Drag me" } })] }));

  // Scroll: a rising image, a parallax image and a pinned scene whose children follow its progress.
  p = insertNode(p, home.root.id, createNode("element.image", { id: "rise", props: { src: "https://picsum.photos/seed/rise/1200/700", alt: "Rising" }, effects: { scroll: { from: { opacity: 0, y: 80 }, to: { opacity: 1, y: 0 }, start: 100, end: 50 } } }));
  p = insertNode(p, home.root.id, createNode("element.image", { id: "par", props: { src: "https://picsum.photos/seed/par/1200/700", alt: "Parallax" }, effects: { parallax: 0.25 } }));
  p = insertNode(p, home.root.id, createNode("layout.section", { id: "scene", style: { padding: 48, background: "#111111" }, effects: { scene: { length: 2 } } }));
  p = insertNode(p, "scene", createNode("element.heading", { id: "scene_h", props: { text: "Pinned while you scroll", level: "2" }, style: { color: "#FFFFFF" }, effects: { scroll: { from: { scale: 0.7, opacity: 0.2 }, to: { scale: 1.1, opacity: 1 }, start: 0, end: 100, source: "scene" } } }));
  p = insertNode(p, "scene", createNode("element.text", { id: "scene_t", props: { text: "Rotates with the scene" }, style: { color: "#FFFFFF" }, effects: { scroll: { from: { rotate: -20, x: -120 }, to: { rotate: 0, x: 0 }, start: 0, end: 60, source: "scene" } } }));

  // Players
  p = insertNode(p, home.root.id, createNode("element.lottie", { id: "lottie", props: { play: "auto", label: "Confetti" } }));
  p = insertNode(p, home.root.id, createNode("element.rive", { id: "rive", props: { height: 300 } }));

  // Variants that animate: a switch whose knob glides across on a spring (colors cross-fade, layers glide).
  p = insertNode(p, home.root.id, createNode("layout.stack", { id: "pill", style: { direction: "row", justify: "start", padding: 4, radius: 999, background: "#D1D1D6", width: 120 }, children: [createNode("layout.stack", { id: "knob", style: { width: 40, height: 40, radius: 999, background: "#FFFFFF" } })] }));
  const sw = createComponent(p, "pill", "Switch"); p = sw.project;
  const swOn = addVariant(p, sw.componentId, "On"); p = swOn.project;
  p = setVariantStyle(p, sw.componentId, swOn.variantId, "pill", { justify: "end", background: "#34C759" });
  p = setComponentTransition(p, sw.componentId, 320);
  p = setComponentMotion(p, sw.componentId, { easing: { type: "spring", stiffness: 260, damping: 22 }, layoutMotion: true });
  const switchOn = addAction(p, "Switch on", [{ kind: "setVariant", instance: sw.instanceId, variant: swOn.variantId }]); p = switchOn.project;
  p = insertNode(p, home.root.id, createNode("element.button", { id: "sw_btn", props: { label: "Switch on", onClick: switchOn.id } }));

  // Logic: Play animation steps.
  const celebrate = addAction(p, "Celebrate", [
    { kind: "playAnimation", target: "badge", animation: pop.id, mode: "play" },
    { kind: "wait", ms: 300 },
    { kind: "playAnimation", target: "badge", animation: pop.id, mode: "reverse" },
    { kind: "playAnimation", target: "badge", animation: "", mode: "stop" },
    { kind: "showToast", message: "Done!" },
  ]); p = celebrate.project;
  p = { ...p, pages: p.pages.map((pg) => ({ ...pg, root: mapNode(pg.root, "cta", (n) => ({ ...n, props: { ...n.props, onClick: celebrate.id } })) })) };
  p = addPage(p, "About", "/about");
  const about = p.pages.find((pg) => pg.route === "/about")!;
  p = insertNode(p, about.root.id, createNode("element.heading", { id: "about_h", props: { text: "About us" } }));
  p = insertNode(p, home.root.id, createNode("element.link", { id: "to_about", props: { label: "About", to: "/about" } }));
  return p;
}

function mapNode(n: Project["pages"][number]["root"], id: string, f: (n: Project["pages"][number]["root"]) => Project["pages"][number]["root"]): Project["pages"][number]["root"] {
  if (n.id === id) return f(n);
  return n.children ? { ...n, children: n.children.map((c) => mapNode(c, id, f)) } : n;
}
