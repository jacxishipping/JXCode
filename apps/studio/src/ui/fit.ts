import { useLayoutEffect, useRef, useState } from "react";

/**
 * Polish: a bar that fits at any width. Each render, if the bar overflows (a group is clipped or two groups
 * touch), go up one level; levels hide or fold things (the caller decides what). Widening or new content starts
 * over at 0, so it always lands on the fullest bar that fits. All before paint: no flicker.
 * (A restart bumps a generation counter, so it re-renders even when the level is already 0.)
 */
export function useFit(max: number, deps: unknown[] = []) {
  const ref = useRef<HTMLElement | null>(null);
  const [st, set] = useState({ level: 0, gen: 0 });
  const width = useRef(0);
  const mounted = useRef(false);
  const restart = () => set((s) => ({ level: 0, gen: s.gen + 1 }));
  useLayoutEffect(() => {
    const el = ref.current;
    if (el && st.level < max && overflows(el)) set((s) => (s.gen === st.gen ? { ...s, level: Math.max(s.level, st.level + 1) } : s));
  });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    width.current = Math.round(el.getBoundingClientRect().width);
    const ro = new ResizeObserver(([e]) => {
      const w = Math.round(e!.contentRect.width);
      const grew = w > width.current + 1;
      width.current = w;
      if (grew) restart();
      else if (overflows(el)) set((s) => ({ ...s, level: Math.min(max, s.level + 1) }));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [max, ref.current]); // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => { if (mounted.current) restart(); mounted.current = true; }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  // The first measure can happen before fonts and panels settle: measure again once they have (no flicker:
  // the climb back up runs before paint).
  useLayoutEffect(() => {
    const t = setTimeout(restart, 350);
    void (document as Document & { fonts?: { ready: Promise<unknown> } }).fonts?.ready.then(restart);
    return () => clearTimeout(t);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return { ref, level: st.level };
}
export function overflows(bar: HTMLElement): boolean {
  if (bar.scrollWidth > bar.clientWidth + 1) return true;
  const groups = [...bar.children].filter((c) => (c as HTMLElement).offsetParent !== null) as HTMLElement[];
  for (const g of groups) if (g.scrollWidth > g.clientWidth + 1) return true;
  for (let i = 0; i + 1 < groups.length; i++) {
    const a = groups[i]!.getBoundingClientRect(), b = groups[i + 1]!.getBoundingClientRect();
    if (a.right > b.left - 4) return true;
  }
  return false;
}
