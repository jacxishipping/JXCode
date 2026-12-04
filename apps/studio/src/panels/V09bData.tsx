import { useState } from "react";
import { Plus, X } from "lucide-react";
import { addStartingItem, addVarField, removeStartingItem, removeVarField, setListItemKind, setObjectStart, updateStartingItem, updateVarField, type StateVar, type VarField } from "../../../../packages/core/src/index.ts";
import { Button, Group, Row, Segmented, Select, Stepper, Switch, TextInput } from "../ui/kit.tsx";
import { useStudio } from "../state.ts";

/** v0.9b-3: object + list variables (records with fields, or plain lists) and their starting values. */

const FIELD_TYPES: { value: VarField["type"]; label: string }[] = [{ value: "string", label: "Text" }, { value: "number", label: "Number" }, { value: "boolean", label: "Yes / No" }];
const ITEM_KINDS: { value: NonNullable<StateVar["item"]>; label: string }[] = [{ value: "object", label: "Records" }, { value: "string", label: "Text" }, { value: "number", label: "Numbers" }, { value: "boolean", label: "Yes / No" }];

const commit = (fn: Parameters<ReturnType<typeof useStudio.getState>["commit"]>[0], coalesce?: string) => useStudio.getState().commit(fn, coalesce ? { coalesce } : undefined);

/** One value input that fits the field type. */
function ValueInput({ type, value, onChange, label }: { type: VarField["type"]; value: unknown; onChange: (v: unknown) => void; label: string }) {
  if (type === "number") return <Stepper value={Number(value ?? 0)} onChange={onChange} min={-999999} max={999999} />;
  if (type === "boolean") return <Switch label={label} checked={value === true} onChange={onChange} />;
  return <TextInput ariaLabel={label} value={String(value ?? "")} onChange={onChange} placeholder="Blank" />;
}

/** The fields each record has (object variables, lists of records). */
export function VarFields({ sv }: { sv: StateVar }) {
  const [name, setName] = useState("");
  const [type, setType] = useState<VarField["type"]>("string");
  const fields = sv.fields ?? [];
  return (
    <Group title="Fields" footer={sv.type === "object" ? `Bind text to state.${sv.key}.<field>; change one with a Set field step.` : `Inside a Repeater, bind layers to item.<field>; actions there get the row (item, index).`}>
      {fields.map((f) => (
        <div key={f.key} className="var-field" data-field={f.key}>
          <span className="var-field__key mono">{f.key}</span>
          <Select ariaLabel={`Field ${f.key} type`} value={f.type} onChange={(v) => commit((p) => updateVarField(p, sv.key, f.key, { type: v as VarField["type"] }))} options={FIELD_TYPES} />
          <button type="button" className="attr-row__x" aria-label={`Remove field ${f.key}`} onClick={() => commit((p) => removeVarField(p, sv.key, f.key))}><X size={13} strokeWidth={2.6} /></button>
        </div>
      ))}
      <div className="add-row add-row--wrap">
        <TextInput ariaLabel="New variable field" value={name} onChange={setName} placeholder="New field, e.g. Title" />
        <Select ariaLabel="New variable field type" value={type} onChange={(v) => setType(v as VarField["type"])} options={FIELD_TYPES} />
        <Button kind="tinted" size="sm" icon={<Plus size={14} strokeWidth={2.8} />} disabled={!name.trim()} onClick={() => { commit((p) => addVarField(p, sv.key, name, type).project); setName(""); }}>Add field</Button>
      </div>
    </Group>
  );
}

/** "Starts as" for objects (one value per field) and lists (starting items). */
export function VarStart({ sv }: { sv: StateVar }) {
  if (sv.type === "object") {
    const fields = sv.fields ?? [];
    const init = (sv.initial ?? {}) as Record<string, unknown>;
    return (
      <Group title="Starts as">
        {!fields.length && <p className="hint pad">Add fields first: each one gets a starting value here.</p>}
        {fields.map((f) => (
          <Row key={f.key} label={<span className="mono">{f.key}</span>}>
            <ValueInput type={f.type} label={`Start ${f.key}`} value={init[f.key]} onChange={(v) => commit((p) => setObjectStart(p, sv.key, f.key, v), `vs:${sv.key}:${f.key}`)} />
          </Row>
        ))}
      </Group>
    );
  }
  const kind = sv.item ?? "object";
  const rows = Array.isArray(sv.initial) ? sv.initial : [];
  const fields = sv.fields ?? [];
  return (
    <>
      <Group title="Each item is" footer={kind === "object" ? "Records have fields (a to-do has a title and done)." : "A plain list: tags, step names, scores."}>
        <div className="pad"><Segmented id={`kind-${sv.key}`} size="sm" value={kind} onChange={(v) => commit((p) => setListItemKind(p, sv.key, v))} options={ITEM_KINDS} /></div>
      </Group>
      {kind === "object" && <VarFields sv={sv} />}
      <Group title={`Starts with ${rows.length ? `${rows.length} item${rows.length === 1 ? "" : "s"}` : "no items"}`} footer="What the list holds when someone opens the app (the canvas shows these too).">
        {rows.map((r, i) => (
          <div key={i} className="var-row" data-row={i}>
            <span className="var-row__n">{i + 1}</span>
            <div className="var-row__cells">
              {kind === "object"
                ? fields.map((f) => (
                  <label key={f.key} className="var-cell"><span className="mono">{f.key}</span>
                    <ValueInput type={f.type} label={`Item ${i + 1} ${f.key}`} value={(r as Record<string, unknown> | null)?.[f.key]} onChange={(v) => commit((p) => updateStartingItem(p, sv.key, i, v, f.key), `vr:${sv.key}:${i}:${f.key}`)} />
                  </label>
                ))
                : <ValueInput type={kind} label={`Item ${i + 1}`} value={r} onChange={(v) => commit((p) => updateStartingItem(p, sv.key, i, v), `vr:${sv.key}:${i}`)} />}
            </div>
            <button type="button" className="attr-row__x" aria-label={`Remove item ${i + 1}`} onClick={() => commit((p) => removeStartingItem(p, sv.key, i))}><X size={13} strokeWidth={2.6} /></button>
          </div>
        ))}
        <div className="pad"><Button kind="tinted" size="sm" icon={<Plus size={14} strokeWidth={2.8} />} disabled={kind === "object" && !fields.length} onClick={() => commit((p) => addStartingItem(p, sv.key))}>Add item</Button></div>
      </Group>
    </>
  );
}
