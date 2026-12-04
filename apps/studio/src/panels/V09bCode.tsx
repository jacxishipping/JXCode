import { Component, createElement, useMemo, useState, type ReactNode } from "react";
import { TurnIntoLayers } from "./AiPaste.tsx";
import * as ReactNS from "react";
import { Braces, Plus, Trash2, Wand2, X, Check, TriangleAlert } from "lucide-react";
import { addCodeComponent, codeComponentById, codeComponentsOf, codePropValue, removeCodeComponent, setBinding, updateCodeComponent, updateProps, type CodeComponent, type CodeProp, type Node } from "../../../../packages/core/src/index.ts";
import { compileJsx, loadCodeComponent } from "../code/jsx.ts";
import { Button, Group, Row, Select, Stepper, Switch, TextInput } from "../ui/kit.tsx";
import { useStudio } from "../state.ts";
import { FormulaBinding, formulaSeed } from "./V09bLogic.tsx";

/** v0.9b-5: code components. Write React (JSX), give it props, place it like any layer, export it as is. */

const PROP_TYPES: { value: CodeProp["type"]; label: string }[] = [
  { value: "string", label: "Text" }, { value: "number", label: "Number" }, { value: "boolean", label: "Yes / No" }, { value: "color", label: "Color" }, { value: "enum", label: "Options" },
];
const commit = (fn: Parameters<ReturnType<typeof useStudio.getState>["commit"]>[0], coalesce?: string) => useStudio.getState().commit(fn, coalesce ? { coalesce } : undefined);

/** Which code component the sheet edits (kept outside React so the Inspector can open it on one). */
let editing: string | null = null;
export function openCodeComponent(id: string | null) { editing = id; useStudio.getState().setSheet("code"); }

/** New code component from the starter, opened in the editor. */
export function newCodeComponent() {
  let id = "";
  commit((p) => { const r = addCodeComponent(p, "Counter"); id = r.id; return r.project; });
  openCodeComponent(id);
}

class PreviewBoundary extends Component<{ children: ReactNode }, { error: string | null }> {
  state = { error: null as string | null };
  static getDerivedStateFromError(e: Error) { return { error: e.message }; }
  render() { return this.state.error ? <p className="code-status code-status--err"><TriangleAlert size={13} strokeWidth={2.4} /> Crashed while rendering: {this.state.error}</p> : this.props.children; }
}

function ValueEditor({ prop, value, onChange, label }: { prop: CodeProp; value: unknown; onChange: (v: unknown) => void; label: string }) {
  if (prop.type === "number") return <Stepper value={Number(value ?? 0)} onChange={onChange} min={-999999} max={999999} />;
  if (prop.type === "boolean") return <Switch label={label} checked={value === true} onChange={onChange} />;
  if (prop.type === "enum") return <Select ariaLabel={label} value={String(value ?? "")} onChange={onChange} options={(prop.options ?? []).map((o) => ({ value: o, label: o }))} />;
  return <TextInput ariaLabel={label} value={String(value ?? "")} onChange={onChange} mono={prop.type === "color"} placeholder={prop.type === "color" ? "#0A84FF" : ""} />;
}

/** The editor: name, source (compiled as you type), props, live preview. */
function CodeEditor({ c }: { c: CodeComponent }) {
  const compiled = useMemo(() => compileJsx(c.source), [c.source]);
  const loaded = compiled.ok ? loadCodeComponent(c.source, ReactNS) : null;
  const [confirm, setConfirm] = useState(false);
  const setProps = (props: CodeProp[], key: string) => commit((p) => updateCodeComponent(p, c.id, { props }), `codeprops:${c.id}:${key}`);
  const detected = compiled.ok ? compiled.props : [];
  const missing = detected.filter((d) => !c.props.some((x) => x.key === d.key));
  const defaults = Object.fromEntries(c.props.map((x) => [x.key, x.default]));
  return (
    <div className="code-ed">
      <div className="code-ed__head">
        <span className="code-ed__icon"><Braces size={18} strokeWidth={2.4} /></span>
        <input className="input mono code-ed__name" aria-label="Code component name" value={c.name} spellCheck={false} onChange={(e) => commit((p) => updateCodeComponent(p, c.id, { name: e.target.value }), `codename:${c.id}`)} />
        {confirm
          ? <Button kind="danger" size="sm" onClick={() => { commit((p) => removeCodeComponent(p, c.id)); editing = null; setConfirm(false); }}>Delete + remove copies</Button>
          : <Button kind="gray" size="sm" icon={<Trash2 size={14} strokeWidth={2.4} />} title="Delete code component" onClick={() => setConfirm(true)} />}
      </div>
      <textarea className="input input--area mono code-ed__src" aria-label="Component source" spellCheck={false} value={c.source} rows={16}
        onKeyDown={(e) => {
          if (e.key !== "Tab") return;
          e.preventDefault();
          const t = e.currentTarget, a = t.selectionStart, b = t.selectionEnd;
          const next = `${c.source.slice(0, a)}  ${c.source.slice(b)}`;
          commit((p) => updateCodeComponent(p, c.id, { source: next }), `codesrc:${c.id}`);
          requestAnimationFrame(() => { t.selectionStart = t.selectionEnd = a + 2; });
        }}
        onChange={(e) => commit((p) => updateCodeComponent(p, c.id, { source: e.target.value }), `codesrc:${c.id}`)} />
      {compiled.ok
        ? <p className="code-status code-status--ok"><Check size={13} strokeWidth={2.8} /> Compiles. React hooks work; import from "react".</p>
        : <p className="code-status code-status--err" role="alert"><TriangleAlert size={13} strokeWidth={2.4} /> {compiled.line ? `Line ${compiled.line}${compiled.column !== undefined ? `:${compiled.column + 1}` : ""}: ` : ""}{compiled.error}</p>}
      <Group title="Props" footer="Every copy gets these in the Inspector. Detect reads the defaults in your function's parameters.">
        {c.props.map((pr, i) => (
          <div key={i} className="code-prop" data-prop={pr.key}>
            <input className="input mono" aria-label={`Prop ${i + 1} name`} value={pr.key} spellCheck={false} onChange={(e) => setProps(c.props.map((x, j) => (j === i ? { ...x, key: e.target.value.replace(/[^\w$]/g, "") } : x)), `key${i}`)} />
            <Select ariaLabel={`Prop ${pr.key} type`} value={pr.type} onChange={(v) => setProps(c.props.map((x, j) => (j === i ? { ...x, type: v as CodeProp["type"], default: v === "number" ? Number(x.default) || 0 : v === "boolean" ? x.default === true : String(x.default ?? "") } : x)), `type${i}`)} options={PROP_TYPES} />
            <ValueEditor prop={pr} label={`Prop ${pr.key} default`} value={pr.default} onChange={(v) => setProps(c.props.map((x, j) => (j === i ? { ...x, default: v } : x)), `def${i}`)} />
            <button type="button" className="attr-row__x" aria-label={`Remove prop ${pr.key}`} onClick={() => setProps(c.props.filter((_x, j) => j !== i), `rm${i}`)}><X size={13} strokeWidth={2.6} /></button>
            {pr.type === "enum" && <input className="input mono code-prop__opts" aria-label={`Prop ${pr.key} options`} placeholder="small, medium, large" value={(pr.options ?? []).join(", ")} onChange={(e) => setProps(c.props.map((x, j) => (j === i ? { ...x, options: e.target.value.split(",").map((o) => o.trim()).filter(Boolean) } : x)), `opt${i}`)} />}
          </div>
        ))}
        <div className="pad code-prop__add">
          <Button kind="tinted" size="sm" icon={<Plus size={14} strokeWidth={2.6} />} onClick={() => setProps([...c.props, { key: `prop${c.props.length + 1}`, type: "string", default: "" }], "add")}>Add prop</Button>
          <Button kind="tinted" size="sm" icon={<Wand2 size={14} strokeWidth={2.4} />} disabled={!missing.length} onClick={() => setProps([...c.props, ...missing.map((d) => ({ key: d.key, type: d.type, default: d.default }))], "detect")}>{missing.length ? `Detect ${missing.length} from code` : "Props match the code"}</Button>
        </div>
      </Group>
      <Group title="Preview" footer="With the default values. Place it on a page from Add → Elements → Code.">
        <div className="code-preview">{loaded?.ok ? <PreviewBoundary key={c.source}>{createElement(loaded.Component as never, defaults)}</PreviewBoundary> : <p className="hint pad">Fix the code to see it here.</p>}</div>
      </Group>
    </div>
  );
}

export function CodeSheet() {
  const project = useStudio((s) => s.project)!;
  const list = codeComponentsOf(project);
  const [, force] = useState(0);
  const current = list.find((c) => c.id === editing) ?? list[0];
  return (
    <div className="code-sheet">
      <nav className="code-sheet__list" aria-label="Code components">
        {list.map((c) => (
          <button key={c.id} type="button" className={`nav-row${current?.id === c.id ? " is-on" : ""}`} onClick={() => { editing = c.id; force((n) => n + 1); }}>
            <span className="tile" style={{ background: "#64D2FF" }}><Braces size={15} strokeWidth={2.4} color="#fff" /></span>
            <span className="nav-row__main"><span className="nav-row__name mono">{c.name}</span><span className="nav-row__sub">{c.props.length} prop{c.props.length === 1 ? "" : "s"}</span></span>
          </button>
        ))}
        <div className="pad"><Button kind="tinted" size="sm" icon={<Plus size={14} strokeWidth={2.8} />} onClick={() => { newCodeComponent(); force((n) => n + 1); }}>New code component</Button></div>
      </nav>
      <div className="code-sheet__main">{current ? <CodeEditor key={current.id} c={current} /> : <p className="hint pad">Write your own React component: it gets props in the Inspector, renders on the canvas and ships in the export as plain code.</p>}</div>
    </div>
  );
}

/** Library: your code components (tap to place) + a way to start one. */
export function CodeShelf({ q, onAdded }: { q: string; onAdded?: () => void }) {
  const project = useStudio((s) => s.project)!;
  const items = codeComponentsOf(project).filter((c) => c.name.toLowerCase().includes(q.toLowerCase()));
  if (q && !items.length) return null;
  return (
    <section className="lib-group">
      <h3 className="lib-group__title">Code<button type="button" className="lib-group__act" onClick={() => openCodeComponent(null)}>Edit code…</button></h3>
      <div className="lib-grid">
        {items.map((c) => (
          <button key={c.id} type="button" className="lib-tile" title={`Insert ${c.name}`} data-type={`code.component:${c.id}`} onClick={() => { useStudio.getState().addBlock(`code.component:${c.id}`); onAdded?.(); }}>
            <span className="block-icon" style={{ background: "#64D2FF", width: 30, height: 30, borderRadius: 8.4 }}><Braces size={18} strokeWidth={2.2} color="#fff" /></span>
            <span className="lib-tile__label">{c.name}</span>
          </button>
        ))}
        <button type="button" className="lib-tile lib-tile--new" data-type="code.new" title="Write a new React component" onClick={() => newCodeComponent()}>
          <span className="block-icon" style={{ background: "#8E8E93", width: 30, height: 30, borderRadius: 8.4 }}><Plus size={18} strokeWidth={2.4} color="#fff" /></span>
          <span className="lib-tile__label">New code component</span>
        </button>
      </div>
    </section>
  );
}

/** Inspector for a copy: one editor per prop (or a formula), plus a way into the code. */
export function CodeValues({ node }: { node: Node }) {
  const project = useStudio((s) => s.project)!;
  const def = codeComponentById(project, node.props.component);
  if (!def) return <p className="hint pad">This code component was deleted.</p>;
  const values = (node.props.values ?? {}) as Record<string, unknown>;
  return (
    <>
      {def.props.map((pr) => {
        const b = node.bind?.[`values.${pr.key}`];
        const label = pr.label ?? pr.key;
        if (b?.startsWith("=")) return <FormulaBinding key={pr.key} label={label} src={b.slice(1)} onChange={(v) => commit((p) => setBinding(p, node.id, `values.${pr.key}`, `=${v}`), `fx:${node.id}:${pr.key}`)} onClear={() => commit((p) => setBinding(p, node.id, `values.${pr.key}`, null))} />;
        return (
          <Row key={pr.key} label={<span className="srow-label mono">{label}</span>} stack={pr.type === "string" || pr.type === "color"}>
            <ValueEditor prop={pr} label={`Code prop ${pr.key}`} value={codePropValue(pr, values)} onChange={(v) => commit((p) => updateProps(p, node.id, { values: { ...values, [pr.key]: v } }), `cv:${node.id}:${pr.key}`)} />
            <button type="button" className="link-btn" onClick={() => commit((p) => setBinding(p, node.id, `values.${pr.key}`, formulaSeed(codePropValue(pr, values))))}>ƒ Formula</button>
          </Row>
        );
      })}
      {!def.props.length && <p className="hint pad">No props yet: add some in the code editor.</p>}
      <div className="pad"><Button kind="tinted" size="sm" icon={<Braces size={14} strokeWidth={2.4} />} onClick={() => openCodeComponent(def.id)}>Edit code</Button></div>
      <TurnIntoLayers node={node} source={def.source} />
    </>
  );
}
