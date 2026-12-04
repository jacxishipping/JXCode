import { useState } from "react";
import { FileText, House, Plus, Trash2, Database, Component as ComponentIcon, ChevronRight, Lock, SlidersHorizontal } from "lucide-react";
import { instancesOf } from "../../../../packages/core/src/index.ts";
import { Button, Group, Select, TextInput } from "../ui/kit.tsx";
import { useStudio } from "../state.ts";

export function Pages({ onPick }: { onPick?: () => void }) {
  const project = useStudio((s) => s.project)!;
  const pageId = useStudio((s) => s.pageId);
  const { setPage, newPage, deletePage, newCmsPage, editComponent, makeComponent, openPageSettings } = useStudio.getState();
  const notFound = project.site?.notFound;
  const selectedId = useStudio((s) => s.selectedId);
  const [name, setName] = useState("");
  const [cmsCol, setCmsCol] = useState("");
  const freeCollections = project.data.collections.filter((c) => !project.pages.some((p) => p.collection === c.id));
  const colPick = cmsCol && freeCollections.some((c) => c.id === cmsCol) ? cmsCol : freeCollections[0]?.id ?? "";
  const [confirm, setConfirm] = useState<string | null>(null);
  const route = "/" + name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const taken = project.pages.some((p) => p.route === route);

  return (
    <div className="pages">
      <Group title="Pages">
        {project.pages.map((p) => (
          <div key={p.id} className={`page-row${p.id === pageId ? " is-on" : ""}`} onClick={() => { setPage(p.id); onPick?.(); }} role="button" tabIndex={0}>
            <span className={`page-row__icon${p.collection ? " page-row__icon--cms" : ""}`}>{p.route === "/" ? <House size={15} strokeWidth={2.4} /> : p.collection ? <Database size={14} strokeWidth={2.4} /> : <FileText size={15} strokeWidth={2.4} />}</span>
            <span className="page-row__name">{p.name}{p.collection && <span className="cms-chip">CMS</span>}{p.access && project.auth?.enabled && <span className="page-row__lock" title={p.access.roles?.length ? `Only ${p.access.roles.join(", ")}` : "Members only"}><Lock size={11} strokeWidth={2.8} /></span>}</span>
            <span className="page-row__route">{p.id === notFound ? "404" : p.route}</span>
            <button type="button" className="page-row__gear" aria-label={`${p.name} settings`} title="SEO + page settings" onClick={(e) => { e.stopPropagation(); openPageSettings(p.id); }}><SlidersHorizontal size={13} strokeWidth={2.4} /></button>
            {p.route !== "/" && (confirm === p.id
              ? <button type="button" className="page-row__confirm" onClick={(e) => { e.stopPropagation(); deletePage(p.id); setConfirm(null); }}>Delete</button>
              : <button type="button" className="page-row__del" aria-label={`Delete ${p.name}`} onClick={(e) => { e.stopPropagation(); setConfirm(p.id); }}><Trash2 size={14} strokeWidth={2.4} /></button>)}
          </div>
        ))}
      </Group>
      <Group title="New page" footer={name.trim() ? (taken ? `${route} is already used` : `Route: ${route}`) : "Give it a name, the route is made for you."}>
        <div className="new-page">
          <TextInput ariaLabel="New page name" value={name} onChange={setName} placeholder="e.g. About us" />
          <Button kind="filled" size="md" icon={<Plus size={16} strokeWidth={2.6} />} disabled={!name.trim() || taken || route === "/"} onClick={() => { newPage(name.trim(), route); setName(""); onPick?.(); }}>Add</Button>
        </div>
      </Group>
      <Group title="Components" footer={project.components?.length ? "Tap to edit. Changes update every instance." : "Select any layer and choose Create component (right-click or Ctrl+Alt+K)."}>
        {(project.components ?? []).map((c) => (
          <div key={c.id} className={`page-row${pageId === `cmp:${c.id}` ? " is-on" : ""}`} onClick={() => { editComponent(c.id); onPick?.(); }} role="button" tabIndex={0}>
            <span className="page-row__icon page-row__icon--cmp"><ComponentIcon size={14} strokeWidth={2.4} /></span>
            <span className="page-row__name">{c.name}</span>
            <span className="page-row__route">{instancesOf(project, c.id).length}× · {c.variants.length + 1} variant{c.variants.length ? "s" : ""}</span>
            <ChevronRight size={14} strokeWidth={2.4} className="page-row__chev" />
          </div>
        ))}
        {!project.components?.length && selectedId && (
          <div className="pad"><Button kind="tinted" size="sm" wide icon={<ComponentIcon size={14} strokeWidth={2.6} />} onClick={() => makeComponent(selectedId)}>Make selection a component</Button></div>
        )}
      </Group>
      <Group title="CMS pages" footer={freeCollections.length ? "One page per item, e.g. /posts/:slug. Links inside a Collection list open the right one." : project.data.collections.length ? "Every collection already has a page." : "Add a collection in Data first."}>
        {freeCollections.length > 0 && (
          <div className="new-page new-page--cms">
            <Select ariaLabel="Collection for CMS page" value={colPick} onChange={setCmsCol} options={freeCollections.map((c) => ({ value: c.id, label: c.name }))} />
            <Button kind="filled" size="md" icon={<Plus size={16} strokeWidth={2.6} />} onClick={() => { newCmsPage(colPick); onPick?.(); }}>Add</Button>
          </div>
        )}
      </Group>
    </div>
  );
}
