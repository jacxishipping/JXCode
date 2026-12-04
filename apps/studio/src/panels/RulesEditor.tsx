import { Plus, X } from "lucide-react";
import { formulaError } from "../../../../packages/compiler-react/runtime/logic.tsx";
import type { Condition } from "../../../../packages/core/src/index.ts";
import { Segmented, Select, TextInput } from "../ui/kit.tsx";

/** Something a rule can test: a form field, a variable, a CMS field or the action's input. */
export interface RuleSource { value: string; label: string; options?: string[]; boolish?: boolean }

type Op = Condition["op"];
const OPS: { value: Op; label: string }[] = [
  { value: "is", label: "is" },
  { value: "isNot", label: "is not" },
  { value: "contains", label: "contains" },
  { value: "gt", label: "is more than" },
  { value: "lt", label: "is less than" },
  { value: "notEmpty", label: "is filled in" },
  { value: "empty", label: "is empty" },
  { value: "isTrue", label: "is on / yes" },
  { value: "isFalse", label: "is off / no" },
];
const NEEDS_VALUE = new Set<Op>(["is", "isNot", "contains", "gt", "lt"]);
const FORMULA = "__formula";

export function defaultRule(sources: RuleSource[]): Condition {
  const s = sources[0];
  if (!s) return { source: "", op: "formula", value: "" };
  return { source: s.value, op: s.boolish ? "isTrue" : s.options?.length ? "is" : "notEmpty", value: s.options?.[0] ?? "" };
}

export function FormulaError({ src }: { src: string }) {
  const e = src.trim() ? formulaError(src) : null;
  return e ? <span className="step__err" role="alert">{e}</span> : null;
}

/** Checks every {…} placeholder in a text template. */
export function TemplateError({ text }: { text: string }) {
  for (const m of text.matchAll(/\{([^{}]+)\}/g)) {
    const e = formulaError(m[1]!);
    if (e) return <span className="step__err" role="alert">{`{${m[1]}}`}: {e}</span>;
  }
  return null;
}

export function RulesEditor({ rules, match, sources, onChange, id, empty }: {
  rules: Condition[];
  match: "all" | "any";
  sources: RuleSource[];
  onChange: (rules: Condition[], match: "all" | "any", coalesce?: boolean) => void;
  id: string;
  empty?: string;
}) {
  const set = (i: number, patch: Partial<Condition>, coalesce?: boolean) => onChange(rules.map((r, j) => (j === i ? { ...r, ...patch } : r)), match, coalesce);
  return (
    <div className="rules">
      {rules.length > 1 && (
        <div className="rules__match">
          <span>Pass when</span>
          <Segmented<"all" | "any"> id={`${id}-match`} size="sm" value={match} onChange={(m) => onChange(rules, m)} options={[{ value: "all", label: "All rules" }, { value: "any", label: "Any rule" }]} />
        </div>
      )}
      {rules.length === 0 && empty && <p className="rules__empty">{empty}</p>}
      {rules.map((r, i) => {
        const formula = r.op === "formula";
        const src = sources.find((s) => s.value === r.source);
        const opts = [...(r.source && !src && !formula ? [{ value: r.source, label: r.source }] : []), ...sources.map((s) => ({ value: s.value, label: s.label })), { value: FORMULA, label: "Formula…" }];
        return (
          <div key={i} className="rule">
            {i > 0 && <span className="rule__join">{match === "any" ? "or" : "and"}</span>}
            <div className="rule__line">
              <Select ariaLabel="Rule source" value={formula ? FORMULA : r.source} options={opts} onChange={(v) => {
                if (v === FORMULA) { set(i, { op: "formula", value: r.op === "formula" ? r.value : "" }); return; }
                const s = sources.find((x) => x.value === v);
                set(i, { source: v, op: s?.boolish ? "isTrue" : s?.options?.length ? "is" : formula ? "notEmpty" : r.op, value: s?.options?.length ? s.options[0] : formula ? "" : r.value });
              }} />
              <button type="button" className="rule__x" aria-label="Remove rule" onClick={() => onChange(rules.filter((_, j) => j !== i), match)}><X size={14} strokeWidth={2.6} /></button>
            </div>
            {formula ? (
              <div className="rule__line rule__line--stack">
                <TextInput ariaLabel="Rule formula" mono value={r.value ?? ""} onChange={(v) => set(i, { value: v }, true)} placeholder="e.g. count > 3 && plan = 'Pro'" />
                <FormulaError src={r.value ?? ""} />
              </div>
            ) : (
              <div className="rule__line">
                <Select ariaLabel="Rule test" value={r.op} options={src?.boolish ? OPS.filter((o) => o.value === "isTrue" || o.value === "isFalse") : OPS.filter((o) => (o.value !== "isTrue" && o.value !== "isFalse") || !src)} onChange={(v) => set(i, { op: v as Op })} />
                {NEEDS_VALUE.has(r.op) && (src?.options?.length && (r.op === "is" || r.op === "isNot")
                  ? <Select ariaLabel="Rule value" value={r.value ?? ""} options={[...(r.value && !src.options.includes(r.value) ? [r.value] : []), ...src.options].map((o) => ({ value: o, label: o }))} onChange={(v) => set(i, { value: v })} />
                  : <TextInput ariaLabel="Rule value" value={r.value ?? ""} onChange={(v) => set(i, { value: v }, true)} placeholder={r.op === "gt" || r.op === "lt" ? "Number" : "Value"} />)}
              </div>
            )}
          </div>
        );
      })}
      <button type="button" className="rules__add" onClick={() => onChange([...rules, defaultRule(sources)], match)}><Plus size={14} strokeWidth={2.8} /> Add rule</button>
    </div>
  );
}
