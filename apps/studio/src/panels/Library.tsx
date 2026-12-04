import { useMemo, useState } from "react";
import { Search, CodeXml, Component as ComponentIcon } from "lucide-react";
import { SECTIONS, SECTION_CATEGORIES, coreRegistry } from "../../../../packages/core/src/index.ts";
import { SectionThumb } from "./SectionThumb.tsx";
import { BlockIcon } from "../ui/icons.tsx";
import { Segmented } from "../ui/kit.tsx";
import { useStudio } from "../state.ts";
import { setDrag } from "../canvas/dnd.ts";
import { LibraryShelf } from "./V08bComponents.tsx";
import { CodeShelf } from "./V09bCode.tsx";
import { PluginShelf } from "./PluginsPage.tsx";

type Filter = "all" | "block" | "layout" | "element";
const NO_COMPONENTS: never[] = [];

type Mode = "sections" | "elements";
let lastMode: Mode = "elements";

export function Library({ onAdded }: { onAdded?: () => void }) {
  const [mode, setModeState] = useState<Mode>(lastMode);
  const setMode = (m: Mode) => { lastMode = m; setModeState(m); };
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const addBlock = useStudio((s) => s.addBlock);
  const components = useStudio((s) => s.project?.components) ?? NO_COMPONENTS;
  const pageId = useStudio((s) => s.pageId);
  const comps = components.filter((c) => `cmp:${c.id}` !== pageId && c.name.toLowerCase().includes(q.toLowerCase()));
  const groups = useMemo(() => {
    const defs = coreRegistry.all().filter((d) => !d.hidden && (filter === "all" || d.category === filter) && (`${d.label} ${d.group} ${d.description}`.toLowerCase().includes(q.toLowerCase())));
    const order = ["block", "layout", "element"];
    const map = new Map<string, typeof defs>();
    for (const d of defs.sort((a, b) => order.indexOf(a.category) - order.indexOf(b.category))) {
      const key = d.category === "block" ? d.group : d.category === "layout" ? "Layout" : d.group === "Basic" ? "Basics" : d.group;
      map.set(key, [...(map.get(key) ?? []), d]);
    }
    return [...map.entries()];
  }, [q, filter]);

  return (
    <div className="library">
      <Segmented<Mode> id="libmode" value={mode} onChange={setMode} options={[{ value: "sections", label: `Sections · ${SECTIONS.length}` }, { value: "elements", label: `Elements · ${coreRegistry.all().filter((d) => !d.hidden).length}` }]} />
      <label className="search">
        <Search size={15} strokeWidth={2.4} />
        <input placeholder={mode === "sections" ? "Search sections" : "Search blocks"} value={q} onChange={(e) => setQ(e.target.value)} aria-label={mode === "sections" ? "Search sections" : "Search blocks"} />
      </label>
      <button type="button" className="lib-ai" data-ai-open-top onClick={() => useStudio.getState().setSheet("aipaste")}><CodeXml size={16} /><span><b>React to layers</b><small>Convert code to editable sections with JXCode AI</small></span></button>
      {mode === "sections" ? <Sections q={q} onAdded={onAdded} /> : <>
      <Segmented<Filter> id="lib" size="sm" value={filter} onChange={setFilter} options={[
        { value: "all", label: "All" }, { value: "block", label: "Blocks" }, { value: "layout", label: "Layouts" }, { value: "element", label: "Elements" },
      ]} />
      <p className="hint">Tap to add, or drag onto the canvas.</p>
      {(filter === "all" || filter === "block") && comps.length > 0 && (
        <section className="lib-group">
          <h3 className="lib-group__title">Your components</h3>
          <div className="lib-grid">
            {comps.map((c) => (
              <button
                key={c.id} type="button" className="lib-tile lib-tile--cmp" title={`Insert ${c.name}`} data-type={`component.instance:${c.id}`}
                draggable
                onDragStart={(e) => { setDrag({ kind: "new", type: `component.instance:${c.id}` }); (e as unknown as DragEvent).dataTransfer?.setData("text/plain", c.id); }}
                onDragEnd={() => setDrag(null)}
                onClick={() => { addBlock(`component.instance:${c.id}`); onAdded?.(); }}
              >
                <span className="block-icon" style={{ background: "#5E5CE6", width: 30, height: 30, borderRadius: 8.4 }}><ComponentIcon size={18} strokeWidth={2.2} color="#fff" /></span>
                <span className="lib-tile__label">{c.name}</span>
              </button>
            ))}
          </div>
        </section>
      )}
      {(filter === "all" || filter === "block") && <LibraryShelf q={q} onAdded={onAdded} />}
      {(filter === "all" || filter === "element") && <CodeShelf q={q} onAdded={onAdded} />}
      {(filter === "all" || filter === "block") && <PluginShelf q={q} onAdded={onAdded} />}
      {groups.map(([group, defs]) => (
        <section key={group} className="lib-group">
          <h3 className="lib-group__title">{group}{group === "HTML + SVG" && <><button type="button" className="lib-group__act" onClick={() => useStudio.getState().setSheet("html")}>Paste HTML or SVG…</button><button type="button" className="lib-group__act" data-ai-open onClick={() => useStudio.getState().setSheet("aipaste")}>React → layers (AI)…</button></>}</h3>
          <div className="lib-grid">
            {defs.map((d) => (
              <button
                key={d.type} type="button" className="lib-tile" title={d.description} data-type={d.type}
                draggable
                onDragStart={(e) => { setDrag({ kind: "new", type: d.type }); (e as unknown as DragEvent).dataTransfer?.setData("text/plain", d.type); }}
                onDragEnd={() => setDrag(null)}
                onClick={() => { addBlock(d.type); onAdded?.(); }}
              >
                <BlockIcon type={d.type} size={18} />
                <span className="lib-tile__label">{d.label}</span>
              </button>
            ))}
          </div>
        </section>
      ))}
      {!groups.length && <p className="empty-note">Nothing matches "{q}".</p>}
      </>}
    </div>
  );
}

function Sections({ q, onAdded }: { q: string; onAdded?: () => void }) {
  const [cat, setCat] = useState("All");
  const project = useStudio((s) => s.project)!;
  const addBlock = useStudio((s) => s.addBlock);
  const query = q.trim().toLowerCase();
  const previews = useMemo(() => new Map(SECTIONS.map((s) => [s.id, s.build({ brand: project.name, routes: project.pages.filter((p) => !p.collection).map((p) => ({ label: p.name, to: p.route })) })])), [project.name]); // eslint-disable-line
  const list = SECTIONS.filter((s) => (cat === "All" || s.category === cat) && (!query || `${s.name} ${s.category} ${s.description}`.toLowerCase().includes(query)));
  return (
    <>
      <div className="cat-chips" role="tablist" aria-label="Section categories">
        {["All", ...SECTION_CATEGORIES].map((c) => <button key={c} type="button" role="tab" aria-selected={cat === c} className={`cat-chip${cat === c ? " is-on" : ""}`} onClick={() => setCat(c)}>{c}</button>)}
      </div>
      <p className="hint">Tap to add after the selected section, or drag it onto the page. Everything inside stays editable.</p>
      <div className="sec-list">
        {list.map((s) => (
          <button
            key={s.id} type="button" className="sec-card" data-preset={s.id} title={s.description}
            draggable
            onDragStart={(e) => { setDrag({ kind: "new", type: `preset:${s.id}` }); (e as unknown as DragEvent).dataTransfer?.setData("text/plain", s.id); }}
            onDragEnd={() => setDrag(null)}
            onClick={() => { addBlock(`preset:${s.id}`); onAdded?.(); }}
          >
            <SectionThumb id={s.id} node={previews.get(s.id)!} project={project} width={236} />
            <span className="sec-card__meta"><strong>{s.name}</strong><span>{s.description}</span></span>
          </button>
        ))}
        {!list.length && <p className="empty-note">No sections match "{q}".</p>}
      </div>
    </>
  );
}
