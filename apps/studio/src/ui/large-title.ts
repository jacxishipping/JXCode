/**
 * v2.7 iOS large titles: on phones a workspace page opens with its big title; scroll past it and the title moves
 * into the bar at the top (small, centred, on frosted glass), like Settings or Mail on iOS. One listener for every
 * scrolling pane, so pages don't each need code for it.
 */
export function installLargeTitles(): void {
  if (typeof document === "undefined") return;
  const onScroll = (e: Event) => {
    const pane = e.target as HTMLElement;
    if (!(pane instanceof HTMLElement) || !pane.classList.contains("wpage__pane")) return;
    const nav = pane.querySelector<HTMLElement>(":scope > .wpage__nav");
    if (!nav) return;
    const big = pane.querySelector<HTMLElement>(":scope > .wpage__title, :scope h1, :scope h2");
    const at = big ? big.offsetTop + big.offsetHeight - nav.offsetHeight : 44;
    const on = pane.scrollTop > Math.max(8, at);
    if (on !== (nav.dataset.scrolled === "1")) {
      nav.dataset.scrolled = on ? "1" : "0";
      if (on && big) nav.dataset.title = (big.textContent ?? "").trim().slice(0, 40);
    }
  };
  document.addEventListener("scroll", onScroll, { capture: true, passive: true });
}

/**
 * v2.7 edge swipe: on phones, drag from the left edge of a workspace page to go back (the page follows your finger,
 * then springs home or slides away), the way every iOS navigation stack works. It presses the page's own back
 * button, so where "back" goes stays decided in one place.
 */
export function installEdgeSwipe(): void {
  if (typeof document === "undefined") return;
  let start: { x: number; y: number; pane: HTMLElement; back: HTMLButtonElement; on: boolean } | null = null;
  document.addEventListener("touchstart", (e) => {
    const t = e.touches[0];
    if (!t || e.touches.length > 1 || t.clientX > 22) { start = null; return; }
    const pane = (e.target as HTMLElement | null)?.closest?.<HTMLElement>(".wpage__pane");
    const back = pane?.querySelector<HTMLButtonElement>(":scope > .wpage__nav .back");
    start = pane && back ? { x: t.clientX, y: t.clientY, pane, back, on: false } : null;
  }, { passive: true });
  document.addEventListener("touchmove", (e) => {
    const t = e.touches[0];
    if (!start || !t) return;
    const dx = t.clientX - start.x, dy = t.clientY - start.y;
    if (!start.on && (Math.abs(dy) > 14 && Math.abs(dy) > dx)) { start = null; return; }
    if (dx > 8) start.on = true;
    if (start.on) { start.pane.style.transition = "none"; start.pane.style.transform = `translateX(${Math.max(0, dx)}px)`; start.pane.style.boxShadow = "-8px 0 24px rgba(0,0,0,.12)"; }
  }, { passive: true });
  document.addEventListener("touchend", (e) => {
    const s = start; start = null;
    if (!s || !s.on) return;
    const dx = (e.changedTouches[0]?.clientX ?? s.x) - s.x;
    const pane = s.pane;
    pane.style.transition = "transform .32s cubic-bezier(.2,.9,.25,1)";
    if (dx > Math.min(110, window.innerWidth * 0.3)) {
      pane.style.transform = `translateX(${window.innerWidth}px)`;
      setTimeout(() => { s.back.click(); pane.style.transform = ""; pane.style.transition = ""; pane.style.boxShadow = ""; }, 180);
    } else {
      pane.style.transform = "translateX(0)";
      setTimeout(() => { pane.style.transform = ""; pane.style.transition = ""; pane.style.boxShadow = ""; }, 340);
    }
  }, { passive: true });
}
