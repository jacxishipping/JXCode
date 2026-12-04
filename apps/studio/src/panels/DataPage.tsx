import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowDown, ArrowUp, Braces, ChevronLeft, ChevronRight, Database, FileSpreadsheet, Hash, Image as ImageIcon, List, Plus, ToggleLeft, Trash2, Type, Variable, X, Calendar, Mail, Link2, AlignLeft, BadgeDollarSign, Inbox, Download, Paperclip,
  FileText, Images, Palette, ListChecks, Link as LinkIcon, Network, Slash, Languages } from "lucide-react";
import { fieldTypeHint, isMultilingual, rowLabel, rowStatus, rowsOf as rowsOfCol, setRowStatus, slugify, translatingTo, PUBLISH_KEY, type Field } from "../../../../packages/core/src/index.ts";
import {
  FIELD_TYPES, addCollection, addField, addRecord, addStateVar, importCsv, moveField, removeCollection, removeField, removeRecord,
  removeStateVar, renameCollection, updateField, updateRecord, updateStateVar, formNames, submissionsCsv, type Collection, type FieldType, type Project, type StateType, type StateVar, type Submission,
} from "../../../../packages/core/src/index.ts";
import { Button, Group, Modal, Row, Segmented, Select, Stepper, Switch, TextInput } from "../ui/kit.tsx";
import { saveFile } from "../export.ts";
import { useStudio } from "../state.ts";
import { Usages } from "./Usages.tsx";
import { LiveDataPanel } from "./LiveData.tsx";
import { WrenDbGroup } from "./WrenDbGroup.tsx";
import { IntegrationLogo } from "../ui/IntegrationLogo.tsx";
import { DATA_SERVICES } from "../../../../packages/core/src/index.ts";
import { VarFields, VarStart } from "./V09bData.tsx";
import { useSiteBase } from "./LogicPage.tsx";
import { apiCollections, collectionCsv, setCollectionApi } from "../../../../packages/core/src/index.ts";

const FIELD_ICON: Record<FieldType, typeof Type> = { text: Type, longText: AlignLeft, number: Hash, currency: BadgeDollarSign, boolean: ToggleLeft, image: ImageIcon, date: Calendar, email: Mail, url: Link2,
  richText: FileText, gallery: Images, file: Paperclip, color: Palette, option: ListChecks, reference: LinkIcon, multiReference: Network, slug: Slash };
const TEXTY = new Set<FieldType>(["text", "longText", "richText", "option"]);
const STATE_LABEL: Record<StateType, string> = { string: "Text", number: "Number", boolean: "Yes / No", list: "List", object: "Object" };

export function DataPage({ compact }: { compact: boolean }) {
  const project = useStudio((s) => s.project)!;
  const sel = useStudio((s) => s.dataSel);
  const { setDataSel, setWorkspace } = useStudio.getState();
  const col = sel?.kind === "collection" ? project.data.collections.find((c) => c.id === sel.id) : undefined;
  const sv = sel?.kind === "state" ? project.logic.state.find((s) => s.key === sel.id) : undefined;
  const form = sel?.kind === "form" && formNames(project).includes(sel.id) ? sel.id : undefined;
  const sources = sel?.kind === "sources";
  const showDetail = !!(col || sv || form || sources);

  const list = <DataList project={project} />;
  const detail = sources ? <LiveDataPanel project={project} /> : col ? <CollectionDetail key={col.id} project={project} col={col} /> : sv ? <StateDetail key={sv.key} project={project} sv={sv} /> : form ? <SubmissionsDetail key={form} project={project} form={form} /> : (
    <div className="wpage__empty"><Database size={34} strokeWidth={1.8} /><h3>Your app's data</h3><p>Collections hold lists of things like products, posts or team members. Variables remember things while the app runs, like a cart or a logged-in flag.</p></div>
  );

  if (compact) {
    return (
      <div className="wpage wpage--compact">
        <AnimatePresence initial={false} mode="popLayout">
          {!showDetail ? (
            <motion.div key="list" className="wpage__pane" initial={{ x: -60, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: -60, opacity: 0 }} transition={{ type: "spring", stiffness: 420, damping: 40 }}>
              <div className="wpage__nav"><button type="button" className="back" onClick={() => setWorkspace("design")}><ChevronLeft size={22} strokeWidth={2.6} /><span>Design</span></button></div>
              <h1 className="wpage__title">Data</h1>
              {list}
            </motion.div>
          ) : (
            <motion.div key="detail" className="wpage__pane" initial={{ x: 80, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: 80, opacity: 0 }} transition={{ type: "spring", stiffness: 420, damping: 40 }}>
              <div className="wpage__nav"><button type="button" className="back" onClick={() => setDataSel(null)}><ChevronLeft size={22} strokeWidth={2.6} /><span>Data</span></button></div>
              {detail}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    );
  }
  return (
    <div className="wpage">
      <aside className="wpage__list glass"><h2 className="wpage__list-title">Data</h2>{list}</aside>
      <section className="wpage__detail">{detail}</section>
    </div>
  );
}

function DataList({ project }: { project: Project }) {
  const sel = useStudio((s) => s.dataSel);
  const { commit, setDataSel } = useStudio.getState();
  const [newCol, setNewCol] = useState("");
  const [newVar, setNewVar] = useState("");
  const [varType, setVarType] = useState<StateType>("number");
  return (
    <div className="dlist">
      <Group title="Live data" footer="Sheets, Airtable, Notion, Supabase or Firestore: records load fresh when the page opens.">
        {project.logic.state.filter((s) => s.source).map((s) => {
          const info = DATA_SERVICES.find((x) => x.id === s.source!.service);
          return (
            <button key={s.key} type="button" className={`nav-row${sel?.kind === "state" && sel.id === s.key ? " is-on" : ""}`} data-live-source={s.key} onClick={() => setDataSel({ kind: "state", id: s.key })}>
              <IntegrationLogo id={info?.id ?? s.source!.service} size={28} />
              <span className="nav-row__main"><span className="nav-row__name mono">{s.key}</span><span className="nav-row__sub">{info?.name ?? s.source!.service} · {s.source!.label}</span></span>
              <ChevronRight size={16} strokeWidth={2.6} className="nav-row__chev" />
            </button>
          );
        })}
        <button type="button" className={`nav-row${sel?.kind === "sources" ? " is-on" : ""}`} onClick={() => setDataSel({ kind: "sources", id: "" })}>
          <span className="tile" style={{ background: "#0A84FF" }}><Plus size={15} strokeWidth={2.8} color="#fff" /></span>
          <span className="nav-row__main"><span className="nav-row__name">Add live data</span><span className="nav-row__sub">From a sheet, base or database</span></span>
          <ChevronRight size={16} strokeWidth={2.6} className="nav-row__chev" />
        </button>
      </Group>

      <Group title="Collections">
        {project.data.collections.map((c) => (
          <button key={c.id} type="button" className={`nav-row${sel?.kind === "collection" && sel.id === c.id ? " is-on" : ""}`} onClick={() => setDataSel({ kind: "collection", id: c.id })}>
            <span className="tile" style={{ background: "#FF9F0A" }}><FileSpreadsheet size={15} strokeWidth={2.4} color="#fff" /></span>
            <span className="nav-row__main"><span className="nav-row__name">{c.name}</span><span className="nav-row__sub">{c.storage === "wren" ? "Live in JXCode Database · " : `${c.seed?.length ?? 0} records · `}{c.fields.length} fields</span></span>
            <ChevronRight size={16} strokeWidth={2.6} className="nav-row__chev" />
          </button>
        ))}
        <div className="add-row">
          <TextInput ariaLabel="New collection name" value={newCol} onChange={setNewCol} placeholder="New collection, e.g. Blog posts" />
          <Button kind="tinted" size="sm" icon={<Plus size={14} strokeWidth={2.8} />} disabled={!newCol.trim()} onClick={() => { let id = ""; commit((p) => { const r = addCollection(p, newCol); id = r.id; return r.project; }); setDataSel({ kind: "collection", id }); setNewCol(""); }}>Add</Button>
        </div>
      </Group>
      <Group title="Form submissions" footer={formNames(project).length ? "Entries sent from Preview land here. Published apps post to each form's webhook." : "Add a Form from the library (Forms group) and its entries show up here."}>
        {formNames(project).map((f) => {
          const n = (project.data.submissions ?? []).filter((x) => x.form === f).length;
          return (
            <button key={f} type="button" className={`nav-row${sel?.kind === "form" && sel.id === f ? " is-on" : ""}`} onClick={() => setDataSel({ kind: "form", id: f })}>
              <span className="tile" style={{ background: "#FF2D55" }}><Inbox size={15} strokeWidth={2.4} color="#fff" /></span>
              <span className="nav-row__main"><span className="nav-row__name">{f}</span><span className="nav-row__sub">{n ? `${n} entr${n === 1 ? "y" : "ies"}` : "No entries yet"}</span></span>
              <ChevronRight size={16} strokeWidth={2.6} className="nav-row__chev" />
            </button>
          );
        })}
      </Group>
      <Group title="Variables" footer="Variables live while someone uses your app. Bind them to text, badges or lists, and change them with actions.">
        {project.logic.state.map((s) => (
          <button key={s.key} type="button" className={`nav-row${sel?.kind === "state" && sel.id === s.key ? " is-on" : ""}`} onClick={() => setDataSel({ kind: "state", id: s.key })}>
            <span className="tile" style={{ background: "#AF52DE" }}>{s.type === "list" ? <List size={15} strokeWidth={2.4} color="#fff" /> : s.type === "object" ? <Braces size={15} strokeWidth={2.4} color="#fff" /> : <Variable size={15} strokeWidth={2.4} color="#fff" />}</span>
            <span className="nav-row__main"><span className="nav-row__name mono">{s.key}</span><span className="nav-row__sub">{STATE_LABEL[s.type]} · starts {fmtInitial(s)}</span></span>
            <ChevronRight size={16} strokeWidth={2.6} className="nav-row__chev" />
          </button>
        ))}
        <div className="add-row add-row--wrap">
          <TextInput ariaLabel="New variable name" value={newVar} onChange={setNewVar} placeholder="New variable, e.g. Favourites" />
          <Select ariaLabel="Variable type" value={varType} onChange={(v) => setVarType(v as StateType)} options={(Object.keys(STATE_LABEL) as StateType[]).map((t) => ({ value: t, label: STATE_LABEL[t] }))} />
          <Button kind="tinted" size="sm" icon={<Plus size={14} strokeWidth={2.8} />} disabled={!newVar.trim()} onClick={() => { let key = ""; commit((p) => { const r = addStateVar(p, newVar, varType); key = r.key; return r.project; }); setDataSel({ kind: "state", id: key }); setNewVar(""); }}>Add</Button>
        </div>
      </Group>
    </div>
  );
}

const fmtInitial = (s: StateVar) => s.type === "list" ? (Array.isArray(s.initial) && s.initial.length ? `${s.initial.length} item${s.initial.length === 1 ? "" : "s"}` : "empty") : s.type === "object" ? `${(s.fields ?? []).length} field${(s.fields ?? []).length === 1 ? "" : "s"}` : s.type === "boolean" ? (s.initial ? "yes" : "no") : s.type === "string" ? (s.initial ? `"${String(s.initial).slice(0, 12)}"` : "blank") : String(s.initial);

function CollectionDetail({ project, col }: { project: Project; col: Collection }) {
  const { commit, setDataSel, flash } = useStudio.getState();
  const [fieldName, setFieldName] = useState("");
  const [fieldType, setFieldType] = useState<FieldType>("text");
  const [csvOpen, setCsvOpen] = useState(false);
  const [csv, setCsv] = useState("");
  const [confirmDel, setConfirmDel] = useState(false);
  const rows = col.seed ?? [];
  const c = (fn: (p: Project) => Project, coalesce?: string) => commit(fn, coalesce ? { coalesce } : undefined);
  // Editing another language: translatable fields edit that language's value.
  const loc = translatingTo(project, useStudio((s) => s.editLocale));

  return (
    <div className="detail">
      <header className="detail__head">
        <span className="tile tile--lg" style={{ background: "#FF9F0A" }}><FileSpreadsheet size={22} strokeWidth={2.2} color="#fff" /></span>
        <div className="detail__titles">
          <input className="title-input" aria-label="Collection name" value={col.name} onChange={(e) => c((p) => renameCollection(p, col.id, e.target.value), `colname:${col.id}`)} />
          <span className="detail__sub mono">data.{col.id} · {col.storage === "wren" ? `live · ${rows.length} starting record${rows.length === 1 ? "" : "s"}` : `${rows.length} record${rows.length === 1 ? "" : "s"}`}</span>
        </div>
        <div className="detail__actions">
          <Button kind="gray" size="sm" icon={<FileSpreadsheet size={14} strokeWidth={2.4} />} onClick={() => setCsvOpen(true)}>Import CSV</Button>
          <Button kind="gray" size="sm" icon={<ArrowDown size={14} strokeWidth={2.4} />} onClick={() => { void saveFile(`${slugify(col.name) || "collection"}.csv`, new Blob([collectionCsv(project, col.id)], { type: "text/csv;charset=utf-8" })); flash(`Exported ${rows.length} record${rows.length === 1 ? "" : "s"}`); }}>Export CSV</Button>
          {confirmDel
            ? <Button kind="danger" size="sm" onClick={() => { c((p) => removeCollection(p, col.id)); setDataSel(null); flash(`Deleted ${col.name}`); }}>Delete for real</Button>
            : <Button kind="gray" size="sm" icon={<Trash2 size={14} strokeWidth={2.4} />} onClick={() => setConfirmDel(true)} title="Delete collection" />}
        </div>
      </header>

      <Group title="Used by"><div className="pad"><Usages project={project} refId={col.id} kind="collection" /></div></Group>
      <WrenDbGroup project={project} col={col} />
      <CmsApiGroup project={project} col={col} />

      <Group title={`Fields (${col.fields.length})`}>
        {col.fields.map((f, i) => {
          const I = FIELD_ICON[f.type];
          return (
            <div key={f.key} className="field-row">
              <span className="field-row__icon"><I size={15} strokeWidth={2.4} /></span>
              <input className="field-row__label" aria-label="Field label" value={f.label} onChange={(e) => c((p) => updateField(p, col.id, f.key, { label: e.target.value }), `fl:${col.id}:${f.key}`)} />
              <span className="field-row__key mono">{f.key}</span>
              <Select ariaLabel="Field type" value={f.type} onChange={(v) => c((p) => updateField(p, col.id, f.key, { type: v as FieldType }))} options={FIELD_TYPES.map((t) => ({ value: t.type, label: t.label }))} />
              <span className="field-row__req" title="Required"><span>Req.</span><Switch label="Required" checked={!!f.required} onChange={(v) => c((p) => updateField(p, col.id, f.key, { required: v }))} /></span>
              <span className="field-row__btns">
                <button type="button" disabled={i === 0} aria-label="Move up" onClick={() => c((p) => moveField(p, col.id, f.key, -1))}><ArrowUp size={14} strokeWidth={2.4} /></button>
                <button type="button" disabled={i === col.fields.length - 1} aria-label="Move down" onClick={() => c((p) => moveField(p, col.id, f.key, 1))}><ArrowDown size={14} strokeWidth={2.4} /></button>
                <button type="button" className="danger" aria-label={`Remove ${f.label}`} disabled={col.fields.length === 1} onClick={() => c((p) => removeField(p, col.id, f.key))}><X size={14} strokeWidth={2.6} /></button>
              </span>
              <FieldConfig field={f} col={col} project={project} />
            </div>
          );
        })}
        <div className="add-row add-row--wrap">
          <TextInput ariaLabel="New field name" value={fieldName} onChange={setFieldName} placeholder="New field, e.g. Price" />
          <Select ariaLabel="New field type" value={fieldType} onChange={(v) => setFieldType(v as FieldType)} options={FIELD_TYPES.map((t) => ({ value: t.type, label: t.label }))} />
          <Button kind="tinted" size="sm" icon={<Plus size={14} strokeWidth={2.8} />} disabled={!fieldName.trim()} onClick={() => { c((p) => addField(p, col.id, fieldName, fieldType).project); setFieldName(""); }}>Add field</Button>
        </div>
      </Group>

      <div className="records-head">
        <h3>Records <span className="count">{rows.length}</span></h3>
        <Button kind="filled" size="sm" icon={<Plus size={14} strokeWidth={2.8} />} onClick={() => c((p) => addRecord(p, col.id))}>Add record</Button>
      </div>
      <div className="sheet-table" role="table" aria-label={`${col.name} records`}>
        <div className="sheet-table__scroll">
          <table>
            <thead><tr><th className="n">#</th><th className="status">Status</th>{col.fields.map((f) => <th key={f.key}>{f.label}{f.required && <em>*</em>}{f.localized && loc && <span className="th-loc">{loc.toUpperCase()}</span>}</th>)}<th className="x" /></tr></thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={String(r.id ?? i)}>
                  <td className="n">{i + 1}</td>
                  <td className="status"><RowStatusCell row={r} onChange={(status, at) => c((p) => setRowStatus(p, col.id, String(r.id), status, at))} label={`Status row ${i + 1}`} /></td>
                  {col.fields.map((f) => {
                    const key = f.localized && loc ? `${f.key}@${loc}` : f.key;
                    return (
                      <td key={f.key} className={`t-${f.type}`}>
                        <FieldCell field={f} col={col} row={r} project={project} value={r[key]} placeholder={key !== f.key ? String(r[f.key] ?? "") : undefined} onChange={(v) => c((p) => updateRecord(p, col.id, i, { [key]: v }), `cell:${col.id}:${i}:${key}`)} label={`${f.label} row ${i + 1}`} />
                      </td>
                    );
                  })}
                  <td className="x"><button type="button" aria-label={`Delete row ${i + 1}`} onClick={() => c((p) => removeRecord(p, col.id, i))}><Trash2 size={14} strokeWidth={2.4} /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length === 0 && <p className="empty-note">No records yet. Add one, or import a CSV.</p>}
        </div>
      </div>

      <Modal open={csvOpen} onClose={() => setCsvOpen(false)} title={`Import into ${col.name}`}>
        <p className="note">Paste CSV or copy cells straight from Excel / Google Sheets. The first row is the header; new columns become new fields.</p>
        <TextInput ariaLabel="CSV data" value={csv} onChange={setCsv} multiline rows={8} mono placeholder={"name,price,image\nCroissant,4.25,https://..."} />
        <div style={{ height: 12 }} />
        <Button kind="filled" wide disabled={!csv.trim()} onClick={() => { let added = 0; commit((p) => { const r = importCsv(p, col.id, csv); added = r.added; return r.project; }); flash(`Imported ${added} record${added === 1 ? "" : "s"}`); setCsv(""); setCsvOpen(false); }}>Import</Button>
      </Modal>
    </div>
  );
}

/** Per-type settings under a field: choices, what it references, what the slug is made from, translatable. */
function FieldConfig({ field: f, col, project }: { field: Field; col: Collection; project: Project }) {
  const { commit } = useStudio.getState();
  const set = (patch: Partial<Field>, coalesce?: string) => commit((p) => updateField(p, col.id, f.key, patch), coalesce ? { coalesce } : undefined);
  const others = project.data.collections.filter((x) => x.id !== col.id);
  const parts: JSX.Element[] = [];
  if (f.type === "option") parts.push(<label key="o" className="field-cfg__item field-cfg__item--wide"><span>Choices</span><input aria-label={`${f.label} choices`} value={(f.options ?? []).join(", ")} placeholder="News, Story, Guide" onChange={(e) => set({ options: e.target.value.split(",").map((x) => x.trim()).filter(Boolean) }, `fo:${col.id}:${f.key}`)} /></label>);
  if (f.type === "reference" || f.type === "multiReference") parts.push(<label key="r" className="field-cfg__item"><span>Points to</span><select aria-label={`${f.label} collection`} value={f.collection ?? ""} onChange={(e) => set({ collection: e.target.value || undefined })}><option value="">Pick a collection…</option>{others.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>);
  if (f.type === "slug") parts.push(<label key="s" className="field-cfg__item"><span>Made from</span><select aria-label={`${f.label} source`} value={f.from ?? ""} onChange={(e) => set({ from: e.target.value || undefined })}><option value="">Record id</option>{col.fields.filter((x) => x.type === "text").map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}</select></label>);
  if (isMultilingual(project) && TEXTY.has(f.type)) parts.push(<label key="l" className="field-cfg__item field-cfg__toggle"><Languages size={13} strokeWidth={2.4} /><span>Translate</span><Switch label={`Translate ${f.label}`} checked={!!f.localized} onChange={(v) => set({ localized: v || undefined })} /></label>);
  const hint = fieldTypeHint(f.type);
  if (!parts.length && !["richText", "gallery", "file", "color"].includes(f.type)) return null;
  return <div className="field-cfg">{parts}{hint && <span className="field-cfg__hint">{hint}</span>}</div>;
}

/** Draft / published / scheduled for one record. */
function RowStatusCell({ row, onChange, label }: { row: Record<string, unknown>; onChange: (status: "draft" | "published", at?: string) => void; label: string }) {
  const st = rowStatus(row);
  const at = typeof row[PUBLISH_KEY] === "string" ? String(row[PUBLISH_KEY]) : "";
  const local = at ? new Date(at).toISOString().slice(0, 16) : "";
  return (
    <span className={`rstatus rstatus--${st}`}>
      <select aria-label={label} value={st} onChange={(e) => {
        const v = e.target.value;
        if (v === "draft") onChange("draft");
        else if (v === "published") onChange("published");
        else onChange("published", new Date(Date.now() + 86400000).toISOString().slice(0, 16) + ":00Z");
      }}>
        <option value="published">● Live</option>
        <option value="draft">○ Draft</option>
        <option value="scheduled">◷ Scheduled</option>
      </select>
      {st === "scheduled" && <input type="datetime-local" aria-label={`${label} publish time`} value={local} onChange={(e) => onChange("published", e.target.value ? `${e.target.value}:00Z` : undefined)} />}
    </span>
  );
}

/** A cell editor for every field type (new CMS types here, the classic ones in Cell). */
function FieldCell({ field: f, project, value, onChange, label, placeholder }: { field: Field; col: Collection; row: Record<string, unknown>; project: Project; value: unknown; onChange: (v: unknown) => void; label: string; placeholder?: string }) {
  switch (f.type) {
    case "richText":
      return <textarea className="cell cell--area" aria-label={label} rows={1} value={String(value ?? "")} placeholder={placeholder ?? "Markdown: **bold**, ## heading, - list"} onChange={(e) => onChange(e.target.value)} />;
    case "gallery": {
      const list = Array.isArray(value) ? value.map(String) : typeof value === "string" && value ? value.split(/\n|,\s*/) : [];
      return (
        <span className="cell-gal">
          <span className="cell-gal__thumbs">{list.slice(0, 4).map((u, i) => <img key={i} src={u} alt="" />)}{list.length > 4 && <em>+{list.length - 4}</em>}</span>
          <textarea className="cell cell--area" aria-label={label} rows={1} value={list.join("\n")} placeholder="One image link per line" onChange={(e) => onChange(e.target.value.split("\n").map((x) => x.trim()).filter(Boolean))} />
        </span>
      );
    }
    case "file":
      return <span className="cell-file"><Paperclip size={13} strokeWidth={2.4} /><input className="cell" aria-label={label} value={String(value ?? "")} placeholder="https://…/file.pdf" onChange={(e) => onChange(e.target.value)} /></span>;
    case "color": {
      const v = String(value ?? "");
      return <span className="cell-color"><input type="color" aria-label={`${label} picker`} value={/^#[0-9a-f]{6}$/i.test(v) ? v : "#000000"} onChange={(e) => onChange(e.target.value.toUpperCase())} /><input className="cell mono-num" aria-label={label} value={v} placeholder="#FF9500" onChange={(e) => onChange(e.target.value)} /></span>;
    }
    case "option":
      return <select className="cell" aria-label={label} value={String(value ?? "")} onChange={(e) => onChange(e.target.value)}><option value="">{placeholder || "—"}</option>{(f.options ?? []).map((o) => <option key={o} value={o}>{o}</option>)}</select>;
    case "reference": {
      const target = project.data.collections.find((x) => x.id === f.collection);
      if (!target) return <span className="cell-note">Pick what it points to (Fields)</span>;
      return <select className="cell" aria-label={label} value={String(value ?? "")} onChange={(e) => onChange(e.target.value || null)}><option value="">—</option>{rowsOfCol(target).map((r) => <option key={String(r.id)} value={String(r.id)}>{rowLabel(target, r)}</option>)}</select>;
    }
    case "multiReference": {
      const target = project.data.collections.find((x) => x.id === f.collection);
      if (!target) return <span className="cell-note">Pick what it points to (Fields)</span>;
      const ids = Array.isArray(value) ? value.map(String) : [];
      const rows = rowsOfCol(target);
      return (
        <span className="cell-refs">
          {ids.map((id) => <span key={id} className="ref-chip">{rowLabel(target, rows.find((r) => String(r.id) === id)) || id}<button type="button" aria-label={`Remove ${id}`} onClick={() => onChange(ids.filter((x) => x !== id))}>×</button></span>)}
          <select aria-label={`${label} add`} value="" onChange={(e) => { if (e.target.value) onChange([...ids, e.target.value]); }}><option value="">+</option>{rows.filter((r) => !ids.includes(String(r.id))).map((r) => <option key={String(r.id)} value={String(r.id)}>{rowLabel(target, r)}</option>)}</select>
        </span>
      );
    }
    case "slug":
      return <input className="cell mono-num" aria-label={label} value={String(value ?? "")} placeholder="auto" onChange={(e) => onChange(e.target.value.toLowerCase().replace(/[^a-z0-9-]+/g, "-"))} onBlur={(e) => onChange(slugify(e.target.value))} />;
    default:
      return <Cell type={f.type} value={value} onChange={onChange} label={label} placeholder={placeholder} />;
  }
}

function Cell({ type, value, onChange, label, placeholder }: { type: FieldType; value: unknown; onChange: (v: unknown) => void; label: string; placeholder?: string }) {
  if (type === "boolean") return <Switch label={label} checked={!!value} onChange={onChange} />;
  if (type === "number" || type === "currency") return <input className="cell mono-num" aria-label={label} inputMode="decimal" value={String(value ?? "")} onChange={(e) => onChange(e.target.value === "" ? 0 : Number(e.target.value))} />;
  if (type === "image") return (
    <span className="cell-img">
      {value ? <img src={String(value)} alt="" /> : <span className="cell-img__ph"><ImageIcon size={14} /></span>}
      <input className="cell" aria-label={label} value={String(value ?? "")} placeholder="https://" onChange={(e) => onChange(e.target.value)} />
    </span>
  );
  if (type === "date") return <input className="cell" type="date" aria-label={label} value={String(value ?? "")} onChange={(e) => onChange(e.target.value)} />;
  if (type === "longText") return <textarea className="cell cell--area" aria-label={label} rows={1} value={String(value ?? "")} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />;
  return <input className="cell" aria-label={label} type={type === "email" ? "email" : "text"} value={String(value ?? "")} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />;
}

function StateDetail({ project, sv }: { project: Project; sv: StateVar }) {
  const { commit, setDataSel, flash } = useStudio.getState();
  const [confirmDel, setConfirmDel] = useState(false);
  const set = (patch: Partial<StateVar>, coalesce?: string) => commit((p) => updateStateVar(p, sv.key, patch), coalesce ? { coalesce } : undefined);
  return (
    <div className="detail">
      <header className="detail__head">
        <span className="tile tile--lg" style={{ background: "#AF52DE" }}>{sv.type === "list" ? <List size={22} strokeWidth={2.2} color="#fff" /> : sv.type === "object" ? <Braces size={22} strokeWidth={2.2} color="#fff" /> : <Variable size={22} strokeWidth={2.2} color="#fff" />}</span>
        <div className="detail__titles"><h2 className="detail__title mono">{sv.key}</h2><span className="detail__sub mono">state.{sv.key}</span></div>
        <div className="detail__actions">
          {confirmDel
            ? <Button kind="danger" size="sm" onClick={() => { commit((p) => removeStateVar(p, sv.key)); setDataSel(null); flash(`Deleted ${sv.key}`); }}>Delete for real</Button>
            : <Button kind="gray" size="sm" icon={<Trash2 size={14} strokeWidth={2.4} />} onClick={() => setConfirmDel(true)} title="Delete variable" />}
        </div>
      </header>
      {sv.source && (() => {
        const info = DATA_SERVICES.find((x) => x.id === sv.source!.service);
        const load = project.logic.actions.find((a) => JSON.stringify(a.steps).includes(`"endpoint":"${sv.source!.endpoint}"`));
        return (
          <Group title="Live data" footer="Records load fresh when the page opens. Bind this list to a repeater to show them.">
            <div className="pad live-source" data-source-note={sv.key}>
              <IntegrationLogo id={info?.id ?? sv.source.service} size={28} />
              <span><strong>{info?.name ?? sv.source.service}</strong> · {sv.source.label}</span>
              {load && <Button kind="tinted" size="sm" onClick={() => { useStudio.getState().setWorkspace("logic"); }}>{`Open “${load.name}”`}</Button>}
            </div>
          </Group>
        );
      })()}
      <Group title="Type" footer={confirmDel ? "Deleting also removes it from bindings and action steps." : "Changing the type resets its starting value."}>
        <div className="pad"><Segmented<StateType> id={`sv-${sv.key}`} value={sv.type} onChange={(t) => set({ type: t })} options={(Object.keys(STATE_LABEL) as StateType[]).map((t) => ({ value: t, label: STATE_LABEL[t] }))} /></div>
      </Group>
      {sv.type !== "list" && sv.type !== "object" && <Group title="Starts as">
        {sv.type === "number" && <Row label="Value"><Stepper value={Number(sv.initial ?? 0)} onChange={(v) => set({ initial: v }, `sv:${sv.key}`)} min={-99999} max={99999} /></Row>}
        {sv.type === "boolean" && <Row label={sv.initial ? "Yes" : "No"}><Switch label="Starting value" checked={!!sv.initial} onChange={(v) => set({ initial: v })} /></Row>}
        {sv.type === "string" && <Row label="Text" stack><TextInput ariaLabel="Starting text" value={String(sv.initial ?? "")} onChange={(v) => set({ initial: v }, `sv:${sv.key}`)} placeholder="Blank" /></Row>}
      </Group>}
      {(sv.type === "list" || sv.type === "object") && <>{sv.type === "object" && <VarFields sv={sv} />}<VarStart sv={sv} /></>}
      <Group title="Between visits" footer={sv.persist ? "Kept in the browser (Preview keeps it too: switch to Edit and back to see)." : "Starts fresh every time the app opens."}>
        <Row label="Remember"><Select ariaLabel="Remember value" value={sv.persist ?? ""} onChange={(v) => set({ persist: (v || undefined) as StateVar["persist"] })} options={[{ value: "", label: "No" }, { value: "local", label: "On this device" }, { value: "session", label: "For this tab" }]} /></Row>
      </Group>
      <Group title="Used by"><div className="pad"><Usages project={project} refId={sv.key} kind="state" /></div></Group>
    </div>
  );
}

const fmtWhen = (iso: string) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? iso : d.toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }); };

function SubmissionValue({ v }: { v: unknown }) {
  if (v == null || v === "") return <span className="sub-empty">·</span>;
  if (typeof v === "boolean") return <span className={`sub-bool${v ? " is-on" : ""}`}>{v ? "Yes" : "No"}</span>;
  if (typeof v === "string" && v.startsWith("data:image/")) return <img className="sub-sign" src={v} alt="Signature" />;
  if (Array.isArray(v)) {
    if (v.length && typeof v[0] === "object") return <span className="sub-files"><Paperclip size={12} strokeWidth={2.4} />{v.map((f) => String((f as { name?: unknown }).name ?? "file")).join(", ")}</span>;
    return <>{v.map(String).join(", ")}</>;
  }
  if (typeof v === "object") return <span className="mono">{JSON.stringify(v)}</span>;
  return <>{String(v)}</>;
}

function SubmissionsDetail({ project, form }: { project: Project; form: string }) {
  const { deleteSubmissions, flash, setDataSel } = useStudio.getState();
  const [confirmClear, setConfirmClear] = useState(false);
  const rows: Submission[] = (project.data.submissions ?? []).filter((x) => x.form === form);
  const cols: string[] = [];
  for (const r of rows.slice().reverse()) for (const k of Object.keys(r.values)) if (!cols.includes(k)) cols.push(k);
  const live = formNames(project).includes(form) && rows.length >= 0;
  const download = () => {
    const name = `${form.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "form"}-submissions.csv`;
    saveFile(name, new Blob([submissionsCsv(project, form)], { type: "text/csv;charset=utf-8" }))
      .then(() => flash(`Exported ${rows.length} entr${rows.length === 1 ? "y" : "ies"}`))
      .catch((e: Error) => flash(`Couldn't save: ${e.message}`));
  };

  return (
    <div className="detail">
      <header className="detail__head">
        <span className="tile tile--lg" style={{ background: "#FF2D55" }}><Inbox size={22} strokeWidth={2.2} color="#fff" /></span>
        <div className="detail__titles"><h2 className="detail__title">{form}</h2><span className="detail__sub">{rows.length} entr{rows.length === 1 ? "y" : "ies"} · newest first</span></div>
        <div className="detail__actions">
          <Button kind="gray" size="sm" icon={<Download size={14} strokeWidth={2.4} />} disabled={!rows.length} onClick={download}>Export CSV</Button>
          {confirmClear
            ? <Button kind="danger" size="sm" onClick={() => { deleteSubmissions("all", form); setConfirmClear(false); flash("Cleared"); if (!live) setDataSel(null); }}>Clear all for real</Button>
            : <Button kind="gray" size="sm" icon={<Trash2 size={14} strokeWidth={2.4} />} disabled={!rows.length} onClick={() => setConfirmClear(true)} title="Clear all entries" />}
        </div>
      </header>
      <Outbox project={project} form={form} />
      {rows.length === 0 ? (
        <div className="wpage__empty wpage__empty--inline"><Inbox size={30} strokeWidth={1.8} /><h3>No entries yet</h3><p>Open Preview, fill in the {form} form and send it. Entries show up here, ready to export as CSV.</p></div>
      ) : (
        <div className="sheet-table" role="table" aria-label={`${form} submissions`}>
          <div className="sheet-table__scroll">
            <table>
              <thead><tr><th className="n">#</th><th>Sent</th>{cols.map((c) => <th key={c}>{c}</th>)}<th className="x" /></tr></thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={r.id}>
                    <td className="n">{rows.length - i}</td>
                    <td className="sub-when">{fmtWhen(r.at)}{r.page ? <em>{r.page}</em> : null}</td>
                    {cols.map((c) => <td key={c} className="sub-cell"><SubmissionValue v={r.values[c]} /></td>)}
                    <td className="x"><button type="button" aria-label={`Delete entry ${rows.length - i}`} onClick={() => deleteSubmissions([r.id])}><Trash2 size={14} strokeWidth={2.4} /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

/** Emails a form "sent" from Preview (published apps send them from api/form-email). */
function Outbox({ project, form }: { project: Project; form: string }) {
  const mails = (project.data.outbox ?? []).filter((m) => m.form === form);
  const [open, setOpen] = useState<string | null>(null);
  if (!mails.length) return null;
  return (
    <Group title={`Emails from Preview (${mails.length})`} footer={<span>Published apps send these for real with your Email settings. <button type="button" className="link-btn" onClick={() => useStudio.getState().clearOutbox(form)}>Clear</button></span>}>
      {mails.slice(0, 40).map((m) => (
        <button key={m.id} type="button" className={`mail-row${open === m.id ? " is-open" : ""}`} onClick={() => setOpen(open === m.id ? null : m.id)}>
          <span className={`mail-row__kind mail-row__kind--${m.kind}`}>{m.kind === "notify" ? "To you" : "Auto-reply"}</span>
          <span className="mail-row__main">
            <strong>{m.subject}</strong>
            <span>to {m.to} · {fmtWhen(m.at)}</span>
            {open === m.id && <pre className="mail-row__body">{m.body}</pre>}
          </span>
        </button>
      ))}
    </Group>
  );
}

/** v2.3a: a collection as read-only JSON on the published site (/api/cms/<slug>). */
function CmsApiGroup({ project, col }: { project: Project; col: Collection }) {
  const { commit, flash } = useStudio.getState();
  const base = useSiteBase(project);
  const slug = apiCollections(project).find((x) => x.collection.id === col.id)?.slug;
  const url = slug ? `${base}/api/cms/${slug}` : "";
  return (
    <Group title="CMS API" footer={col.api ? "Published records only (drafts + scheduled ones appear when their time comes). Any site or app can read it. Try ?q=word, ?field=value, ?sort=-field, ?limit=10. Publish again after edits." : "Let other sites + apps read this collection as JSON from your published site. Read only."}>
      <Row label="Public API"><Switch label="Public API" checked={!!col.api} onChange={(v) => { commit((p) => setCollectionApi(p, col.id, v)); flash(v ? `${col.name} is readable at /api/cms/${cmsSlugOf(col)}` : "CMS API off"); }} /></Row>
      {col.api && slug && <div className="pad cms-api">
        <span className="mono cms-api__url" data-cms-url>{url}</span>
        <Button kind="plain" size="sm" onClick={() => { void navigator.clipboard?.writeText(url).then(() => flash("Address copied")); }}>Copy</Button>
      </div>}
    </Group>
  );
}
const cmsSlugOf = (c: Collection) => c.name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || c.id;
