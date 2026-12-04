import { findNode } from "../../../packages/core/src/index.ts";
import { selectionOf, useStudio } from "./state.ts";
import { board } from "./canvas/board-bridge.ts";
import { toggleAgent } from "./agent/agent.ts";

export function handleShortcut(e: KeyboardEvent) {
  const t = e.target as HTMLElement | null;
  const typing = !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable);
  const mod = e.metaKey || e.ctrlKey;
  const st = useStudio.getState();
  if (st.screen !== "editor") return;
  const key = e.key.toLowerCase();
  if (mod && key === "z") { if (typing) return; e.preventDefault(); e.shiftKey ? st.redo() : st.undo(); return; }
  if (mod && key === "y") { if (typing) return; e.preventDefault(); st.redo(); return; }
  if (mod && e.altKey && (key === "k" || e.code === "KeyK")) { e.preventDefault(); if (st.selectedId && !typing) st.makeComponent(st.selectedId); return; }
  if (mod && key === "k") { e.preventDefault(); st.setPalette(!st.palette); return; }
  if (mod && !e.shiftKey && !e.altKey && key === "j") { e.preventDefault(); toggleAgent(); return; }
  if (mod && e.shiftKey && key === "f") { e.preventDefault(); st.setFindOpen(true); return; }
  // Zoom works even while hovering inputs
  // On the board these drive its camera.
  if (mod && (key === "=" || key === "+")) { e.preventDefault(); if (board.live) board.zoomBy(1.25); else st.zoomBy(1.25); return; }
  if (mod && key === "-") { e.preventDefault(); if (board.live) board.zoomBy(0.8); else st.zoomBy(0.8); return; }
  if (mod && key === "0") { e.preventDefault(); if (board.live) board.actual(); else st.setZoom(1); return; }
  if (typing) return;
  if (st.palette) return;
  const sel = selectionOf(st);
  if (e.shiftKey && !mod && (e.code === "Digit1" || key === "!")) { if (board.live) board.fit(); else st.setZoom(0); return; }
  if (e.shiftKey && !mod && (e.code === "Digit2" || key === "@")) { if (board.live) board.focus(); return; }
  if (e.shiftKey && !mod && !e.altKey && e.code === "KeyB" && st.workspace === "design") { e.preventDefault(); st.setBoard(!st.board); return; }
  if (e.shiftKey && !mod && !e.altKey && e.code === "KeyC" && st.workspace === "design") { e.preventDefault(); st.setCodeView(!st.codeView); return; }
  if (e.shiftKey && !mod && !e.altKey && e.code === "KeyR") { e.preventDefault(); st.toggleRulers(); return; }
  if (mod && e.altKey && e.code === "KeyC" && st.selectedId) { e.preventDefault(); st.copyStyle(st.selectedId); return; }
  if (mod && e.altKey && e.code === "KeyV" && sel.length) { e.preventDefault(); st.pasteStyleTo(sel); return; }
  if (mod && key === "c" && st.selectedId) { e.preventDefault(); st.copy(st.selectedId); return; }
  if (mod && key === "x" && st.selectedId) { e.preventDefault(); st.cut(st.selectedId); return; }
  if (mod && key === "v") { e.preventDefault(); st.paste(); return; }
  if (mod && key === "a") { e.preventDefault(); st.selectSiblings(); return; }
  if (mod && e.shiftKey && key === "l" && sel.length) { e.preventDefault(); const n = findNode(st.project!, st.selectedId!)?.node; st.lock(sel, !n?.locked); return; }
  if (mod && key === "g" && st.selectedId) { e.preventDefault(); e.shiftKey ? st.unwrap(st.selectedId) : st.groupSelection(); return; }
  if (!mod && key === "h" && sel.length) { for (const id of sel) st.toggleHidden(id); return; }
  if (mod && key === "d" && sel.length) { e.preventDefault(); st.duplicateSelection(); return; }
  if ((e.key === "Backspace" || e.key === "Delete") && sel.length) { e.preventDefault(); st.removeSelection(); return; }
  if (e.key.startsWith("Arrow") && sel.length && !mod) {
    e.preventDefault();
    const step = e.shiftKey ? 10 : 1;
    const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key] as [number, number];
    if (e.altKey) { if (e.key === "ArrowUp") st.nudge(st.selectedId!, -1); if (e.key === "ArrowDown") st.nudge(st.selectedId!, 1); return; }
    window.dispatchEvent(new CustomEvent("nb-nudge", { detail: { dx: d[0], dy: d[1] } }));
    return;
  }
  if (e.key === "/" && !mod) { e.preventDefault(); st.setPalette("add "); return; }
  if (e.key === "Escape") { if (st.ctxMenu) { st.setCtxMenu(null); return; } if (st.extra.length) { st.select(st.selectedId); return; } if (st.selectedId) st.selectParent(); else st.setSheet(null); return; }
  if (key === "p" && !mod) { st.setMode(st.mode === "edit" ? "preview" : "edit"); }
}
