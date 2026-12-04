/**
 * Motion runtime: appear on scroll, parallax, scroll-linked values, scroll scenes, pointer effects (tilt, magnetic,
 * follow), dragging, a custom cursor and the Play animation step. Data attributes in, CSS variables out.
 * The same file runs in the Wren canvas and in exported apps.
 */

export interface CursorOptions { kind: "dot" | "ring" | "dotRing" | "blend"; color: string; size: number; hoverScale: number; hideNative?: boolean }
export interface FxOptions {
  cursor?: CursorOptions | null;
  /** "respect" (default): visitors with Reduce Motion on get no scroll, pointer or cursor effects. */
  reducedMotion?: "respect" | "ignore";
}
/** A library animation, ready for the Web Animations API. */
export interface PlayableAnimation {
  keyframes: Record<string, string | number>[];
  duration: number; delay: number;
  iterations: number | "infinite";
  direction: "normal" | "reverse" | "alternate";
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const SCROLL_KEYS: Record<string, [string, string]> = { o: ["--fx-o", ""], x: ["--fx-x", "px"], y: ["--fx-y", "px"], s: ["--fx-s", ""], r: ["--fx-r", "deg"], b: ["--fx-b", "px"] };
interface ScrollSpec { vals: [string, number, number][]; start: number; end: number; scene: boolean }
const specs = new WeakMap<HTMLElement, { raw: string; spec: ScrollSpec }>();

/** "o0>1 y80>0 @100-50 ~" → values, range (% of the viewport, or of the scene with ~). */
export function parseScroll(raw: string): ScrollSpec {
  const out: ScrollSpec = { vals: [], start: 100, end: 50, scene: false };
  for (const t of raw.trim().split(/\s+/)) {
    if (t === "~") { out.scene = true; continue; }
    const r = /^@(-?[\d.]+)-(-?[\d.]+)$/.exec(t);
    if (r) { out.start = Number(r[1]); out.end = Number(r[2]); continue; }
    const m = /^([oxysrb])(-?[\d.]+)>(-?[\d.]+)$/.exec(t);
    if (m) out.vals.push([m[1]!, Number(m[2]), Number(m[3])]);
  }
  return out;
}
function specOf(el: HTMLElement): ScrollSpec {
  const raw = el.dataset.scroll ?? "";
  const hit = specs.get(el);
  if (hit && hit.raw === raw) return hit.spec;
  const spec = parseScroll(raw);
  specs.set(el, { raw, spec });
  return spec;
}

/** How far the runtime itself moved a layer vertically / horizontally (subtracted when measuring, so effects don't feed back). */
const own = new WeakMap<HTMLElement, { y: number; py: number; px: number; dx: number; dy: number }>();
const ownOf = (el: HTMLElement) => { let o = own.get(el); if (!o) { o = { y: 0, py: 0, px: 0, dx: 0, dy: 0 }; own.set(el, o); } return o; };

export function startFx(doc: Document = document, opts: FxOptions = {}): () => void {
  const win = (doc.defaultView ?? window) as Window & typeof globalThis;
  const reduced = opts.reducedMotion !== "ignore" && !!win.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const finePointer = !!win.matchMedia?.("(pointer: fine)").matches;
  const cleanups: (() => void)[] = [];
  const on = (t: EventTarget, ev: string, fn: (e: Event) => void, o?: AddEventListenerOptions) => { t.addEventListener(ev, fn, o); cleanups.push(() => t.removeEventListener(ev, fn, o)); };
  const setVar = (el: HTMLElement, name: string, v: number, unit: string) => el.style.setProperty(name, `${Math.round(v * 1000) / 1000}${unit}`);

  // ---- appear on scroll (v1.0e: own thresholds, on load, replay + exit when scrolling back out)
  const finish = (el: HTMLElement) => {
    const parts = Number(el.querySelector(".nb-split")?.getAttribute("data-count") ?? 0);
    const total = Number(el.dataset.appear || 800) + Number(el.dataset.stagger || 0) * Math.max(0, parts - 1) + 80;
    win.setTimeout(() => { if (el.hasAttribute("data-appear-repeat")) return; el.removeAttribute("data-appear"); el.classList.remove("is-in"); el.setAttribute("data-appeared", ""); }, total);
  };
  const onSeen = (entries: IntersectionObserverEntry[], obs: IntersectionObserver) => {
    for (const e of entries) {
      const el = e.target as HTMLElement;
      const repeat = el.hasAttribute("data-appear-repeat");
      if (!e.isIntersecting) {
        if (repeat && el.classList.contains("is-in")) { el.classList.remove("is-in"); el.classList.add("is-out"); }
        continue;
      }
      if (!repeat) obs.unobserve(el);
      el.classList.remove("is-out");
      el.classList.add("is-in");
      finish(el);
    }
  };
  const observers = new Map<string, IntersectionObserver>();
  const observerFor = (at: string) => {
    let o = observers.get(at);
    if (!o) {
      const th = at === "" ? 0.12 : clamp(Number(at) || 0, 0, 1);
      o = new win.IntersectionObserver((en) => onSeen(en, o!), { threshold: th, rootMargin: at === "" ? "0px 0px -6% 0px" : "0px" });
      observers.set(at, o);
    }
    return o;
  };
  cleanups.push(() => { for (const o of observers.values()) o.disconnect(); });
  const seen = new WeakSet<Element>();
  const scanAppear = () => doc.querySelectorAll<HTMLElement>("[data-appear]").forEach((el) => {
    if (seen.has(el)) return;
    seen.add(el);
    if (el.hasAttribute("data-appear-load")) { win.requestAnimationFrame(() => win.requestAnimationFrame(() => { el.classList.add("is-in"); finish(el); })); return; }
    observerFor(el.dataset.appearAt ?? "").observe(el);
  });

  // ---- v1.0e: effects per breakpoint (attributes swap when the width crosses one)
  const FX_KEYS = ["data-appear", "data-stagger", "data-appear-repeat", "data-appear-at", "data-appear-load", "data-parallax", "data-scroll", "data-scene", "data-pointer", "data-drag", "data-cursor-hide", "data-cursor-label", "data-cursor-scale", "data-layout", "data-enter", "data-exit", "data-draw"];
  const bpSpecs = new WeakMap<HTMLElement, { raw: string; bands: [string, Record<string, string>][]; base: Record<string, string> }>();
  const applyBands = () => {
    doc.querySelectorAll<HTMLElement>("[data-fx-bp]").forEach((el) => {
      const raw = el.getAttribute("data-fx-bp") ?? "";
      let spec = bpSpecs.get(el);
      if (!spec || spec.raw !== raw) {
        let bands: [string, Record<string, string>][] = [];
        try { bands = JSON.parse(decodeURIComponent(raw)); } catch { /* bad spec */ }
        const base: Record<string, string> = {};
        for (const k of FX_KEYS) { const v = el.getAttribute(k); if (v !== null) base[k] = v; }
        spec = { raw, bands, base };
        bpSpecs.set(el, spec);
      }
      const hit = spec.bands.find(([q]) => !!win.matchMedia?.(q).matches);
      const want = hit ? hit[1] : spec.base;
      for (const k of FX_KEYS) {
        const v = want[k];
        if (k === "data-appear" && el.hasAttribute("data-appeared") && !("data-appear-repeat" in want)) continue;
        if (v === undefined) { if (el.hasAttribute(k)) el.removeAttribute(k); }
        else if (el.getAttribute(k) !== v) el.setAttribute(k, v);
      }
      if (want["data-appear"] && !el.hasAttribute("data-appeared")) { seen.delete(el); }
      else if (!want["data-appear"]) el.classList.remove("is-in", "is-out");
    });
  };
  let bpTimer = 0;
  on(win, "resize", () => { win.clearTimeout(bpTimer); bpTimer = win.setTimeout(() => { applyBands(); scanAppear(); request(); }, 120); });

  // ---- v1.0e: SVG line drawing needs every shape measured as length 1
  const scanDraw = () => doc.querySelectorAll<Element>("[data-draw]").forEach((el) => {
    const shapes = el.matches("path,line,polyline,polygon,circle,ellipse,rect") ? [el] : Array.from(el.querySelectorAll("path,line,polyline,polygon,circle,ellipse,rect"));
    for (const sh of shapes) if (!sh.hasAttribute("pathLength")) sh.setAttribute("pathLength", "1");
  });

  // ---- v1.0e: layout animation (FLIP): size + position changes glide instead of jumping
  const boxes = new WeakMap<HTMLElement, { x: number; y: number; w: number; h: number }>();
  const layoutEls = () => Array.from(doc.querySelectorAll<HTMLElement>("[data-layout]"));
  const checkLayout = () => {
    for (const el of layoutEls()) {
      const b = { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight };
      const was = boxes.get(el);
      boxes.set(el, b);
      if (!was || reduced || typeof el.animate !== "function") continue;
      const dx = was.x - b.x, dy = was.y - b.y, sx = b.w ? was.w / b.w : 1, sy = b.h ? was.h / b.h : 1;
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5 && Math.abs(sx - 1) < 0.005 && Math.abs(sy - 1) < 0.005) continue;
      const [ms = "400", ease = "ease"] = (el.dataset.layout ?? "").split("|");
      el.animate([{ transformOrigin: "0 0", transform: `translate(${dx}px,${dy}px) scale(${sx},${sy})` }, { transformOrigin: "0 0", transform: "none" }], { duration: Number(ms) || 400, easing: ease });
    }
  };
  let lq = 0;
  const queueLayout = () => { if (!lq) lq = win.requestAnimationFrame(() => { lq = 0; checkLayout(); }); };
  const ro = typeof win.ResizeObserver === "function" ? new win.ResizeObserver(queueLayout) : null;
  const watchLayout = () => { for (const el of layoutEls()) { ro?.observe(el); if (el.parentElement) ro?.observe(el.parentElement); } };
  cleanups.push(() => ro?.disconnect());

  // ---- scroll-linked values, parallax + scenes (one pass per frame)
  let queued = 0;
  const update = () => {
    queued = 0;
    const vh = win.innerHeight || 1;
    const scenes = new Map<Element, number>();
    doc.querySelectorAll<HTMLElement>("[data-scene]").forEach((el) => {
      const r = el.getBoundingClientRect();
      const p = clamp(-r.top / Math.max(1, r.height - vh), 0, 1);
      scenes.set(el, p);
      el.style.setProperty("--scene-p", p.toFixed(4));
    });
    if (reduced) return;
    doc.querySelectorAll<HTMLElement>("[data-parallax]").forEach((el) => {
      const o = ownOf(el);
      const r = el.getBoundingClientRect();
      const mid = r.top + r.height / 2 - o.py - o.y - o.dy;
      o.py = (mid - vh / 2) * -Number(el.dataset.parallax || 0);
      setVar(el, "--nb-py", o.py, "px");
    });
    doc.querySelectorAll<HTMLElement>("[data-scroll]").forEach((el) => {
      const fx = specOf(el);
      let pos: number;
      if (fx.scene) {
        const host = el.parentElement?.closest("[data-scene]");
        pos = host ? (scenes.get(host) ?? 0) * 100 : 0;
      } else {
        const o = ownOf(el);
        const r = el.getBoundingClientRect();
        pos = ((r.top + r.height / 2 - o.y - o.py - o.dy) / vh) * 100;
      }
      const t = fx.end === fx.start ? 1 : clamp((pos - fx.start) / (fx.end - fx.start), 0, 1);
      for (const [k, a, b] of fx.vals) {
        const [name, unit] = SCROLL_KEYS[k]!;
        const v = a + (b - a) * t;
        if (k === "y") ownOf(el).y = v;
        setVar(el, name, v, unit);
      }
    });
  };
  const request = () => { if (!queued) queued = win.requestAnimationFrame(update); };
  on(win, "scroll", request, { passive: true });
  on(doc, "scroll", request, { passive: true, capture: true });
  on(win, "resize", request);

  // ---- pointer: tilt, magnetic, follow
  let px = -1e5, py = -1e5, pq = 0, inside = false;
  const pointerFrame = () => {
    pq = 0;
    doc.querySelectorAll<HTMLElement>("[data-pointer]").forEach((el) => {
      const [kind, s = "0.5", glare] = (el.dataset.pointer ?? "").split(":");
      const k = clamp(Number(s) || 0, 0, 2);
      const o = ownOf(el);
      const r = el.getBoundingClientRect();
      const left = r.left - o.px - o.dx, top = r.top - o.py - o.dy;
      const cx = left + r.width / 2, cy = top + r.height / 2;
      const over = inside && px >= r.left && px <= r.right && py >= r.top && py <= r.bottom;
      if (kind === "tilt") {
        const nx = over ? (px - r.left) / Math.max(1, r.width) - 0.5 : 0, ny = over ? (py - r.top) / Math.max(1, r.height) - 0.5 : 0;
        setVar(el, "--fx-rx", -ny * 24 * k, "deg");
        setVar(el, "--fx-ry", nx * 24 * k, "deg");
        if (glare) { setVar(el, "--fx-gx", (nx + 0.5) * 100, "%"); setVar(el, "--fx-gy", (ny + 0.5) * 100, "%"); setVar(el, "--fx-ga", over ? 0.9 : 0, ""); }
        return;
      }
      let dx = 0, dy = 0;
      if (kind === "magnetic") {
        const pad = Math.max(24, Math.min(r.width, r.height) * 0.4);
        const near = inside && px >= left - pad && px <= left + r.width + pad && py >= top - pad && py <= top + r.height + pad;
        if (near) { dx = (px - cx) * 0.35 * k; dy = (py - cy) * 0.35 * k; }
      } else if (kind === "follow" && inside) {
        const lim = 90 * k;
        dx = clamp((px - cx) * 0.12 * k, -lim, lim); dy = clamp((py - cy) * 0.12 * k, -lim, lim);
      }
      o.px = dx; o.py = dy;
      setVar(el, "--fx-px", dx, "px");
      setVar(el, "--fx-py", dy, "px");
    });
  };
  const queuePointer = () => { if (!pq) pq = win.requestAnimationFrame(pointerFrame); };
  if (!reduced) {
    on(doc, "pointermove", (e) => { const ev = e as PointerEvent; if (ev.pointerType === "touch") return; px = ev.clientX; py = ev.clientY; inside = true; queuePointer(); }, { passive: true });
    on(doc.documentElement, "pointerleave", () => { inside = false; queuePointer(); });
    on(win, "blur", () => { inside = false; queuePointer(); });
  }

  // ---- dragging (works with touch too)
  let drag: { el: HTMLElement; id: number; x: number; y: number; dx0: number; dy0: number; axis: string; lim: { x0: number; x1: number; y0: number; y1: number } | null; snap: boolean; moved: boolean } | null = null;
  on(doc, "pointerdown", (e) => {
    const ev = e as PointerEvent;
    const el = (ev.target as Element | null)?.closest?.("[data-drag]") as HTMLElement | null;
    if (!el || ev.button !== 0 || (ev.target as Element).closest("input,textarea,select,[contenteditable=true]")) return;
    const [axis = "both", bounds = "parent", snap] = (el.dataset.drag ?? "").split(":");
    const o = ownOf(el);
    let lim = null;
    if (bounds === "parent" && el.parentElement) {
      const pr = el.parentElement.getBoundingClientRect(), r = el.getBoundingClientRect();
      const l = r.left - o.dx, t = r.top - o.dy;
      lim = { x0: Math.min(0, pr.left - l), x1: Math.max(0, pr.right - (l + r.width)), y0: Math.min(0, pr.top - t), y1: Math.max(0, pr.bottom - (t + r.height)) };
    }
    drag = { el, id: ev.pointerId, x: ev.clientX, y: ev.clientY, dx0: o.dx, dy0: o.dy, axis, lim, snap: snap === "snap", moved: false };
  });
  on(doc, "pointermove", (e) => {
    const ev = e as PointerEvent;
    if (!drag || ev.pointerId !== drag.id) return;
    const mx = ev.clientX - drag.x, my = ev.clientY - drag.y;
    if (!drag.moved) {
      if (Math.hypot(mx, my) < 4) return;
      drag.moved = true;
      drag.el.classList.remove("nb-drag-return");
      drag.el.classList.add("nb-dragging");
      try { drag.el.setPointerCapture(drag.id); } catch { /* pointer already gone */ }
    }
    ev.preventDefault();
    const o = ownOf(drag.el);
    let dx = drag.axis === "y" ? 0 : drag.dx0 + mx, dy = drag.axis === "x" ? 0 : drag.dy0 + my;
    if (drag.lim) { dx = clamp(dx, drag.lim.x0, drag.lim.x1); dy = clamp(dy, drag.lim.y0, drag.lim.y1); }
    o.dx = dx; o.dy = dy;
    setVar(drag.el, "--fx-dx", dx, "px");
    setVar(drag.el, "--fx-dy", dy, "px");
  });
  const endDrag = (e: Event) => {
    const ev = e as PointerEvent;
    if (!drag || ev.pointerId !== drag.id) return;
    const d = drag;
    drag = null;
    if (!d.moved) return;
    d.el.classList.remove("nb-dragging");
    // A real drag isn't also a click on whatever was under the finger.
    const stop = (c: Event) => { c.stopPropagation(); c.preventDefault(); };
    doc.addEventListener("click", stop, { capture: true, once: true });
    win.setTimeout(() => doc.removeEventListener("click", stop, { capture: true }), 60);
    if (d.snap) {
      const o = ownOf(d.el);
      d.el.classList.add("nb-drag-return");
      o.dx = 0; o.dy = 0;
      setVar(d.el, "--fx-dx", 0, "px");
      setVar(d.el, "--fx-dy", 0, "px");
      win.setTimeout(() => d.el.classList.remove("nb-drag-return"), 520);
    }
  };
  on(doc, "pointerup", endDrag);
  on(doc, "pointercancel", endDrag);

  // ---- custom cursor
  const c = opts.cursor;
  if (c && !reduced && finePointer && doc.body) {
    const el = doc.createElement("div");
    el.className = `nb-cursor nb-cursor--${c.kind} is-out`;
    el.setAttribute("aria-hidden", "true");
    el.style.setProperty("--cc", c.color || "#111");
    el.style.setProperty("--cs", `${clamp(Number(c.size) || 10, 4, 48)}px`);
    el.style.setProperty("--ch", String(clamp(Number(c.hoverScale) || 3, 1, 8)));
    el.innerHTML = `<i class="nb-cursor__ring"></i><i class="nb-cursor__dot"></i><span class="nb-cursor__label"></span>`;
    doc.body.appendChild(el);
    const ring = el.children[0] as HTMLElement, dot = el.children[1] as HTMLElement, label = el.children[2] as HTMLElement;
    if (c.hideNative) doc.documentElement.classList.add("nb-cursor-hide");
    let x = -100, y = -100, rx = -100, ry = -100, raf = 0;
    const tick = () => {
      rx += (x - rx) * 0.2; ry += (y - ry) * 0.2;
      dot.style.transform = `translate3d(${x}px,${y}px,0)`;
      ring.style.transform = label.style.transform = `translate3d(${rx}px,${ry}px,0)`;
      raf = Math.abs(x - rx) + Math.abs(y - ry) > 0.2 ? win.requestAnimationFrame(tick) : 0;
    };
    on(doc, "pointermove", (e) => {
      const ev = e as PointerEvent;
      if (ev.pointerType === "touch") return;
      x = ev.clientX; y = ev.clientY;
      if (rx < -50) { rx = x; ry = y; }
      el.classList.remove("is-out");
      const t = (ev.target as Element | null)?.closest?.("[data-cursor-hide],[data-cursor-label],[data-cursor-scale],a,button,[role=button],label,select,summary") as HTMLElement | null;
      const text = t?.getAttribute("data-cursor-label") ?? "";
      el.classList.toggle("is-hidden", !!t?.hasAttribute("data-cursor-hide"));
      el.classList.toggle("is-label", !!text);
      el.classList.toggle("is-hover", !!t && !text && !t.hasAttribute("data-cursor-hide"));
      if (text) label.textContent = text;
      const sc = Number(t?.getAttribute("data-cursor-scale") || 0);
      el.style.setProperty("--ch", String(sc > 0 ? sc : clamp(Number(c.hoverScale) || 3, 1, 8)));
      if (!raf) raf = win.requestAnimationFrame(tick);
    }, { passive: true });
    on(doc.documentElement, "pointerleave", () => el.classList.add("is-out"));
    cleanups.push(() => { win.cancelAnimationFrame(raf); el.remove(); doc.documentElement.classList.remove("nb-cursor-hide"); });
  }

  // ---- new content (route changes, lists) joins in
  const mo = new win.MutationObserver(() => { applyBands(); scanAppear(); scanDraw(); watchLayout(); queueLayout(); request(); });
  if (doc.body) mo.observe(doc.body, { childList: true, subtree: true });
  cleanups.push(() => { mo.disconnect(); win.clearTimeout(bpTimer); if (queued) win.cancelAnimationFrame(queued); if (pq) win.cancelAnimationFrame(pq); if (lq) win.cancelAnimationFrame(lq); });
  applyBands();
  scanAppear();
  scanDraw();
  watchLayout();
  checkLayout();
  update();
  return () => { for (const f of cleanups.splice(0)) f(); };
}

const playing = new WeakMap<Element, Animation>();

/** Plays a library animation on a layer (Play animation step). Resolves when it ends (right away for endless ones). */
export function playAnimation(target: string, anim: PlayableAnimation | undefined, mode: "play" | "reverse" | "stop" = "play", doc: Document = document): Promise<void> {
  const win = doc.defaultView ?? window;
  const els = target ? Array.from(doc.querySelectorAll<HTMLElement>(`[data-mid="${target.replace(/["\\]/g, "")}"]`)) : [];
  const reduced = !!win.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  return Promise.all(els.map((el) => {
    playing.get(el)?.cancel();
    playing.delete(el);
    if (mode === "stop" || !anim || typeof el.animate !== "function") return Promise.resolve();
    const flip = anim.direction === "reverse" ? "normal" : anim.direction === "normal" ? "reverse" : "alternate-reverse";
    const a = el.animate(anim.keyframes as Keyframe[], {
      duration: reduced ? 1 : anim.duration, delay: reduced ? 0 : anim.delay,
      iterations: anim.iterations === "infinite" ? Infinity : Math.max(1, anim.iterations),
      direction: mode === "reverse" ? flip : anim.direction, fill: "forwards",
    });
    playing.set(el, a);
    return anim.iterations === "infinite" ? Promise.resolve() : a.finished.then(() => undefined, () => undefined);
  })).then(() => undefined);
}
