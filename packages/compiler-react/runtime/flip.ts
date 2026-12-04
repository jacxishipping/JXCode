import { useCallback, useLayoutEffect, useRef } from "react";

/**
 * Glide between component variants (FLIP): when the variant changes, layers that end up somewhere else
 * animate from where they were instead of jumping. Positions are measured while React renders the new
 * variant (the page still shows the old one), then played right after the change lands.
 *
 * Each layer animates its move relative to its parent, so nested moves add up to the right path.
 */

type Box = { x: number; y: number; w: number; h: number };
export interface FlipOptions {
  /** ms */
  duration: number;
  /** Any CSS easing (cubic-bezier, linear(...) springs). */
  easing: string;
  /** "respect" skips gliding for people who turned on Reduce Motion. */
  reducedMotion?: "respect" | "ignore";
}

const HTML = "http://www.w3.org/1999/xhtml";
const FLIP_ID = "nb-flip";

function measure(root: HTMLElement): Map<Element, Box> {
  const out = new Map<Element, Box>();
  for (const el of root.querySelectorAll("*")) {
    if (el.namespaceURI !== HTML) continue;
    const parent = el.parentElement;
    if (!parent) continue;
    const r = el.getBoundingClientRect(), pr = parent.getBoundingClientRect();
    out.set(el, { x: r.left - pr.left, y: r.top - pr.top, w: r.width, h: r.height });
  }
  return out;
}

function play(root: HTMLElement, before: Map<Element, Box>, o: FlipOptions) {
  const win = root.ownerDocument.defaultView;
  if (!win || typeof root.animate !== "function") return;
  if (o.reducedMotion !== "ignore" && win.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  // Earlier glides that are still running: stop them so "after" is the real layout (before already caught where they were).
  for (const el of before.keys()) for (const a of (el as HTMLElement).getAnimations?.() ?? []) if (a.id === FLIP_ID) a.cancel();
  const after = measure(root);
  const timing: KeyframeAnimationOptions = { duration: Math.max(0, o.duration), easing: o.easing || "ease", id: FLIP_ID };
  for (const [el, b] of before) {
    const a = after.get(el);
    if (!a) continue;
    const appearing = b.w === 0 && b.h === 0 && (a.w > 0 || a.h > 0);
    if (appearing) { (el as HTMLElement).animate([{ opacity: 0 }, { opacity: 1 }], timing); continue; }
    const dx = b.x - a.x, dy = b.y - a.y;
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue;
    (el as HTMLElement).animate([{ translate: `${dx}px ${dy}px` }, { translate: "0px 0px" }], { ...timing, composite: "add" });
  }
}

/** Returns a ref for the component's root element. `key` is the variant being shown. */
export function useVariantFlip(key: string, o: FlipOptions & { on?: boolean }): (el: HTMLElement | null) => void {
  const root = useRef<HTMLElement | null>(null);
  const last = useRef(key);
  const snap = useRef<{ key: string; boxes: Map<Element, Box> } | null>(null);
  const on = o.on !== false;
  // Rendering the new variant: the page still shows the old one, so this is where layers start from.
  if (on && key !== last.current && root.current && snap.current?.key !== key) snap.current = { key, boxes: measure(root.current) };
  useLayoutEffect(() => {
    if (key === last.current) return;
    last.current = key;
    const s = snap.current;
    snap.current = null;
    if (on && s && s.key === key && root.current) play(root.current, s.boxes, o);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return useCallback((el: HTMLElement | null) => { root.current = el; }, []);
}
