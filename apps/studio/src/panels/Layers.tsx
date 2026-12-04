import { useState, type DragEvent as RDragEvent } from "react";
import { ChevronRight, ArrowUp, ArrowDown, Copy, Trash2, EyeOff, Sparkles, Lock, Unlock, Search, X, GitBranch } from "lucide-react";
import { coreRegistry, effectiveStyle, findNode, htmlLabel, htmlLeaf, walkNode, type Node } from "../../../../packages/core/src/index.ts";
import { BlockIcon } from "../ui/icons.tsx";
import { currentPage, useStudio } from "../state.ts";
import { getDrag, setDrag } from "../canvas/dnd.ts";

// v2.7: imported HTML reads like the rest of Layers ("Heading 1", "Box · hero") instead of raw tags; the tag
// itself stays one hover away (title on the row) and on the canvas badge.
const TAG_NAMES: Record<string, string> = {
  div: "Box", section: "Section", article: "Article", aside: "Aside", header: "Header", footer: "Footer", main: "Main", nav: "Nav",
  span: "Text", p: "Paragraph", h1: "Heading 1", h2: "Heading 2", h3: "Heading 3", h4: "Heading 4", h5: "Heading 5", h6: "Heading 6",
  a: "Link", img: "Image", picture: "Picture", button: "Button", ul: "List", ol: "Numbered list", li: "List item", svg: "Drawing",
  path: "Path", circle: "Circle", rect: "Rectangle", g: "Group", form: "Form", input: "Field", textarea: "Text box", select: "Menu",
  label: "Label", strong: "Bold", b: "Bold", em: "Italic", i: "Italic", small: "Small text", br: "Line break", hr: "Divider",
  blockquote: "Quote", figure: "Figure", figcaption: "Caption", video: "Video", audio: "Audio", table: "Table", tr: "Row", td: "Cell", th: "Header cell",
  iframe: "Embed", code: "Code", pre: "Code block", time: "Time", mark: "Highlight", details: "Details", summary: "Summary",
};
export function friendlyHtml(tag: string, attrs?: Record<string, string>): string {
  const t = String(tag).toLowerCase();
  const base = TAG_NAMES[t] ?? htmlLabel(t);
  const cls = attrs?.id ? attrs.id : attrs?.class ? String(attrs.class).trim().split(/\s+/)[0] : "";
  return cls ? `${base} · ${cls}` : base;
}

export function nodeTitle(n: Node): string {
  if (n.name) return n.name;
  if (n.type === "html.element" || n.type === "html.svg") {
    const tag = n.type === "html.svg" ? "svg" : String(n.props.tag ?? "div");
    const label = friendlyHtml(tag, n.props.attrs as Record<string, string> | undefined);
    const text = String(n.props.text ?? "").trim();
    return tag === "#text" ? `“${text.slice(0, 28)}”` : text && !n.children?.length ? `${label}: ${text.slice(0, 24)}` : label;
  }
  if (n.type === "component.instance") return `◆ ${useStudio.getState().project?.components?.find((c) => c.id === n.props.component)?.name ?? "Component"}`;
  if (n.type === "component.slot") {
    const p = useStudio.getState().project;
    const owner = p ? findNode(p, n.id)?.parent : undefined;
    const prop = p?.components?.find((c) => c.id === owner?.props.component)?.props.find((x) => x.key === n.props.slot);
    return `Slot: ${prop?.label ?? String(n.props.slot)}`;
  }
  if (n.type === "code.component") return `</> ${useStudio.getState().project?.codeComponents?.find((c) => c.id === n.props.component)?.name ?? "Code component"}`;
  if (n.type === "layout.repeat") return `Repeater${n.bind?.source ? `: ${n.bind.source.split(".").slice(1).join(".")}` : ""}`;
  const b = n.bind?.text ?? n.bind?.label ?? n.bind?.src ?? n.bind?.items;
  if (b) return `${coreRegistry.get(n.type)?.label ?? n.type}: {${b.split(".").slice(1).join(".")}}`;
  const def = coreRegistry.get(n.type);
  const p = n.props;
  const text = (p.title ?? p.text ?? p.label ?? p.brand ?? "") as string;
  return text ? `${def?.label}: ${String(text).slice(0, 28)}` : def?.label ?? n.type;
}

export function Layers({ onPick }: { onPick?: () => void }) {
  const page = useStudio((s) => currentPage(s))!;
  const selectedId = useStudio((s) => s.selectedId);
  const extra = useStudio((s) => s.extra);
  const [q, setQ] = useState("");
  const query = q.trim().toLowerCase();
  const matches = query ? [...walkNode(page.root, page.id, "")].filter((v) => v.parent && nodeTitle(v.node).toLowerCase().includes(query)) : [];
  return (
    <div className="layers" role="tree">
      <label className="search layers__search">
        <Search size={14} strokeWidth={2.4} />
        <input placeholder="Find layers" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Find layers" />
        {q && <button type="button" aria-label="Clear" onClick={() => setQ("")}><X size={13} strokeWidth={2.6} /></button>}
      </label>
      {query ? (
        <>
          {matches.map((v) => (
            <div key={v.node.id} className={`layer${v.node.id === selectedId ? " is-selected" : extra.includes(v.node.id) ? " is-multi" : ""}`} style={{ paddingLeft: 10 }}
              onClick={(e) => { const st = useStudio.getState(); e.shiftKey ? st.toggleSelect(v.node.id) : st.select(v.node.id); onPick?.(); }}>
              <BlockIcon type={v.node.type} size={12} />
              <span className="layer__name">{nodeTitle(v.node)}</span>
              <span className="layer__in">in {v.parent ? nodeTitle(v.parent).split(":")[0] : "page"}</span>
            </div>
          ))}
          {!matches.length && <p className="empty-note">No layers match "{q}".</p>}
        </>
      ) : (
        <>
          <div className="layers__page">{page.name} <span>{page.route}</span></div>
          {page.id.startsWith("cmp:")
            ? <LayerRow key={page.root.id} node={page.root} depth={0} parentId="" index={0} onPick={onPick} />
            : (page.root.children ?? []).map((c, i) => <LayerRow key={c.id} node={c} depth={0} parentId={page.root.id} index={i} onPick={onPick} />)}
          {!page.root.children?.length && <p className="empty-note">This page is empty. Add a block to get going.</p>}
        </>
      )}
    </div>
  );
}

function LayerRow({ node, depth, parentId, index, onPick }: { node: Node; depth: number; parentId: string; index: number; onPick?: () => void }) {
  const selectedId = useStudio((s) => s.selectedId);
  const multi = useStudio((s) => s.extra.includes(node.id));
  const device = useStudio((s) => s.device);
  const { select, nudge, duplicate, remove, moveTo, rename, setCtxMenu, toggleSelect, lock } = useStudio.getState();
  const [open, setOpen] = useState(true);
  const [editing, setEditing] = useState(false);
  const hidden = effectiveStyle(node, device, useStudio.getState().project).hidden === true;
  const animated = !!(node.effects?.appear || node.effects?.hover || node.effects?.parallax);
  const [dropPos, setDropPos] = useState<"before" | "after" | "inside" | null>(null);
  const def = coreRegistry.get(node.type);
  const hasKids = !!node.children?.length;
  const selected = selectedId === node.id;
  const isSlot = node.type === "component.slot";

  const onDragOver = (e: RDragEvent) => {
    const pl = getDrag();
    if (!pl) return;
    e.preventDefault(); e.stopPropagation();
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const y = e.clientY - r.top;
    const canInside = def?.acceptsChildren && !htmlLeaf(node) && !(pl.kind === "new" && pl.type.startsWith("block."));
    if (isSlot) { setDropPos(canInside ? "inside" : null); return; }
    setDropPos(canInside && y > r.height * 0.3 && y < r.height * 0.7 ? "inside" : y < r.height / 2 ? "before" : "after");
  };
  const onDrop = (e: RDragEvent) => {
    e.preventDefault(); e.stopPropagation();
    const pl = getDrag(); const pos = dropPos;
    setDropPos(null); setDrag(null);
    if (!pl || !pos) return;
    const st = useStudio.getState();
    const target = pos === "inside" ? { parentId: node.id, index: node.children?.length ?? 0 } : { parentId, index: index + (pos === "after" ? 1 : 0) };
    if (pl.kind === "new") st.addBlock(pl.type, target);
    else {
      if (pl.id === node.id) return;
      const moving = findNode(st.project!, pl.id)?.node;
      const contains = (n?: Node): boolean => !!n && (n.id === target.parentId || (n.children ?? []).some(contains));
      if (contains(moving)) return;
      moveTo(pl.id, target.parentId, target.index);
    }
  };

  return (
    <div role="treeitem" aria-selected={selected} aria-expanded={hasKids ? open : undefined}>
      <div
        className={`layer${selected ? " is-selected" : multi ? " is-multi" : ""}${node.locked ? " is-locked" : ""}${dropPos ? ` drop-${dropPos}` : ""}`}
        style={{ paddingLeft: 8 + depth * 16 }}
        draggable={!isSlot && !!parentId}
        onDragStart={(e) => { e.stopPropagation(); if (isSlot) { e.preventDefault(); return; } setDrag({ kind: "move", id: node.id }); e.dataTransfer.setData("text/plain", node.id); }}
        onDragEnd={() => { setDrag(null); setDropPos(null); }}
        onDragOver={onDragOver}
        onDragLeave={() => setDropPos(null)}
        onDrop={onDrop}
        onClick={(e) => { if (e.shiftKey) toggleSelect(node.id); else { select(node.id); onPick?.(); } }}
        onDoubleClick={(e) => { e.stopPropagation(); if (!isSlot) setEditing(true); }}
        onContextMenu={(e) => { e.preventDefault(); if (!multi && !selected) select(node.id); setCtxMenu({ x: e.clientX, y: e.clientY, nodeId: node.id }); }}
      >
        <button type="button" className={`layer__twisty${open ? " is-open" : ""}`} style={{ visibility: hasKids ? "visible" : "hidden" }} onClick={(e) => { e.stopPropagation(); setOpen(!open); }} aria-label="Toggle children">
          <ChevronRight size={13} strokeWidth={2.6} />
        </button>
        <BlockIcon type={node.type} size={12} />
        {editing
          ? <input className="layer__rename" autoFocus defaultValue={nodeTitle(node)} aria-label="Layer name" onClick={(e) => e.stopPropagation()} onBlur={(e) => { rename(node.id, e.target.value === nodeTitle({ ...node, name: undefined }) ? "" : e.target.value); setEditing(false); }} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") setEditing(false); e.stopPropagation(); }} />
          : <span className={`layer__name${hidden ? " is-hidden" : ""}`} title={node.type === "html.element" || node.type === "html.svg" ? htmlLabel(node.type === "html.svg" ? "svg" : String(node.props.tag ?? "div"), node.props.attrs as Record<string, string> | undefined) : undefined}>{nodeTitle(node)}</span>}
        {node.locked && !selected && <button type="button" className="layer__flag layer__lock" aria-label="Unlock" title="Locked: click to unlock" onClick={(e) => { e.stopPropagation(); lock([node.id], false); }}><Lock size={12} strokeWidth={2.6} /></button>}
        {hidden && !selected && <EyeOff size={13} strokeWidth={2.4} className="layer__flag" aria-label={`Hidden on ${device}`} />}
        {animated && !selected && !hidden && <Sparkles size={12} strokeWidth={2.4} className="layer__flag" aria-label="Has effects" />}
        {!!node.visibleIf?.length && !selected && <GitBranch size={12} strokeWidth={2.4} className="layer__flag layer__flag--rule" aria-label="Shown by rules" />}
        {selected && isSlot && hasKids && (
          <span className="layer__actions" onClick={(e) => e.stopPropagation()}>
            <button type="button" title="Clear slot (back to the component's default)" className="danger" onClick={() => remove(node.id)}><Trash2 size={13} strokeWidth={2.4} /></button>
          </span>
        )}
        {selected && !isSlot && (
          <span className="layer__actions" onClick={(e) => e.stopPropagation()}>
            <button type="button" title="Move up" onClick={() => nudge(node.id, -1)}><ArrowUp size={13} strokeWidth={2.4} /></button>
            <button type="button" title="Move down" onClick={() => nudge(node.id, 1)}><ArrowDown size={13} strokeWidth={2.4} /></button>
            <button type="button" title={node.locked ? "Unlock" : "Lock"} onClick={() => lock([node.id], !node.locked)}>{node.locked ? <Unlock size={13} strokeWidth={2.4} /> : <Lock size={13} strokeWidth={2.4} />}</button>
            <button type="button" title="Duplicate" onClick={() => duplicate(node.id)}><Copy size={13} strokeWidth={2.4} /></button>
            <button type="button" title="Delete" className="danger" onClick={() => remove(node.id)}><Trash2 size={13} strokeWidth={2.4} /></button>
          </span>
        )}
      </div>
      {hasKids && open && node.children!.map((c, i) => <LayerRow key={c.id} node={c} depth={depth + 1} parentId={node.id} index={i} onPick={onPick} />)}
    </div>
  );
}
