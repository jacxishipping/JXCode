import { useEffect, useRef } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowDown, ArrowUp, Clipboard, ClipboardPaste, Copy, CopyPlus, EyeOff, Eye, Group, Pencil, Scissors, Trash2, Ungroup, CornerLeftUp, Component as ComponentIcon, Unlink, PencilRuler, Lock, Unlock, Paintbrush, PaintBucket } from "lucide-react";
import { coreRegistry, effectiveStyle, findNode } from "../../../../packages/core/src/index.ts";
import { selectionOf, useStudio } from "../state.ts";

export function ContextMenu() {
  const menu = useStudio((s) => s.ctxMenu);
  const project = useStudio((s) => s.project);
  const device = useStudio((s) => s.device);
  const ref = useRef<HTMLDivElement>(null);
  const st = useStudio.getState();
  useEffect(() => {
    if (!menu) return;
    const close = (e: Event) => { if (!ref.current?.contains(e.target as globalThis.Node)) st.setCtxMenu(null); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") st.setCtxMenu(null); };
    window.addEventListener("pointerdown", close, true);
    window.addEventListener("keydown", esc);
    window.addEventListener("blur", () => st.setCtxMenu(null));
    return () => { window.removeEventListener("pointerdown", close, true); window.removeEventListener("keydown", esc); };
  }, [menu]); // eslint-disable-line
  const hit = menu && project ? findNode(project, menu.nodeId) : undefined;
  const mod = navigator.platform.includes("Mac") ? "⌘" : "Ctrl+";
  const many = selectionOf(st);
  const items = hit && many.length > 1 ? ([
    [`Group ${many.length} layers`, Group, () => st.groupSelection(), `${mod}G`],
    [`Duplicate ${many.length}`, CopyPlus, () => st.duplicateSelection(), `${mod}D`],
    ["Paste style on all", PaintBucket, () => st.pasteStyleTo(many), `⌥${mod}V`],
    [hit.node.locked ? "Unlock all" : "Lock all", hit.node.locked ? Unlock : Lock, () => st.lock(many, !hit.node.locked), `⇧${mod}L`],
    "-",
    [`Delete ${many.length} layers`, Trash2, () => st.removeSelection(), "⌫", true],
  ] as const) : hit ? ([
    ["Select parent", CornerLeftUp, () => st.selectParent(), "Esc"],
    "-",
    ["Copy", Copy, () => st.copy(hit.node.id), `${mod}C`],
    ["Cut", Scissors, () => st.cut(hit.node.id), `${mod}X`],
    ["Paste after", ClipboardPaste, () => st.paste(), `${mod}V`],
    ["Duplicate", CopyPlus, () => st.duplicate(hit.node.id), `${mod}D`],
    "-",
    ...(hit.node.type === "component.instance"
      ? [["Edit component", PencilRuler, () => st.editComponent(String(hit.node.props.component), String(hit.node.props.variant ?? "")), "dbl-click"], ["Detach instance", Unlink, () => st.detach(hit.node.id), ""]]
      : hit.parent ? [["Create component", ComponentIcon, () => st.makeComponent(hit.node.id), `⌥${mod}K`]] : []),
    "-",
    ["Wrap in stack", Group, () => st.wrap(hit.node.id), `${mod}G`],
    ...(hit.node.type.startsWith("layout.") ? [["Unwrap", Ungroup, () => st.unwrap(hit.node.id), `⇧${mod}G`]] : []),
    ["Copy style", Paintbrush, () => st.copyStyle(hit.node.id), `⌥${mod}C`],
    ["Paste style", PaintBucket, () => st.pasteStyleTo([hit.node.id]), `⌥${mod}V`],
    [hit.node.locked ? "Unlock" : "Lock", hit.node.locked ? Unlock : Lock, () => st.lock([hit.node.id], !hit.node.locked), `⇧${mod}L`],
    "-",
    ["Move up", ArrowUp, () => st.nudge(hit.node.id, -1), "⌥↑"],
    ["Move down", ArrowDown, () => st.nudge(hit.node.id, 1), "⌥↓"],
    effectiveStyle(hit.node, device, st.project).hidden ? ["Show on " + device, Eye, () => st.toggleHidden(hit.node.id), "H"] : ["Hide on " + device, EyeOff, () => st.toggleHidden(hit.node.id), "H"],
    ["Rename layer", Pencil, () => { const n = window.prompt("Layer name", hit.node.name ?? coreRegistry.get(hit.node.type)?.label ?? ""); if (n !== null) st.rename(hit.node.id, n); }, ""],
    "-",
    ["Delete", Trash2, () => st.remove(hit.node.id), "⌫", true],
  ] as const) : [];
  const W = 230, H = 34 * items.length;
  const x = menu ? Math.min(menu.x, window.innerWidth - W - 8) : 0;
  const y = menu ? Math.min(menu.y, window.innerHeight - H - 8) : 0;
  return (
    <AnimatePresence>
      {menu && hit && (
        <motion.div ref={ref} className="ctx glass" role="menu" style={{ left: x, top: Math.max(8, y) }} initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.98 }} transition={{ duration: 0.12 }}>
          <div className="ctx__head"><Clipboard size={12} strokeWidth={2.6} /> {many.length > 1 ? `${many.length} layers` : hit.node.name ?? coreRegistry.get(hit.node.type)?.label}</div>
          {items.map((it, i) => it === "-" ? <div key={i} className="ctx__sep" /> : (
            <button key={i} type="button" role="menuitem" className={`ctx__item${it[4] ? " danger" : ""}`} onClick={() => { st.setCtxMenu(null); it[2](); }}>
              {(() => { const I = it[1]; return <I size={15} strokeWidth={2.3} />; })()}
              <span>{it[0]}</span><kbd>{it[3]}</kbd>
            </button>
          ))}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
