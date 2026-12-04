import { Children, createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

/** Form builder runtime: validation, multi-step, spam trap, every field type. Shared by the builder canvas and exported apps. */

type Rest = { className?: string } & { [attr: `data-${string}`]: string | undefined };
const cx = (...c: (string | false | undefined | null)[]) => c.filter(Boolean).join(" ");
type Values = Record<string, unknown>;

export interface FieldRules {
  label?: string;
  required?: boolean;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  min?: number;
  max?: number;
  kind?: string;
  maxMb?: number;
  errorText?: string;
}

interface FormApi {
  values: Values;
  errors: Record<string, string>;
  inert: boolean;
  set: (name: string, v: unknown) => void;
  register: (name: string, rules: FieldRules, step: number, initial: unknown) => () => void;
}

const FormCtx = createContext<FormApi | null>(null);
const StepCtx = createContext(0);

/** Live values of the nearest form ({} outside forms). */
export function useFormValues(): Values {
  return useContext(FormCtx)?.values ?? {};
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const isEmpty = (v: unknown) => v == null || v === "" || v === false || (Array.isArray(v) && v.length === 0);

/** "" when the value is fine, else the message to show. */
export function validateValue(v: unknown, r: FieldRules): string {
  const msg = (fallback: string) => r.errorText || fallback;
  if (isEmpty(v)) return r.required ? msg(r.kind === "checkbox" ? "Please tick this box" : "This field is required") : "";
  const s = typeof v === "string" ? v : "";
  if (r.minLength && s.length < r.minLength) return msg(`Use at least ${r.minLength} characters`);
  if (r.maxLength && s.length > r.maxLength) return msg(`Keep it under ${r.maxLength + 1} characters`);
  if (r.kind === "email" && !EMAIL.test(s)) return msg("Enter a valid email address");
  if (r.kind === "url") { try { new URL(/^[a-z]+:/i.test(s) ? s : `https://${s}`); } catch { return msg("Enter a valid link"); } }
  if (r.kind === "tel" && !/^[+\d\s().-]{6,}$/.test(s)) return msg("Enter a valid phone number");
  if (r.kind === "number" || typeof v === "number") {
    const n = Number(v);
    if (Number.isNaN(n)) return msg("Enter a number");
    if (r.min !== undefined && n < r.min) return msg(`Must be at least ${r.min}`);
    if (r.max !== undefined && n > r.max) return msg(`Must be at most ${r.max}`);
  }
  if (r.pattern) { try { if (!new RegExp(r.pattern).test(s)) return msg("That doesn't look right"); } catch { /* bad pattern: skip */ } }
  if (r.maxMb && Array.isArray(v) && v.some((f) => typeof f === "object" && f && Number((f as { size?: number }).size) > r.maxMb! * 1024 * 1024)) return msg(`Files must be under ${r.maxMb} MB`);
  return "";
}

/** File objects -> { name, size, type } so values can be stored, shown and sent as JSON. */
export function plainValues(v: Values): Values {
  const out: Values = {};
  for (const [k, x] of Object.entries(v)) {
    out[k] = Array.isArray(x) ? x.map((f) => (typeof File !== "undefined" && f instanceof File ? { name: f.name, size: f.size, type: f.type } : f)) : x;
  }
  return out;
}

export interface FormProps {
  name: string;
  multiStep?: boolean;
  progress?: "bar" | "steps" | "none";
  submitLabel?: string;
  submitVariant?: string;
  nextLabel?: string;
  backLabel?: string;
  successText?: string;
  /** POST the values here as JSON (multipart when files are attached). */
  endpoint?: string;
  /** Email notifications + auto-replies: POST { form, values } here (api/form-email). */
  notify?: string;
  honeypot?: boolean;
  onSubmit?: (values: Values) => void | Promise<void>;
  /** Builder canvas: show the fields but don't take input or submit. */
  inert?: boolean;
  /** Builder canvas: open this step (the one holding the selection). */
  step?: number;
  children?: ReactNode;
}

/** Offline mode (runtime/offline): a JSON send that can't reach the network waits in the outbox instead of failing. */
async function sendOrKeep(url: string, body: string): Promise<Response> {
  try { return await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body }); }
  catch (e) {
    const keep = (globalThis as { __wrenOutbox?: (url: string, body: string) => void }).__wrenOutbox;
    if (!keep) throw e;
    keep(url, body);
    return new Response(null, { status: 202 });
  }
}

export function Form({ name, multiStep = false, progress = "bar", submitLabel = "Send", submitVariant = "primary", nextLabel = "Next", backLabel = "Back", successText = "Thanks!", endpoint, notify, honeypot = true, onSubmit, inert = false, step: openStep, children, className, ...rest }: FormProps & Rest) {
  const [values, setValues] = useState<Values>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [step, setStep] = useState(0);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState("");
  const fields = useRef(new Map<string, { rules: FieldRules; step: number }>());
  const started = useRef(Date.now());
  const trap = useRef<HTMLInputElement>(null);
  const valuesRef = useRef(values);
  valuesRef.current = values;
  useEffect(() => { if (openStep !== undefined && openStep >= 0) setStep(openStep); }, [openStep]);

  const set = useCallback((n: string, v: unknown) => {
    setValues((s) => ({ ...s, [n]: v }));
    setErrors((e) => { if (!e[n]) return e; const x = { ...e }; delete x[n]; return x; });
  }, []);
  const register = useCallback((n: string, rules: FieldRules, st: number, initial: unknown) => {
    fields.current.set(n, { rules, step: st });
    if (initial !== undefined) setValues((s) => (n in s ? s : { ...s, [n]: initial }));
    return () => { fields.current.delete(n); };
  }, []);
  const api = useMemo<FormApi>(() => ({ values, errors, inert, set, register }), [values, errors, inert, set, register]);

  const steps = multiStep ? Children.toArray(children) : [];
  const count = Math.max(1, steps.length);
  const cur = Math.min(step, count - 1);
  const last = !multiStep || cur === count - 1;

  const check = (only?: number) => {
    const errs: Record<string, string> = {};
    for (const [n, f] of fields.current) {
      if (only !== undefined && f.step !== only) continue;
      const m = validateValue(valuesRef.current[n], f.rules);
      if (m) errs[n] = m;
    }
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const submit = async (e: { preventDefault(): void }) => {
    e.preventDefault();
    if (inert || busy) return;
    if (!last) { if (check(cur)) setStep(cur + 1); return; }
    if (!check()) return;
    // Bots fill hidden fields and submit instantly: pretend it worked, send nothing.
    if (honeypot && (trap.current?.value || Date.now() - started.current < 800)) { setDone(true); return; }
    const raw: Values = {};
    for (const n of fields.current.keys()) raw[n] = valuesRef.current[n] ?? "";
    const plain = plainValues(raw);
    setBusy(true); setFailed("");
    try {
      if (endpoint) {
        const files = Object.entries(raw).filter(([, v]) => Array.isArray(v) && v.some((f) => typeof File !== "undefined" && f instanceof File));
        let res: Response;
        if (files.length) {
          const fd = new FormData();
          fd.append("form", name);
          for (const [k, v] of Object.entries(raw)) {
            if (Array.isArray(v) && v.some((f) => typeof File !== "undefined" && f instanceof File)) v.forEach((f) => fd.append(k, f as File));
            else fd.append(k, typeof v === "object" ? JSON.stringify(v) : String(v));
          }
          res = await fetch(endpoint, { method: "POST", body: fd });
        } else {
          const body = JSON.stringify({ form: name, values: plain, at: new Date().toISOString() });
          res = await sendOrKeep(endpoint, body);
        }
        if (!res.ok) throw new Error(String(res.status));
      }
      if (notify) {
        const res = await sendOrKeep(notify, JSON.stringify({ form: name, values: plain }));
        if (!res.ok) throw new Error(String(res.status));
      }
      await onSubmit?.(plain);
      setDone(true);
    } catch {
      setFailed("Couldn't send that. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  if (done && !inert) {
    return (
      <div className={cx("l-form l-form--done", className)} {...rest}>
        <p className="l-form__ok">{successText}</p>
        <button type="button" className="l-form__again" onClick={() => { setDone(false); setValues({}); setStep(0); started.current = Date.now(); }}>Send another</button>
      </div>
    );
  }
  return (
    <form className={cx("l-form", multiStep && "l-form--steps", className)} onSubmit={submit} noValidate {...rest}>
      <FormCtx.Provider value={api}>
        {multiStep && progress !== "none" && (
          progress === "bar"
            ? <div className="l-form__progress" role="progressbar" aria-valuemin={1} aria-valuemax={count} aria-valuenow={cur + 1}><span style={{ width: `${((cur + 1) / count) * 100}%` }} /><em>Step {cur + 1} of {count}</em></div>
            : <ol className="l-form__dots">{Array.from({ length: count }, (_, i) => <li key={i} className={cx(i === cur && "is-on", i < cur && "is-done")}><button type="button" onClick={() => { if (inert || i < cur) setStep(i); }} aria-label={`Step ${i + 1}`}>{i + 1}</button></li>)}</ol>
        )}
        {multiStep
          ? steps.map((s, i) => <StepCtx.Provider key={i} value={i}><div className="l-form__step" hidden={i !== cur}>{s}</div></StepCtx.Provider>)
          : <StepCtx.Provider value={0}>{children}</StepCtx.Provider>}
        {honeypot && <input ref={trap} className="l-form__trap" name="company_website" tabIndex={-1} autoComplete="off" aria-hidden="true" />}
        {failed && <p className="l-form__fail" role="alert">{failed}</p>}
        <div className="l-form__actions">
          {multiStep && cur > 0 && <button type="button" className="btn btn--ghost btn--md" onClick={() => setStep(cur - 1)}>{backLabel}</button>}
          <button type="submit" className={`btn btn--${submitVariant} btn--md`} disabled={busy} onClick={inert && !last ? (e: { preventDefault(): void }) => { e.preventDefault(); setStep(cur + 1); } : undefined}>{last ? (busy ? "Sending…" : submitLabel) : nextLabel}</button>
        </div>
      </FormCtx.Provider>
    </form>
  );
}

// ---------------- fields ----------------

function useField(name: string, rules: FieldRules, initial?: unknown) {
  const f = useContext(FormCtx);
  const step = useContext(StepCtx);
  const [local, setLocal] = useState<unknown>(initial);
  const key = JSON.stringify(rules);
  const register = f?.register;
  useEffect(() => (register ? register(name, rules, step, initial) : undefined), [register, name, step, key]);
  return {
    value: f ? (name in f.values ? f.values[name] : initial) : local,
    set: (v: unknown) => { if (f?.inert) return; if (f) f.set(name, v); else setLocal(v); },
    error: f?.errors[name] ?? "",
    inert: !!f?.inert,
  };
}

interface Base { name: string; label?: string; help?: string; errorText?: string; required?: boolean }

function Shell({ label, help, error, required, group, className, rest, children }: { label?: string; help?: string; error: string; required?: boolean; group?: boolean; className?: string; rest: Record<string, unknown>; children: ReactNode }) {
  const inner = (
    <>
      {label && <span className="field__label">{label}{required && <i className="field__req" aria-hidden="true">*</i>}</span>}
      {children}
      {error ? <span className="field__error" role="alert">{error}</span> : help ? <span className="field__help">{help}</span> : null}
    </>
  );
  return group
    ? <div role="group" aria-label={label} className={cx("field", error && "field--error", className)} {...rest}>{inner}</div>
    : <label className={cx("field", error && "field--error", className)} {...rest}>{inner}</label>;
}

export function TextField({ name, label, help, errorText, required, type = "text", placeholder, minLength, maxLength, pattern, rows, className, ...rest }: Base & { type?: string; placeholder?: string; minLength?: number; maxLength?: number; pattern?: string; rows?: number } & Rest) {
  const kind = ["email", "url", "tel", "number"].includes(type) ? type : undefined;
  const f = useField(name, { label, required, minLength: minLength || undefined, maxLength: maxLength || undefined, pattern: pattern || undefined, kind, errorText }, "");
  const common = { name, value: String(f.value ?? ""), placeholder, readOnly: f.inert, tabIndex: f.inert ? -1 : undefined, "aria-invalid": f.error ? true : undefined, onChange: (e: { target: { value: string } }) => f.set(e.target.value) };
  return (
    <Shell label={label} help={help} error={f.error} required={required} className={className} rest={rest}>
      {rows ? <textarea rows={rows} {...common} /> : <input type={type} {...common} />}
    </Shell>
  );
}

export function SelectField({ name, label, help, errorText, required, options, placeholder = "Select…", className, ...rest }: Base & { options: string[]; placeholder?: string } & Rest) {
  const f = useField(name, { label, required, errorText }, "");
  return (
    <Shell label={label} help={help} error={f.error} required={required} className={className} rest={rest}>
      <span className="field__select">
        <select name={name} value={String(f.value ?? "")} tabIndex={f.inert ? -1 : undefined} aria-invalid={f.error ? true : undefined} onChange={(e: { target: { value: string } }) => f.set(e.target.value)}>
          <option value="" disabled>{placeholder}</option>
          {options.map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
      </span>
    </Shell>
  );
}

export function CheckboxField({ name, label, help, errorText, required, checked = false, className, ...rest }: Base & { checked?: boolean } & Rest) {
  const f = useField(name, { label, required, errorText, kind: "checkbox" }, checked);
  return (
    <Shell help={help} error={f.error} className={cx("field--check", className)} rest={rest}>
      <span className="field__row">
        <input type="checkbox" name={name} checked={!!f.value} tabIndex={f.inert ? -1 : undefined} onChange={(e: { target: { checked: boolean } }) => f.set(e.target.checked)} />
        <span>{label}{required && <i className="field__req" aria-hidden="true">*</i>}</span>
      </span>
    </Shell>
  );
}

export function RadioField({ name, label, help, errorText, required, options, layout = "column", className, ...rest }: Base & { options: string[]; layout?: "column" | "row" } & Rest) {
  const f = useField(name, { label, required, errorText }, "");
  return (
    <Shell group label={label} help={help} error={f.error} required={required} className={className} rest={rest}>
      <span className={cx("field__choices", layout === "row" && "field__choices--row")}>
        {options.map((o) => (
          <label key={o} className={cx("field__choice", f.value === o && "is-on")}>
            <input type="radio" name={name} value={o} checked={f.value === o} tabIndex={f.inert ? -1 : undefined} onChange={() => f.set(o)} />
            <span>{o}</span>
          </label>
        ))}
      </span>
    </Shell>
  );
}

export function ToggleField({ name, label, help, checked = false, className, ...rest }: Base & { checked?: boolean } & Rest) {
  const f = useField(name, { label }, checked);
  const on = !!f.value;
  return (
    <Shell help={help} error={f.error} className={cx("field--check", className)} rest={rest}>
      <span className="field__row">
        <button type="button" role="switch" aria-checked={on} className={cx("field__switch", on && "is-on")} tabIndex={f.inert ? -1 : undefined} onClick={() => { if (!f.inert) f.set(!on); }}><span /></button>
        <span>{label}</span>
      </span>
    </Shell>
  );
}

export function SliderField({ name, label, help, min = 0, max = 100, step = 1, value = 50, unit = "", className, ...rest }: Base & { min?: number; max?: number; step?: number; value?: number; unit?: string } & Rest) {
  const f = useField(name, { label, min, max, kind: "number" }, value);
  const v = Number(f.value ?? value);
  return (
    <Shell label={label} help={help} error={f.error} className={className} rest={rest}>
      <span className="field__slider">
        <input type="range" name={name} min={min} max={max} step={step} value={v} tabIndex={f.inert ? -1 : undefined} onChange={(e: { target: { value: string } }) => f.set(Number(e.target.value))} />
        <output>{v}{unit}</output>
      </span>
    </Shell>
  );
}

export function RatingField({ name, label, help, errorText, required, max = 5, className, ...rest }: Base & { max?: number } & Rest) {
  const f = useField(name, { label, required, errorText }, 0);
  const [hover, setHover] = useState(0);
  const v = Number(f.value ?? 0);
  return (
    <Shell group label={label} help={help} error={f.error} required={required} className={className} rest={rest}>
      <span className="field__stars" onMouseLeave={() => setHover(0)}>
        {Array.from({ length: Math.max(1, Math.min(10, max)) }, (_, i) => (
          <button key={i} type="button" aria-label={`${i + 1} of ${max}`} aria-pressed={v === i + 1} className={cx("field__star", (hover || v) > i && "is-on")} tabIndex={f.inert ? -1 : undefined}
            onMouseEnter={() => { if (!f.inert) setHover(i + 1); }} onClick={() => { if (!f.inert) f.set(v === i + 1 ? 0 : i + 1); }}>
            <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true"><path d="M12 2.8l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.6l-5.8 3.1 1.1-6.5L2.6 9.6l6.5-.9z" /></svg>
          </button>
        ))}
      </span>
    </Shell>
  );
}

export function FileField({ name, label, help, errorText, required, accept, multiple = true, maxMb = 10, className, ...rest }: Base & { accept?: string; multiple?: boolean; maxMb?: number } & Rest) {
  const f = useField(name, { label, required, errorText, maxMb }, []);
  const files = (Array.isArray(f.value) ? f.value : []) as { name: string; size: number }[];
  return (
    <Shell label={label} help={help} error={f.error} required={required} className={className} rest={rest}>
      <span className={cx("field__drop", files.length > 0 && "has-files")}>
        <input type="file" name={name} accept={accept || undefined} multiple={multiple} tabIndex={f.inert ? -1 : undefined} onChange={(e: { target: { files: FileList | null } }) => f.set(Array.from(e.target.files ?? []))} />
        <span className="field__drop-text">{files.length ? files.map((x) => x.name).join(", ") : `Drop files or tap to choose${maxMb ? ` (max ${maxMb} MB)` : ""}`}</span>
      </span>
    </Shell>
  );
}

export function SignatureField({ name, label, help, errorText, required, height = 160, className, ...rest }: Base & { height?: number } & Rest) {
  const f = useField(name, { label, required, errorText }, "");
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const pos = (e: { clientX: number; clientY: number }) => { const r = canvas.current!.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * canvas.current!.width, ((e.clientY - r.top) / r.height) * canvas.current!.height] as const; };
  const ctx = () => { const c = canvas.current!.getContext("2d")!; c.lineWidth = 2.4; c.lineCap = "round"; c.lineJoin = "round"; c.strokeStyle = getComputedStyle(canvas.current!).color || "#111"; return c; };
  const down = (e: { clientX: number; clientY: number; preventDefault(): void }) => { if (f.inert) return; e.preventDefault(); drawing.current = true; const [x, y] = pos(e); const c = ctx(); c.beginPath(); c.moveTo(x, y); };
  const move = (e: { clientX: number; clientY: number }) => { if (!drawing.current) return; const [x, y] = pos(e); const c = ctx(); c.lineTo(x, y); c.stroke(); };
  const up = () => { if (!drawing.current) return; drawing.current = false; f.set(canvas.current!.toDataURL("image/png")); };
  const clear = () => { const c = canvas.current!; c.getContext("2d")!.clearRect(0, 0, c.width, c.height); f.set(""); };
  return (
    <Shell group label={label} help={help} error={f.error} required={required} className={className} rest={rest}>
      <span className="field__sign">
        <canvas ref={canvas} width={720} height={Math.max(60, height) * 2} style={{ height }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerLeave={up} aria-label={label || "Signature"} />
        {!f.inert && <button type="button" className="field__sign-clear" onClick={clear}>Clear</button>}
      </span>
    </Shell>
  );
}
