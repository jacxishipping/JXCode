import { effectiveStyle, findNode } from "../../../../packages/core/src/index.ts";
import { board, isBoardDoc } from "./board-bridge.ts";
import { selectionOf, useStudio } from "../state.ts";
import { pageGuides } from "./guides.ts";

/**
 * Direct manipulation inside the canvas iframe:
 * - 8 resize handles + live W×H badge (sets width/height on the current breakpoint or variant)
 * - drag absolute/fixed layers to move them, snapping to parent + sibling edges with smart guides
 * - hold Alt and hover to measure distances
 * - Ctrl/Cmd + wheel zooms
 */

export const TRANSFORM_CSS = `
#nb-handles { position: absolute; z-index: 9998; pointer-events: none; display: none; }
#nb-handles .h { position: absolute; width: 9px; height: 9px; background: #fff; border: 1.5px solid #0A84FF; border-radius: 2.5px; pointer-events: auto; box-shadow: 0 1px 3px rgba(0,0,0,.18); }
#nb-handles .h:hover { background: #0A84FF; }
#nb-handles .h[data-d=nw] { left: -5px; top: -5px; cursor: nwse-resize; } #nb-handles .h[data-d=ne] { right: -5px; top: -5px; cursor: nesw-resize; }
#nb-handles .h[data-d=sw] { left: -5px; bottom: -5px; cursor: nesw-resize; } #nb-handles .h[data-d=se] { right: -5px; bottom: -5px; cursor: nwse-resize; }
#nb-handles .h[data-d=n] { left: calc(50% - 5px); top: -5px; cursor: ns-resize; } #nb-handles .h[data-d=s] { left: calc(50% - 5px); bottom: -5px; cursor: ns-resize; }
#nb-handles .h[data-d=w] { left: -5px; top: calc(50% - 5px); cursor: ew-resize; } #nb-handles .h[data-d=e] { right: -5px; top: calc(50% - 5px); cursor: ew-resize; }
#nb-size { position: absolute; left: 50%; bottom: -26px; transform: translateX(-50%); background: #0A84FF; color: #fff; font: 600 11px -apple-system, system-ui, sans-serif; padding: 3px 7px; border-radius: 6px; white-space: nowrap; display: none; font-variant-numeric: tabular-nums; }
#nb-handles.is-active #nb-size { display: block; }
#nb-guides, #nb-measure { position: absolute; left: 0; top: 0; width: 0; height: 0; z-index: 9997; pointer-events: none; }
#nb-guides i { position: absolute; background: #FF2D55; }
#nb-measure i { position: absolute; background: #FF2D55; }
#nb-measure b { position: absolute; transform: translate(-50%, -50%); background: #FF2D55; color: #fff; font: 700 10.5px -apple-system, system-ui, sans-serif; padding: 2px 5px; border-radius: 5px; white-space: nowrap; }
#nb-measure .box { position: absolute; outline: 1px dashed #FF2D55; background: rgba(255,45,85,.04); }
.nb-multi { outline: 2px solid rgba(10,132,255,.7) !important; outline-offset: -2px; }
.nb-locked { cursor: not-allowed !important; }
.nb-moving, .nb-moving * { cursor: grabbing !important; user-select: none !important; }
#nb-handles .h--rot { left: calc(50% - 6px); top: -30px; width: 12px; height: 12px; border-radius: 50%; cursor: grab; }
/* v2.3e: an invisible grab area around the rotate handle (it sits clear of the layer), easy to catch zoomed out. */
#nb-handles .h--rot::before { content: ""; position: absolute; inset: -8px; border-radius: 50%; }
#nb-handles .h--rot::after { content: ""; position: absolute; left: 4.25px; top: 12px; width: 1.5px; height: 14px; background: #0A84FF; }
#nb-marquee { position: absolute; z-index: 9999; pointer-events: none; display: none; border: 1px solid #0A84FF; background: rgba(10,132,255,.08); border-radius: 2px; }
#nb-gridov { position: absolute; z-index: 9996; pointer-events: none; display: none; }
#nb-gridov i { position: absolute; top: 0; bottom: 0; background: rgba(255,45,85,.06); outline: 1px dashed rgba(255,45,85,.5); outline-offset: -1px; }
#nb-gridov b { position: absolute; left: 0; top: -20px; background: #FF2D55; color: #fff; font: 700 10.5px -apple-system, system-ui, sans-serif; padding: 2px 6px; border-radius: 5px; white-space: nowrap; }
.nb-panning, .nb-panning * { cursor: grab !important; }
#nb-ruler-x, #nb-ruler-y { position: fixed; z-index: 10000; pointer-events: none; display: none; background: rgba(246,246,248,.94); font: 600 9px/1 -apple-system, system-ui, sans-serif; color: #8E8E93; -webkit-backdrop-filter: blur(8px); backdrop-filter: blur(8px); }
#nb-ruler-x { left: 0; right: 0; top: 0; height: 18px; border-bottom: 1px solid rgba(60,60,67,.18); background-image: linear-gradient(90deg, rgba(60,60,67,.35) 1px, transparent 1px), linear-gradient(90deg, rgba(60,60,67,.18) 1px, transparent 1px); background-size: 100px 18px, 10px 5px; background-repeat: repeat-x; background-position: var(--rx, 0) 0, var(--rx, 0) 13px; }
#nb-ruler-y { left: 0; top: 18px; bottom: 0; width: 18px; border-right: 1px solid rgba(60,60,67,.18); background-image: linear-gradient(180deg, rgba(60,60,67,.35) 1px, transparent 1px), linear-gradient(180deg, rgba(60,60,67,.18) 1px, transparent 1px); background-size: 18px 100px, 5px 10px; background-repeat: repeat-y; background-position: 0 var(--ry, 0), 13px var(--ry, 0); }
#nb-ruler-x span, #nb-ruler-y span { position: absolute; }
#nb-ruler-x span { top: 3px; transform: translateX(3px); }
#nb-ruler-y span { left: 2px; transform: rotate(-90deg) translateX(-100%); transform-origin: 0 0; }
#nb-ruler-x i, #nb-ruler-y i { position: absolute; background: rgba(10,132,255,.22); border: 0 solid #0A84FF; }
#nb-ruler-x i { top: 0; bottom: 0; border-width: 0 1px; }
#nb-ruler-y i { left: 0; right: 0; border-width: 1px 0; }
#nb-ruler-x b, #nb-ruler-y b { position: absolute; color: #0A84FF; font-weight: 800; }
body.nb-rulers { padding-top: 0; }
`;

const DIRS = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];
const SNAP = 6;

function ensure(doc: Document) {
  let box = doc.getElementById("nb-handles");
  if (!box) {
    box = doc.createElement("div");
    box.id = "nb-handles";
    box.innerHTML = DIRS.map((d) => `<span class="h" data-d="${d}"></span>`).join("") + `<span class="h h--rot" data-d="rot" title="Rotate (Shift snaps to 15°)"></span><span id="nb-size"></span>`;
    doc.body.appendChild(box);
    for (const id of ["nb-guides", "nb-measure", "nb-marquee", "nb-gridov"]) { const g = doc.createElement("div"); g.id = id; doc.body.appendChild(g); }
  }
  return box;
}

const pageRect = (el: Element) => {
  const r = el.getBoundingClientRect();
  const win = el.ownerDocument.defaultView!;
  return { left: r.left + win.scrollX, top: r.top + win.scrollY, width: r.width, height: r.height, right: r.right + win.scrollX, bottom: r.bottom + win.scrollY };
};

/** Position handles over the primary selection (hidden for multi-select / page root / preview). */
export function placeHandles(doc: Document, el: HTMLElement | null, show: boolean) {
  const box = ensure(doc);
  if (!el || !show) { box.style.display = "none"; return; }
  const r = pageRect(el);
  Object.assign(box.style, { display: "block", left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
}

/** Rulers along the top + left of the canvas (page px), with the selection's span in blue. */
export function placeRulers(doc: Document, el: HTMLElement | null, show: boolean) {
  if (isBoardDoc(doc)) show = false;
  const win = doc.defaultView!;
  let rx = doc.getElementById("nb-ruler-x"), ry = doc.getElementById("nb-ruler-y");
  if (!rx || !ry) {
    rx = doc.createElement("div"); rx.id = "nb-ruler-x"; ry = doc.createElement("div"); ry.id = "nb-ruler-y";
    doc.body.append(rx, ry);
    const again = () => { const st = useStudio.getState(); placeRulers(doc, st.selectedId ? doc.querySelector<HTMLElement>(`[data-nid="${st.selectedId}"]`) : null, st.rulers && st.mode === "edit"); };
    win.addEventListener("scroll", again, { passive: true });
    // The studio scrolls the device frame too: keep the rulers pinned to the visible top of the canvas.
    (win.frameElement as HTMLElement | null)?.ownerDocument.addEventListener("scroll", again, { capture: true, passive: true });
  }
  if (!show) { rx.style.display = "none"; ry.style.display = "none"; return; }
  rx.style.display = "block"; ry.style.display = "block";
  const sx = win.scrollX, sy = win.scrollY, w = win.innerWidth, h = win.innerHeight;
  // How much of the frame's top is tucked under the studio's top bar (the frame itself can scroll in the stage).
  let top = 0;
  const fe = win.frameElement as HTMLElement | null;
  if (fe) {
    const fr = fe.getBoundingClientRect(), scale = fr.width / w || 1;
    const bar = fe.ownerDocument.querySelector(".topbar")?.getBoundingClientRect();
    if (bar) top = Math.min(Math.max(0, (bar.bottom - fr.top) / scale), Math.max(0, h - 60));
  }
  doc.body.dataset.rulerTop = String(Math.round(top));
  rx.style.top = `${top}px`; ry.style.top = `${top + 18}px`;
  rx.style.setProperty("--rx", `${-sx % 100}px`);
  ry.style.setProperty("--ry", `${(-(sy + top) % 100) - 18}px`);
  const xs: string[] = [], ys: string[] = [];
  for (let v = Math.floor(sx / 100) * 100; v < sx + w; v += 100) if (v - sx >= 0) xs.push(`<span style="left:${v - sx}px">${v}</span>`);
  for (let v = Math.ceil((sy + top + 18) / 100) * 100; v < sy + h; v += 100) ys.push(`<span style="top:${v - sy - top - 18}px">${v}</span>`);
  if (el) {
    const r = el.getBoundingClientRect();
    xs.push(`<i style="left:${r.left}px;width:${Math.max(0, r.width - 2)}px"></i><b style="left:${r.left + 3}px;top:3px">${Math.round(r.left + sx)}</b><b style="left:${Math.max(r.left + 30, r.right - 26)}px;top:3px">${Math.round(r.width)}</b>`);
    ys.push(`<i style="top:${r.top - top - 18}px;height:${Math.max(0, r.height - 2)}px"></i>`);
  }
  rx.innerHTML = xs.join("");
  ry.innerHTML = ys.join("");
}

/** Dashed column tracks over a selected grid. */
export function placeGridOverlay(doc: Document, el: HTMLElement | null) {
  ensure(doc);
  const ov = doc.getElementById("nb-gridov")!;
  const cs = el ? doc.defaultView!.getComputedStyle(el) : null;
  if (!el || !cs || cs.display !== "grid") { ov.style.display = "none"; return; }
  const cols = cs.gridTemplateColumns.split(" ").map(parseFloat).filter((n) => !Number.isNaN(n));
  const gap = parseFloat(cs.columnGap) || 0;
  const r = pageRect(el);
  const pl = parseFloat(cs.paddingLeft) || 0, pt = parseFloat(cs.paddingTop) || 0, pb = parseFloat(cs.paddingBottom) || 0;
  Object.assign(ov.style, { display: "block", left: `${r.left + pl}px`, top: `${r.top + pt}px`, width: `${r.width - pl * 2}px`, height: `${Math.max(0, r.height - pt - pb)}px` });
  let x = 0;
  ov.innerHTML = cols.map((w) => { const h = `<i style="left:${x}px;width:${w}px"></i>`; x += w + gap; return h; }).join("") + `<b>${cols.length} column${cols.length === 1 ? "" : "s"}</b>`;
}

/** Canvas drags keep the browser focus where it was; drop it so Ctrl+Z undoes the drag, not the last text field. */
const blurStudio = () => { const a = document.activeElement as HTMLElement | null; if (a && a !== document.body && a.tagName !== "IFRAME") a.blur(); };

function nodeInfo(id: string) {
  const st = useStudio.getState();
  const hit = st.project ? findNode(st.project, id) : undefined;
  if (!hit) return null;
  const s = effectiveStyle(hit.node, st.device, st.project);
  return { hit, s, abs: s.position === "absolute" || s.position === "fixed" };
}

function clearGuides(doc: Document) { const g = doc.getElementById("nb-guides"); if (g) g.innerHTML = ""; }
function guide(doc: Document, x: number | null, y: number | null, span: { a: number; b: number }) {
  const g = doc.getElementById("nb-guides")!;
  const i = doc.createElement("i");
  if (x !== null) Object.assign(i.style, { left: `${x}px`, top: `${span.a}px`, width: "1px", height: `${span.b - span.a}px` });
  else Object.assign(i.style, { top: `${y}px`, left: `${span.a}px`, height: "1px", width: `${span.b - span.a}px` });
  g.appendChild(i);
}

export function clearMeasure(doc: Document) { const m = doc.getElementById("nb-measure"); if (m) m.innerHTML = ""; }

/** Alt + hover: distances between the selection and the hovered layer (or its parent edges). */
export function measure(doc: Document, sel: HTMLElement, other: HTMLElement) {
  const m = doc.getElementById("nb-measure");
  if (!m) return;
  m.innerHTML = "";
  const a = pageRect(sel), b = pageRect(other);
  const line = (x1: number, y1: number, x2: number, y2: number, label: number) => {
    if (Math.round(label) <= 0) return;
    const i = doc.createElement("i");
    Object.assign(i.style, x1 === x2 ? { left: `${x1}px`, top: `${Math.min(y1, y2)}px`, width: "1px", height: `${Math.abs(y2 - y1)}px` } : { top: `${y1}px`, left: `${Math.min(x1, x2)}px`, height: "1px", width: `${Math.abs(x2 - x1)}px` });
    const t = doc.createElement("b");
    t.textContent = String(Math.round(label));
    Object.assign(t.style, { left: `${(x1 + x2) / 2}px`, top: `${(y1 + y2) / 2}px` });
    m.append(i, t);
  };
  const boxEl = doc.createElement("div");
  boxEl.className = "box";
  Object.assign(boxEl.style, { left: `${b.left}px`, top: `${b.top}px`, width: `${b.width}px`, height: `${b.height}px` });
  m.appendChild(boxEl);
  const cx = a.left + a.width / 2, cy = a.top + a.height / 2;
  const contains = b.left <= a.left && b.right >= a.right && b.top <= a.top && b.bottom >= a.bottom;
  if (contains) {
    line(cx, b.top, cx, a.top, a.top - b.top);
    line(cx, a.bottom, cx, b.bottom, b.bottom - a.bottom);
    line(b.left, cy, a.left, cy, a.left - b.left);
    line(a.right, cy, b.right, cy, b.right - a.right);
    return;
  }
  const midY = Math.max(a.top, b.top) < Math.min(a.bottom, b.bottom) ? (Math.max(a.top, b.top) + Math.min(a.bottom, b.bottom)) / 2 : cy;
  const midX = Math.max(a.left, b.left) < Math.min(a.right, b.right) ? (Math.max(a.left, b.left) + Math.min(a.right, b.right)) / 2 : cx;
  if (a.right <= b.left) line(a.right, midY, b.left, midY, b.left - a.right);
  else if (b.right <= a.left) line(b.right, midY, a.left, midY, a.left - b.right);
  if (a.bottom <= b.top) line(midX, a.bottom, midX, b.top, b.top - a.bottom);
  else if (b.bottom <= a.top) line(midX, b.bottom, midX, a.top, a.top - b.bottom);
}

/** Wires up resize + move + wheel zoom. Returns cleanup. `repaint` re-places selection chrome. */
export function installTransform(doc: Document, repaint: () => void): () => void {
  const box = ensure(doc);
  const size = doc.getElementById("nb-size")!;
  let suppressClick = false;

  // ---------- resize ----------
  const onHandleDown = (e: PointerEvent) => {
    const h = (e.target as HTMLElement).closest(".h") as HTMLElement | null;
    if (!h) return;
    const st = useStudio.getState();
    const id = st.selectedId;
    const el = id ? doc.querySelector<HTMLElement>(`[data-nid="${id}"]`) : null;
    const info = id ? nodeInfo(id) : null;
    if (!el || !info) return;
    e.preventDefault(); e.stopPropagation();
    blurStudio();
    const d = h.dataset.d!;
    if (d === "rot") {
      const rr = el.getBoundingClientRect();
      const cx = rr.left + rr.width / 2, cy = rr.top + rr.height / 2;
      const a0 = Math.atan2(e.clientY - cy, e.clientX - cx);
      const base = Number(info.s.rotate ?? 0);
      const keepRot = el.style.rotate;
      let ang = base;
      box.classList.add("is-active");
      h.setPointerCapture(e.pointerId);
      const rmove = (ev: PointerEvent) => {
        ang = base + ((Math.atan2(ev.clientY - cy, ev.clientX - cx) - a0) * 180) / Math.PI;
        ang = ev.shiftKey ? Math.round(ang / 15) * 15 : Math.round(ang);
        ang = ((ang + 540) % 360) - 180;
        el.style.rotate = `${ang}deg`;
        size.textContent = `${ang}°`;
      };
      const rup = () => {
        h.removeEventListener("pointermove", rmove);
        h.removeEventListener("pointerup", rup);
        box.classList.remove("is-active");
        el.style.rotate = keepRot;
        if (ang !== base) useStudio.getState().setStyle(id!, { rotate: ang || undefined });
        suppressClick = true;
        setTimeout(() => { suppressClick = false; }, 50);
      };
      h.addEventListener("pointermove", rmove);
      h.addEventListener("pointerup", rup);
      return;
    }
    const r = el.getBoundingClientRect();
    const start = { x: e.clientX, y: e.clientY, w: r.width, h: r.height, left: el.offsetLeft, top: el.offsetTop };
    const ratio = start.w / Math.max(1, start.h);
    const keep = { width: el.style.width, height: el.style.height, flex: el.style.flex, left: el.style.left, top: el.style.top, maxWidth: el.style.maxWidth };
    let w = start.w, hh = start.h, nl = start.left, nt = start.top;
    const useW = d.includes("e") || d.includes("w"), useH = d.includes("n") || d.includes("s");
    box.classList.add("is-active");
    h.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - start.x, dy = ev.clientY - start.y;
      if (useW) w = Math.max(8, start.w + (d.includes("e") ? dx : -dx));
      if (useH) hh = Math.max(8, start.h + (d.includes("s") ? dy : -dy));
      if (ev.shiftKey && useW && useH) hh = w / ratio;
      w = Math.round(w); hh = Math.round(hh);
      if (useW) { el.style.width = `${w}px`; el.style.flex = "0 0 auto"; el.style.maxWidth = "none"; }
      if (useH) el.style.height = `${hh}px`;
      if (info.abs && d.includes("w")) { nl = Math.round(start.left + (start.w - w)); el.style.left = `${nl}px`; }
      if (info.abs && d.includes("n")) { nt = Math.round(start.top + (start.h - hh)); el.style.top = `${nt}px`; }
      size.textContent = `${useW ? w : Math.round(start.w)} × ${useH ? hh : Math.round(start.h)}`;
      repaint();
    };
    const up = () => {
      h.removeEventListener("pointermove", move);
      h.removeEventListener("pointerup", up);
      box.classList.remove("is-active");
      Object.assign(el.style, keep);
      const patch: Record<string, unknown> = {};
      if (useW && Math.abs(w - start.w) >= 1) patch.width = w;
      if (useH && Math.abs(hh - start.h) >= 1) patch.height = hh;
      if (info.abs && d.includes("w") && nl !== start.left) { patch.left = nl; patch.right = undefined; }
      if (info.abs && d.includes("n") && nt !== start.top) { patch.top = nt; patch.bottom = undefined; }
      if (Object.keys(patch).length) useStudio.getState().setStyle(id!, patch);
      suppressClick = true;
      setTimeout(() => { suppressClick = false; }, 50);
    };
    h.addEventListener("pointermove", move);
    h.addEventListener("pointerup", up);
  };
  box.addEventListener("pointerdown", onHandleDown);

  // ---------- drag-box (marquee) select: drag on a layout's empty background ----------
  const startMarquee = (e: PointerEvent, container: HTMLElement) => {
    blurStudio();
    const mq = doc.getElementById("nb-marquee")!;
    const win = doc.defaultView!;
    const sx = e.clientX + win.scrollX, sy = e.clientY + win.scrollY;
    let active = false;
    let rect = { l: sx, t: sy, r: sx, b: sy };
    const move = (ev: PointerEvent) => {
      const x = ev.clientX + win.scrollX, y = ev.clientY + win.scrollY;
      if (!active && Math.hypot(x - sx, y - sy) < 5) return;
      active = true;
      rect = { l: Math.min(sx, x), t: Math.min(sy, y), r: Math.max(sx, x), b: Math.max(sy, y) };
      Object.assign(mq.style, { display: "block", left: `${rect.l}px`, top: `${rect.t}px`, width: `${rect.r - rect.l}px`, height: `${rect.b - rect.t}px` });
    };
    const up = () => {
      doc.removeEventListener("pointermove", move);
      doc.removeEventListener("pointerup", up);
      mq.style.display = "none";
      if (!active) return;
      const inside = (n: HTMLElement) => { const q = pageRect(n); return q.left >= rect.l - 1 && q.right <= rect.r + 1 && q.top >= rect.t - 1 && q.bottom <= rect.b + 1; };
      const hits = [...container.querySelectorAll<HTMLElement>("[data-nid]")].filter((n) => n !== container && inside(n));
      const top = hits.filter((n) => !hits.some((o) => o !== n && o.contains(n)));
      const st = useStudio.getState();
      const ids = top.map((n) => n.dataset.nid!).filter((x, i, a) => a.indexOf(x) === i && !findNode(st.project!, x)?.node.locked);
      if (ids.length === 1) st.select(ids[0]!);
      else if (ids.length > 1) st.selectMany(ids);
      suppressClick = true;
      setTimeout(() => { suppressClick = false; }, 60);
    };
    doc.addEventListener("pointermove", move);
    doc.addEventListener("pointerup", up);
  };

  // ---------- Space + drag pans the canvas ----------
  let panning = false;
  const startPan = (e: PointerEvent) => {
    e.preventDefault();
    let lx = e.clientX, ly = e.clientY;
    const win = doc.defaultView!;
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - lx, dy = ev.clientY - ly;
      lx = ev.clientX; ly = ev.clientY;
      win.scrollBy(0, -dy);
      const scroller = win.frameElement?.closest(".canvas") as HTMLElement | null;
      if (scroller) scroller.scrollLeft -= dx * (scroller.clientWidth / Math.max(1, win.innerWidth));
    };
    const up = () => { doc.removeEventListener("pointermove", move); doc.removeEventListener("pointerup", up); };
    doc.addEventListener("pointermove", move);
    doc.addEventListener("pointerup", up);
  };
  const typingIn = (t: EventTarget | null) => !!t && ((t as HTMLElement).isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes((t as HTMLElement).tagName));
  const onSpaceDown = (e: KeyboardEvent) => {
    if (e.code !== "Space" || typingIn(e.target)) return;
    // On the board the hand tool lives outside the frame: the board covers its frames while Space is held.
    if (isBoardDoc(doc)) { e.preventDefault(); if (!e.repeat) board.hand(true); return; }
    if (!panning) { panning = true; doc.body.classList.add("nb-panning"); e.preventDefault(); }
  };
  const onSpaceUp = (e: KeyboardEvent) => { if (e.code === "Space") { panning = false; doc.body.classList.remove("nb-panning"); if (isBoardDoc(doc)) board.hand(false); } };
  doc.addEventListener("keydown", onSpaceDown);
  doc.addEventListener("keyup", onSpaceUp);
  window.addEventListener("keyup", onSpaceUp);

  // ---------- move (absolute / fixed layers) ----------
  const onDown = (e: PointerEvent) => {
    // Middle-button drag pans the board, even when it starts on the page being edited.
    if (e.button === 1 && isBoardDoc(doc) && board.live) { e.preventDefault(); board.panFrom(doc, e); return; }
    const st = useStudio.getState();
    if (st.mode !== "edit" || e.button !== 0 || (e.target as HTMLElement).closest("#nb-handles") || (e.target as HTMLElement).isContentEditable) return;
    if (panning) { startPan(e); return; }
    const el = (e.target as Element).closest?.("[data-nid]") as HTMLElement | null;
    if (!el) return;
    const id = el.dataset.nid!;
    const info = nodeInfo(id);
    if (!info?.abs && el === e.target && /^layout\.(section|container|stack|grid|card|collectionList)$/.test(info?.hit.node.type ?? "")) { startMarquee(e, el); return; }
    if (!info?.abs || info.hit.node.locked) return;
    e.preventDefault();
    if (st.selectedId !== id && !e.shiftKey) st.select(id);
    const parent = (el.offsetParent as HTMLElement | null) ?? doc.body;
    const start = { x: e.clientX, y: e.clientY, left: el.offsetLeft, top: el.offsetTop };
    const keep = { left: el.style.left, top: el.style.top, right: el.style.right, bottom: el.style.bottom };
    const pr = parent.getBoundingClientRect();
    const w = el.offsetWidth, h = el.offsetHeight, pw = parent.clientWidth, ph = parent.clientHeight;
    const sibs = [...parent.querySelectorAll<HTMLElement>(":scope > [data-nid]")].filter((s) => s !== el);
    const xs = [0, (pw - w) / 2, pw - w, ...sibs.flatMap((s) => [s.offsetLeft, s.offsetLeft + s.offsetWidth - w, s.offsetLeft + s.offsetWidth / 2 - w / 2, s.offsetLeft + s.offsetWidth, s.offsetLeft - w])];
    const ys = [0, (ph - h) / 2, ph - h, ...sibs.flatMap((s) => [s.offsetTop, s.offsetTop + s.offsetHeight - h, s.offsetTop + s.offsetHeight / 2 - h / 2, s.offsetTop + s.offsetHeight, s.offsetTop - h])];
    let moving = false, nx = start.left, ny = start.top;
    const win = doc.defaultView!;
    // Ruler guides (page coordinates) are snap targets too: left edge, right edge or center on the guide.
    if (useStudio.getState().rulers) {
      const g = pageGuides(), gx0 = pr.left + win.scrollX, gy0 = pr.top + win.scrollY;
      for (const x of g.v) xs.push(x - gx0, x - gx0 - w, x - gx0 - w / 2);
      for (const y of g.h) ys.push(y - gy0, y - gy0 - h, y - gy0 - h / 2);
    }
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - start.x, dy = ev.clientY - start.y;
      if (!moving && Math.hypot(dx, dy) < 3) return;
      if (!moving) { moving = true; doc.body.classList.add("nb-moving"); }
      nx = start.left + dx; ny = start.top + dy;
      clearGuides(doc);
      if (!ev.altKey) {
        const bx = xs.reduce((best, c) => (Math.abs(c - nx) < Math.abs(best - nx) ? c : best), Infinity);
        const by = ys.reduce((best, c) => (Math.abs(c - ny) < Math.abs(best - ny) ? c : best), Infinity);
        const ox = pr.left + win.scrollX, oy = pr.top + win.scrollY;
        if (Math.abs(bx - nx) <= SNAP) { nx = bx; const gx = ox + (Math.abs(bx - (pw - w) / 2) < 0.5 ? pw / 2 : bx === pw - w ? pw : bx + (sibs.some((s) => Math.abs(s.offsetLeft + s.offsetWidth - w - bx) < 0.5) ? w : 0)); guide(doc, gx, null, { a: oy, b: oy + ph }); }
        if (Math.abs(by - ny) <= SNAP) { ny = by; const gy = oy + (Math.abs(by - (ph - h) / 2) < 0.5 ? ph / 2 : by === ph - h ? ph : by + (sibs.some((s) => Math.abs(s.offsetTop + s.offsetHeight - h - by) < 0.5) ? h : 0)); guide(doc, null, gy, { a: ox, b: ox + pw }); }
      }
      nx = Math.round(nx); ny = Math.round(ny);
      Object.assign(el.style, { left: `${nx}px`, top: `${ny}px`, right: "auto", bottom: "auto" });
      size.textContent = `x ${nx}  y ${ny}`;
      box.classList.add("is-active");
      repaint();
    };
    const up = () => {
      doc.removeEventListener("pointermove", move);
      doc.removeEventListener("pointerup", up);
      doc.body.classList.remove("nb-moving");
      box.classList.remove("is-active");
      clearGuides(doc);
      Object.assign(el.style, keep);
      if (moving) {
        useStudio.getState().setStyle(id, { left: nx, top: ny, right: undefined, bottom: undefined });
        suppressClick = true;
        setTimeout(() => { suppressClick = false; }, 50);
      }
    };
    doc.addEventListener("pointermove", move);
    doc.addEventListener("pointerup", up);
  };
  doc.addEventListener("pointerdown", onDown);

  const onClickCapture = (e: MouseEvent) => { if (suppressClick) { e.preventDefault(); e.stopImmediatePropagation(); } };
  doc.addEventListener("click", onClickCapture, true);

  // ---------- Alt measurement ----------
  const onMove = (e: PointerEvent) => {
    const st = useStudio.getState();
    if (!e.altKey || st.mode !== "edit" || !st.selectedId) return clearMeasure(doc);
    const sel = doc.querySelector<HTMLElement>(`[data-nid="${st.selectedId}"]`);
    let other = (e.target as Element).closest?.("[data-nid]") as HTMLElement | null;
    if (!sel || !other) return clearMeasure(doc);
    if (other === sel || sel.contains(other)) other = sel.parentElement?.closest("[data-nid]") as HTMLElement | null;
    if (!other) return clearMeasure(doc);
    measure(doc, sel, other);
  };
  const onKeyUp = (e: KeyboardEvent) => { if (e.key === "Alt") clearMeasure(doc); };
  doc.addEventListener("pointermove", onMove);
  doc.addEventListener("keyup", onKeyUp);
  window.addEventListener("keyup", onKeyUp);

  // ---------- Ctrl/Cmd + wheel zoom ----------
  const onWheel = (e: WheelEvent) => {
    // Board frames are as tall as their page: the wheel moves the board camera instead.
    if (isBoardDoc(doc)) {
      const fr = doc.defaultView?.frameElement as HTMLIFrameElement | null;
      if (fr && board.live) { e.preventDefault(); board.wheel(e, fr); }
      return;
    }
    if (!(e.ctrlKey || e.metaKey)) return;
    e.preventDefault();
    useStudio.getState().zoomBy(e.deltaY < 0 ? 1.1 : 1 / 1.1);
  };
  doc.addEventListener("wheel", onWheel, { passive: false });
  // No middle-click autoscroll inside board frames (that drag pans the board).
  const onMiddle = (e: MouseEvent) => { if (e.button === 1 && isBoardDoc(doc)) e.preventDefault(); };
  doc.addEventListener("mousedown", onMiddle);

  return () => {
    doc.removeEventListener("keydown", onSpaceDown);
    doc.removeEventListener("keyup", onSpaceUp);
    window.removeEventListener("keyup", onSpaceUp);
    box.removeEventListener("pointerdown", onHandleDown);
    doc.removeEventListener("pointerdown", onDown);
    doc.removeEventListener("click", onClickCapture, true);
    doc.removeEventListener("pointermove", onMove);
    doc.removeEventListener("keyup", onKeyUp);
    window.removeEventListener("keyup", onKeyUp);
    doc.removeEventListener("wheel", onWheel);
    doc.removeEventListener("mousedown", onMiddle);
  };
}

/** Align / distribute selected layers. Absolute layers move (left/top); flow layers use align-self. */
export function alignSelection(doc: Document, edge: "left" | "hcenter" | "right" | "top" | "vcenter" | "bottom" | "hdist" | "vdist") {
  const st = useStudio.getState();
  const ids = selectionOf(st);
  if (!ids.length) return;
  const els = ids.map((id) => ({ id, el: doc.querySelector<HTMLElement>(`[data-nid="${id}"]`), info: nodeInfo(id) })).filter((x) => x.el && x.info) as { id: string; el: HTMLElement; info: NonNullable<ReturnType<typeof nodeInfo>> }[];
  const abs = els.filter((x) => x.info.abs);
  const flow = els.filter((x) => !x.info.abs);
  const patches = new Map<string, Record<string, unknown>>();
  const add = (id: string, p: Record<string, unknown>) => patches.set(id, { ...(patches.get(id) ?? {}), ...p });
  if (abs.length) {
    const rel = abs.length > 1 && !edge.endsWith("dist");
    // bounds: selection box (several) or parent (one)
    const b = rel
      ? { l: Math.min(...abs.map((x) => x.el.offsetLeft)), t: Math.min(...abs.map((x) => x.el.offsetTop)), r: Math.max(...abs.map((x) => x.el.offsetLeft + x.el.offsetWidth)), bt: Math.max(...abs.map((x) => x.el.offsetTop + x.el.offsetHeight)) }
      : { l: 0, t: 0, r: (abs[0]!.el.offsetParent as HTMLElement | null)?.clientWidth ?? 0, bt: (abs[0]!.el.offsetParent as HTMLElement | null)?.clientHeight ?? 0 };
    if (edge === "hdist" || edge === "vdist") {
      const hz = edge === "hdist";
      const sorted = [...abs].sort((a, c) => (hz ? a.el.offsetLeft - c.el.offsetLeft : a.el.offsetTop - c.el.offsetTop));
      if (sorted.length >= 3) {
        const first = sorted[0]!.el, last = sorted.at(-1)!.el;
        const span = hz ? last.offsetLeft + last.offsetWidth - first.offsetLeft : last.offsetTop + last.offsetHeight - first.offsetTop;
        const total = sorted.reduce((s, x) => s + (hz ? x.el.offsetWidth : x.el.offsetHeight), 0);
        const gap = (span - total) / (sorted.length - 1);
        let cur = hz ? first.offsetLeft : first.offsetTop;
        for (const x of sorted) { add(x.id, hz ? { left: Math.round(cur), right: undefined } : { top: Math.round(cur), bottom: undefined }); cur += (hz ? x.el.offsetWidth : x.el.offsetHeight) + gap; }
      }
    } else {
      for (const x of abs) {
        const w = x.el.offsetWidth, h = x.el.offsetHeight;
        if (edge === "left") add(x.id, { left: Math.round(b.l), right: undefined });
        if (edge === "hcenter") add(x.id, { left: Math.round((b.l + b.r) / 2 - w / 2), right: undefined });
        if (edge === "right") add(x.id, { left: Math.round(b.r - w), right: undefined });
        if (edge === "top") add(x.id, { top: Math.round(b.t), bottom: undefined });
        if (edge === "vcenter") add(x.id, { top: Math.round((b.t + b.bt) / 2 - h / 2), bottom: undefined });
        if (edge === "bottom") add(x.id, { top: Math.round(b.bt - h), bottom: undefined });
      }
    }
  }
  for (const x of flow) {
    const map: Record<string, string> = { left: "start", top: "start", hcenter: "center", vcenter: "center", right: "end", bottom: "end" };
    if (map[edge]) add(x.id, { alignSelf: map[edge] });
  }
  if (!patches.size) return;
  st.commit((p) => {
    let q = p;
    for (const [id, patch] of patches) q = applyStyle(q, id, patch);
    return q;
  });
  st.flash(edge.endsWith("dist") ? "Distributed" : "Aligned");
}

// Uses the same breakpoint/variant routing as the inspector.
import { setBreakpointStyle, setVariantStyle, type Project, type StyleTokens } from "../../../../packages/core/src/index.ts";
function applyStyle(p: Project, id: string, patch: Record<string, unknown>): Project {
  const st = useStudio.getState();
  if (st.pageId.startsWith("cmp:") && st.variantId && findNode(p, id)?.pageId === st.pageId) return setVariantStyle(p, st.pageId.slice(4), st.variantId, id, patch as StyleTokens);
  return setBreakpointStyle(p, id, st.device, patch as StyleTokens);
}

/** Arrow keys: move absolute layers by dx/dy (measured from where they really are). */
export function nudgeSelection(doc: Document, dx: number, dy: number) {
  const st = useStudio.getState();
  const ids = selectionOf(st).filter((id) => nodeInfo(id)?.abs);
  if (!ids.length) return false;
  st.commit((p) => {
    let q = p;
    for (const id of ids) {
      const el = doc.querySelector<HTMLElement>(`[data-nid="${id}"]`);
      if (!el) continue;
      q = applyStyle(q, id, { left: el.offsetLeft + dx, top: el.offsetTop + dy, right: undefined, bottom: undefined });
    }
    return q;
  }, { coalesce: `nudge:${ids.join()}` });
  return true;
}
