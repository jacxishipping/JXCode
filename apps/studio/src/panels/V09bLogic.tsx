import { useState } from "react";
import { Plus, X } from "lucide-react";
import { setStyleBind, type Node } from "../../../../packages/core/src/index.ts";
import { DYN_STYLE_UNITS } from "../../../../packages/compiler-react/runtime/logic.tsx";
import { Button, Group, Row, Select, TextInput } from "../ui/kit.tsx";
import { useStudio } from "../state.ts";
import { FormulaError } from "./RulesEditor.tsx";

/** v0.9b-4: formulas anywhere: on props (bindings that start with "=") and on style values. */

export const STYLE_FORMULA_PROPS: { value: string; label: string; sample: string }[] = [
  { value: "opacity", label: "Opacity", sample: "item.done ? 0.45 : 1" },
  { value: "color", label: "Text color", sample: "count > 0 ? '#34C759' : '#8E8E93'" },
  { value: "background", label: "Background", sample: "item.done ? '#E8F8EE' : 'transparent'" },
  { value: "borderColor", label: "Border color", sample: "'#0A84FF'" },
  { value: "textDecoration", label: "Text decoration", sample: "item.done ? 'line-through' : 'none'" },
  { value: "fontWeight", label: "Font weight", sample: "index == 0 ? 700 : 400" },
  { value: "fontSize", label: "Font size", sample: "16 + index * 2" },
  { value: "width", label: "Width", sample: "concat(progress, '%')" },
  { value: "height", label: "Height", sample: "40 + count * 4" },
  { value: "translateX", label: "Move X", sample: "index * 8" },
  { value: "translateY", label: "Move Y", sample: "0" },
  { value: "rotate", label: "Rotate", sample: "count * 15" },
  { value: "scale", label: "Scale", sample: "1" },
  { value: "borderRadius", label: "Corner radius", sample: "8" },
  { value: "gap", label: "Gap", sample: "8" },
  { value: "display", label: "Display", sample: "show ? 'flex' : 'none'" },
  { value: "filter", label: "Filter", sample: "item.done ? 'grayscale(1)' : 'none'" },
  { value: "boxShadow", label: "Shadow", sample: "'0 8px 24px rgba(0,0,0,.12)'" },
].filter((x) => x.value in DYN_STYLE_UNITS);

/** Style values that follow your data: one formula per property. */
export function StyleFormulas({ node }: { node: Node }) {
  const spec = node.styleBind ?? {};
  const rows = Object.entries(spec);
  const free = STYLE_FORMULA_PROPS.filter((x) => !(x.value in spec));
  const [pick, setPick] = useState("");
  const save = (next: Record<string, string>, key: string) => useStudio.getState().commit((p) => setStyleBind(p, node.id, next), { coalesce: `sb:${node.id}:${key}` });
  const add = () => { const x = STYLE_FORMULA_PROPS.find((s) => s.value === (pick || free[0]?.value)); if (!x) return; save({ ...spec, [x.value]: x.sample }, `add:${x.value}`); setPick(""); };
  return (
    <Group title="Style formulas" footer="Values that follow your data while the app runs: state (count), the repeater row (item.done, index). Numbers get px (deg for rotate).">
      {rows.map(([prop, src]) => (
        <div key={prop} className="sf-row" data-prop={prop}>
          <span className="sf-row__label">{STYLE_FORMULA_PROPS.find((x) => x.value === prop)?.label ?? prop}</span>
          <TextInput ariaLabel={`Formula ${prop}`} mono value={src} onChange={(v) => save({ ...spec, [prop]: v }, prop)} placeholder="formula" />
          <button type="button" className="attr-row__x" aria-label={`Remove formula ${prop}`} onClick={() => { const next = { ...spec }; delete next[prop]; save(next, `rm:${prop}`); }}><X size={13} strokeWidth={2.6} /></button>
          {src.trim() && <div className="sf-row__err"><FormulaError src={src} /></div>}
        </div>
      ))}
      {free.length > 0 && (
        <Row label="Add">
          <span className="row-inline">
            <Select ariaLabel="Style formula property" value={pick || free[0]!.value} onChange={setPick} options={free.map((x) => ({ value: x.value, label: x.label }))} />
            <Button kind="tinted" size="sm" icon={<Plus size={14} strokeWidth={2.6} />} onClick={add}>Add</Button>
          </span>
        </Row>
      )}
    </Group>
  );
}

/** A prop bound to a formula ("=…"): edit it, or go back to a fixed value. */
export function FormulaBinding({ label, src, onChange, onClear }: { label: string; src: string; onChange: (v: string) => void; onClear: () => void }) {
  return (
    <Row label={<span className="srow-label">{label}<span className="fx-chip">ƒ</span></span>} stack>
      <TextInput ariaLabel={`${label} formula`} mono value={src} onChange={onChange} placeholder="concat(item.first, ' ', item.last)" />
      <FormulaError src={src || "''"} />
      <button type="button" className="link-btn" onClick={onClear}>Use a fixed value</button>
    </Row>
  );
}

/** Starting formula from a literal: text gets quoted, numbers stay numbers. */
export const formulaSeed = (v: unknown) => (typeof v === "number" || typeof v === "boolean" ? `=${v}` : `='${String(v ?? "").replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`);
