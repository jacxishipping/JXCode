/** Replays a node's appear animation on the canvas (edit mode). Split text gets split just for the replay. */
export function replayAppear(doc: Document, nodeId: string, totalMs: number, split?: "words" | "letters" | "lines", stagger = 40) {
  const el = doc.querySelector<HTMLElement>(`[data-nid="${nodeId}"]`);
  if (!el) return;
  const w = el.ownerDocument.defaultView!, r = el.getBoundingClientRect();
  w.scrollBy({ top: r.top + r.height / 2 - w.innerHeight / 2 });   // not scrollIntoView: that scrolls the studio around the frame too
  const restore = split ? splitForReplay(el, split) : null;
  const groups = split ? Number(el.querySelector(".nb-split")?.getAttribute("data-count") ?? 1) : 1;
  const total = totalMs + (split ? stagger * Math.max(0, groups - 1) : 0);
  el.classList.remove("is-in");
  el.setAttribute("data-appear", String(total));
  void el.offsetWidth;
  const win = doc.defaultView ?? window;
  win.requestAnimationFrame(() => win.requestAnimationFrame(() => el.classList.add("is-in")));
  win.setTimeout(() => { el.removeAttribute("data-appear"); el.classList.remove("is-in"); restore?.(); }, total + 120);
}

/** Wraps the text in .nb-w pieces (like SplitText) and returns how to put the original nodes back (React keeps owning them). */
function splitForReplay(el: HTMLElement, by: "words" | "letters" | "lines"): () => void {
  const doc = el.ownerDocument;
  const originals = Array.from(el.childNodes);
  const holder = doc.createElement("span");
  holder.className = "nb-split";
  let i = 0;
  const piece = (t: string) => { const s = doc.createElement("span"); s.className = "nb-w"; s.style.setProperty("--i", String(i++)); s.textContent = t; return s; };
  for (const tok of (el.textContent ?? "").split(/(\s+)/).filter((t) => t !== "")) {
    if (/^\s+$/.test(tok)) { holder.append(tok); continue; }
    if (by === "letters") { const wd = doc.createElement("span"); wd.className = "nb-wd"; for (const ch of Array.from(tok)) wd.append(piece(ch)); holder.append(wd); }
    else holder.append(piece(tok));
  }
  el.replaceChildren(holder);
  let count = i;
  if (by === "lines") {
    let line = -1, top = -Infinity;
    for (const w of Array.from(holder.querySelectorAll<HTMLElement>(".nb-w"))) { if (Math.abs(w.offsetTop - top) > 2) { line++; top = w.offsetTop; } w.style.setProperty("--i", String(line)); }
    count = line + 1;
  }
  holder.setAttribute("data-count", String(count));
  return () => el.replaceChildren(...originals);
}
