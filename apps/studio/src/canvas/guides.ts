import { setGuides, type Page } from "../../../../packages/core/src/index.ts";
import { currentPage, useStudio } from "../state.ts";

/** Ruler guides: drag out of the top ruler (horizontal) or the left ruler (vertical); drag back onto a ruler to delete. Moving layers snap to them. */
export const GUIDES_CSS = `
#nb-page-guides { position: absolute; left: 0; top: 0; width: 0; height: 0; z-index: 9995; pointer-events: none; }
#nb-page-guides i { position: absolute; pointer-events: auto; }
#nb-page-guides i::after { content: ""; position: absolute; background: #FF2DAA; box-shadow: 0 0 0 .5px rgba(255,255,255,.6); }
#nb-page-guides i.v { top: 0; width: 9px; margin-left: -4px; cursor: ew-resize; }
#nb-page-guides i.v::after { left: 4px; top: 0; bottom: 0; width: 1px; }
#nb-page-guides i.h { left: 0; height: 9px; margin-top: -4px; cursor: ns-resize; }
#nb-page-guides i.h::after { top: 4px; left: 0; right: 0; height: 1px; }
#nb-page-guides i.is-temp::after { background: #FF2DAA; opacity: .8; }
#nb-page-guides b { position: fixed; z-index: 10001; padding: 2px 6px; border-radius: 5px; background: #FF2DAA; color: #fff; font: 700 10.5px -apple-system, system-ui, sans-serif; pointer-events: none; }
body.nb-rulers-on #nb-ruler-x { pointer-events: auto; cursor: ns-resize; }
body.nb-rulers-on #nb-ruler-y { pointer-events: auto; cursor: ew-resize; }
`;

type Guides = NonNullable<Page["guides"]>;
const RULER = 18;

function layer(doc: Document): HTMLElement {
  let g = doc.getElementById("nb-page-guides");
  if (!g) { g = doc.createElement("div"); g.id = "nb-page-guides"; doc.body.appendChild(g); }
  return g;
}

export function pageGuides(): Guides {
  const pg = currentPage(useStudio.getState());
  return { v: pg?.guides?.v ?? [], h: pg?.guides?.h ?? [] };
}

/** Draw the current page's guides (document coordinates). */
export function placePageGuides(doc: Document, show: boolean) {
  const g = layer(doc);
  doc.body.classList.toggle("nb-rulers-on", show);
  if (!show) { g.innerHTML = ""; return; }
  const { v, h } = pageGuides();
  const W = doc.documentElement.scrollWidth, H = doc.documentElement.scrollHeight;
  g.innerHTML = [
    ...v.map((x, i) => `<i class="v" data-g="v" data-i="${i}" title="Guide at x ${x}. Drag onto the ruler to remove." style="left:${x}px;height:${H}px"></i>`),
    ...h.map((y, i) => `<i class="h" data-g="h" data-i="${i}" title="Guide at y ${y}. Drag onto the ruler to remove." style="top:${y}px;width:${W}px"></i>`),
  ].join("");
}

function save(next: Guides) {
  const st = useStudio.getState();
  const pg = currentPage(st);
  if (!pg || st.pageId.startsWith("cmp:")) return;
  st.commit((p) => setGuides(p, pg.id, next));
}

/** Pointer handling for creating, moving and deleting guides. Returns a cleanup. */
export function installGuides(doc: Document, repaint: () => void): () => void {
  const win = doc.defaultView!;
  const drag = (axis: "v" | "h", index: number | null, e: PointerEvent) => {
    e.preventDefault(); e.stopPropagation();
    const g = layer(doc);
    const temp = doc.createElement("i");
    temp.className = `${axis} is-temp`;
    const label = doc.createElement("b");
    g.append(temp, label);
    const original = index !== null ? g.querySelector<HTMLElement>(`i[data-g="${axis}"][data-i="${index}"]`) : null;
    if (original) original.style.display = "none";
    const at = (ev: PointerEvent) => Math.round(axis === "v" ? ev.clientX + win.scrollX : ev.clientY + win.scrollY);
    const rulerTop = Number(doc.body.dataset.rulerTop || 0);
    const overRuler = (ev: PointerEvent) => (axis === "v" ? ev.clientX < RULER : ev.clientY < rulerTop + RULER);
    const W = doc.documentElement.scrollWidth, H = doc.documentElement.scrollHeight;
    const show = (ev: PointerEvent) => {
      const pos = at(ev);
      if (axis === "v") Object.assign(temp.style, { left: `${pos}px`, height: `${H}px`, display: overRuler(ev) ? "none" : "block" });
      else Object.assign(temp.style, { top: `${pos}px`, width: `${W}px`, display: overRuler(ev) ? "none" : "block" });
      label.textContent = overRuler(ev) ? (index !== null ? "Release to remove" : "Drag onto the page") : `${axis === "v" ? "x" : "y"} ${pos}`;
      Object.assign(label.style, { left: `${ev.clientX + 12}px`, top: `${ev.clientY + 12}px` });
    };
    show(e);
    const move = (ev: PointerEvent) => show(ev);
    const up = (ev: PointerEvent) => {
      win.removeEventListener("pointermove", move, true);
      win.removeEventListener("pointerup", up, true);
      temp.remove(); label.remove();
      const cur = pageGuides();
      const list = [...cur[axis]];
      if (index !== null) list.splice(index, 1);
      if (!overRuler(ev)) list.push(at(ev));
      save({ ...cur, [axis]: list });
      repaint();
    };
    win.addEventListener("pointermove", move, true);
    win.addEventListener("pointerup", up, true);
  };
  const onDown = (e: PointerEvent) => {
    const st = useStudio.getState();
    if (st.mode !== "edit" || !st.rulers) return;
    const t = e.target as HTMLElement;
    if (t.id === "nb-ruler-x" || t.closest?.("#nb-ruler-x")) return drag("h", null, e);
    if (t.id === "nb-ruler-y" || t.closest?.("#nb-ruler-y")) return drag("v", null, e);
    const gl = t.closest?.("#nb-page-guides i[data-g]") as HTMLElement | null;
    if (gl) drag(gl.dataset.g as "v" | "h", Number(gl.dataset.i), e);
  };
  doc.addEventListener("pointerdown", onDown, true);
  const style = doc.createElement("style");
  style.id = "nb-guides-css";
  style.textContent = GUIDES_CSS;
  doc.head.appendChild(style);
  return () => { doc.removeEventListener("pointerdown", onDown, true); style.remove(); };
}
