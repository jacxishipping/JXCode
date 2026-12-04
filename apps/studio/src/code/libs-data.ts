/**
 * v1.2h: stand-ins for React Hook Form (+ @hookform/resolvers/zod and a zod subset), Redux (redux, @reduxjs/toolkit,
 * react-redux) and Recharts, so imported apps that keep forms, stores and charts in code still run in the studio.
 * Recharts draws real SVG (axes, grid, lines, areas, bars, pies, tooltip, legend) with Recharts' class names. The export
 * keeps the real packages.
 */
type R = typeof import("react");
type P = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

/* ================================================================ paths */
const segs = (path: string) => path.replace(/\[(\d+)\]/g, ".$1").split(".").filter(Boolean);
export function getPath(o: unknown, path: string): unknown { let cur = o; for (const s of segs(path)) { if (cur === null || cur === undefined) return undefined; cur = (cur as P)[s]; } return cur; }
export function setPath(o: P, path: string, v: unknown): P {
  const parts = segs(path);
  const root: P = Array.isArray(o) ? [...o] : { ...o };
  let cur: P = root;
  parts.forEach((s, i) => {
    if (i === parts.length - 1) { cur[s] = v; return; }
    const nxt = cur[s];
    cur[s] = Array.isArray(nxt) ? [...nxt] : nxt && typeof nxt === "object" ? { ...nxt } : /^\d+$/.test(parts[i + 1]!) ? [] : {};
    cur = cur[s];
  });
  return root;
}
const clone = <T,>(v: T): T => (v === undefined ? v : JSON.parse(JSON.stringify(v)));

/* ================================================================ zod (subset) */
type Issue = { path: (string | number)[]; message: string; code: string };
class ZodError extends Error { issues: Issue[]; constructor(issues: Issue[]) { super(issues.map((i) => i.message).join("; ")); this.issues = issues; } get errors() { return this.issues; } flatten() { const fieldErrors: Record<string, string[]> = {}; const formErrors: string[] = []; for (const i of this.issues) { if (!i.path.length) formErrors.push(i.message); else (fieldErrors[String(i.path[0])] ??= []).push(i.message); } return { fieldErrors, formErrors }; } format() { const out: P = { _errors: [] }; for (const i of this.issues) { let cur = out; for (const p of i.path) cur = cur[p] ??= { _errors: [] }; cur._errors.push(i.message); } return out; } }
type Check = (v: unknown, path: (string | number)[], issues: Issue[]) => unknown;
class ZType {
  checks: Check[] = []; opt = false; nul = false; def: unknown = undefined; hasDef = false; kind: string; inner?: unknown;
  constructor(kind: string, inner?: unknown) { this.kind = kind; this.inner = inner; }
  protected copy(): this { const c = Object.create(Object.getPrototypeOf(this)) as this; Object.assign(c, this); c.checks = [...this.checks]; return c; }
  protected add(f: Check): this { const c = this.copy(); c.checks.push(f); return c; }
  protected base(v: unknown, _path: (string | number)[], _issues: Issue[]): unknown { return v; }
  _run(v: unknown, path: (string | number)[], issues: Issue[]): unknown {
    if (v === undefined && this.hasDef) v = typeof this.def === "function" ? (this.def as () => unknown)() : clone(this.def);
    if (v === undefined) { if (this.opt) return undefined; issues.push({ path, message: "Required", code: "invalid_type" }); return v; }
    if (v === null) { if (this.nul) return null; issues.push({ path, message: "Expected value, received null", code: "invalid_type" }); return v; }
    const before = issues.length;
    let out = this.base(v, path, issues);
    if (issues.length > before) return out;
    for (const c of this.checks) { const r = c(out, path, issues); if (issues.length > before) return out; if (r !== undefined) out = r; }
    return out;
  }
  safeParse(v: unknown) { const issues: Issue[] = []; const data = this._run(v, [], issues); return issues.length ? { success: false as const, error: new ZodError(issues) } : { success: true as const, data }; }
  async safeParseAsync(v: unknown) { return this.safeParse(v); }
  parse(v: unknown) { const r = this.safeParse(v); if (!r.success) throw r.error; return r.data; }
  async parseAsync(v: unknown) { return this.parse(v); }
  optional() { const c = this.copy(); c.opt = true; return c; }
  nullable() { const c = this.copy(); c.nul = true; return c; }
  nullish() { const c = this.copy(); c.opt = true; c.nul = true; return c; }
  default(d: unknown) { const c = this.copy(); c.def = d; c.hasDef = true; return c; }
  catch(d: unknown) { return this.default(d); }
  describe() { return this; }
  refine(fn: (v: unknown) => unknown, msg?: string | { message?: string; path?: (string | number)[] }) { const m = typeof msg === "string" ? msg : msg?.message ?? "Invalid input"; const p = typeof msg === "object" ? msg?.path : undefined; return this.add((v, path, issues) => { if (!fn(v)) issues.push({ path: p ? [...path, ...p] : path, message: m, code: "custom" }); }); }
  superRefine(fn: (v: unknown, ctx: { addIssue: (i: Partial<Issue>) => void }) => void) { return this.add((v, path, issues) => { fn(v, { addIssue: (i) => issues.push({ path: [...path, ...(i.path ?? [])], message: i.message ?? "Invalid input", code: "custom" }) }); }); }
  transform(fn: (v: unknown) => unknown) { return this.add((v) => fn(v)); }
  pipe(next: ZType) { return this.add((v, path, issues) => next._run(v, path, issues)); }
  or(other: ZType) { return z.union([this, other]); }
  and(other: ZType) { return this.add((v, path, issues) => other._run(v, path, issues)); }
  array() { return z.array(this); }
}
const msgOf = (m: unknown, d: string) => (typeof m === "string" ? m : (m as { message?: string })?.message ?? d);
class ZString extends ZType {
  coerce = false;
  protected base(v: unknown, path: (string | number)[], issues: Issue[]) { if (this.coerce) return String(v); if (typeof v !== "string") issues.push({ path, message: `Expected string, received ${typeof v}`, code: "invalid_type" }); return v; }
  min(n: number, m?: unknown) { return this.add((v, p, i) => { if (String(v).length < n) i.push({ path: p, message: msgOf(m, `String must contain at least ${n} character(s)`), code: "too_small" }); }); }
  max(n: number, m?: unknown) { return this.add((v, p, i) => { if (String(v).length > n) i.push({ path: p, message: msgOf(m, `String must contain at most ${n} character(s)`), code: "too_big" }); }); }
  length(n: number, m?: unknown) { return this.add((v, p, i) => { if (String(v).length !== n) i.push({ path: p, message: msgOf(m, `String must contain exactly ${n} character(s)`), code: "invalid_string" }); }); }
  nonempty(m?: unknown) { return this.min(1, m ?? "Required"); }
  email(m?: unknown) { return this.regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, m ?? "Invalid email"); }
  url(m?: unknown) { return this.add((v, p, i) => { try { new URL(String(v)); } catch { i.push({ path: p, message: msgOf(m, "Invalid url"), code: "invalid_string" }); } }); }
  uuid(m?: unknown) { return this.regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, m ?? "Invalid uuid"); }
  regex(re: RegExp, m?: unknown) { return this.add((v, p, i) => { if (!re.test(String(v))) i.push({ path: p, message: msgOf(m, "Invalid"), code: "invalid_string" }); }); }
  startsWith(s: string, m?: unknown) { return this.add((v, p, i) => { if (!String(v).startsWith(s)) i.push({ path: p, message: msgOf(m, `Invalid input: must start with "${s}"`), code: "invalid_string" }); }); }
  endsWith(s: string, m?: unknown) { return this.add((v, p, i) => { if (!String(v).endsWith(s)) i.push({ path: p, message: msgOf(m, `Invalid input: must end with "${s}"`), code: "invalid_string" }); }); }
  includes(s: string, m?: unknown) { return this.add((v, p, i) => { if (!String(v).includes(s)) i.push({ path: p, message: msgOf(m, `Invalid input: must include "${s}"`), code: "invalid_string" }); }); }
  trim() { return this.add((v) => String(v).trim()); }
  toLowerCase() { return this.add((v) => String(v).toLowerCase()); }
  toUpperCase() { return this.add((v) => String(v).toUpperCase()); }
  datetime() { return this; } date() { return this; } cuid() { return this; } ip() { return this; } emoji() { return this; }
}
class ZNumber extends ZType {
  coerce = false;
  protected base(v: unknown, path: (string | number)[], issues: Issue[]) { const n = this.coerce ? Number(v) : v; if (typeof n !== "number" || Number.isNaN(n)) issues.push({ path, message: `Expected number, received ${Number.isNaN(n) ? "nan" : typeof v}`, code: "invalid_type" }); return n; }
  min(n: number, m?: unknown) { return this.add((v, p, i) => { if (Number(v) < n) i.push({ path: p, message: msgOf(m, `Number must be greater than or equal to ${n}`), code: "too_small" }); }); }
  gte(n: number, m?: unknown) { return this.min(n, m); }
  max(n: number, m?: unknown) { return this.add((v, p, i) => { if (Number(v) > n) i.push({ path: p, message: msgOf(m, `Number must be less than or equal to ${n}`), code: "too_big" }); }); }
  lte(n: number, m?: unknown) { return this.max(n, m); }
  gt(n: number, m?: unknown) { return this.add((v, p, i) => { if (!(Number(v) > n)) i.push({ path: p, message: msgOf(m, `Number must be greater than ${n}`), code: "too_small" }); }); }
  lt(n: number, m?: unknown) { return this.add((v, p, i) => { if (!(Number(v) < n)) i.push({ path: p, message: msgOf(m, `Number must be less than ${n}`), code: "too_big" }); }); }
  int(m?: unknown) { return this.add((v, p, i) => { if (!Number.isInteger(v)) i.push({ path: p, message: msgOf(m, "Expected integer, received float"), code: "invalid_type" }); }); }
  positive(m?: unknown) { return this.gt(0, m); } nonnegative(m?: unknown) { return this.min(0, m); } negative(m?: unknown) { return this.lt(0, m); }
  finite() { return this; } multipleOf(n: number, m?: unknown) { return this.add((v, p, i) => { if (Number(v) % n !== 0) i.push({ path: p, message: msgOf(m, `Number must be a multiple of ${n}`), code: "not_multiple_of" }); }); }
}
class ZBool extends ZType { coerce = false; protected base(v: unknown, path: (string | number)[], issues: Issue[]) { if (this.coerce) return !!v; if (typeof v !== "boolean") issues.push({ path, message: `Expected boolean, received ${typeof v}`, code: "invalid_type" }); return v; } }
class ZDate extends ZType { coerce = false; protected base(v: unknown, path: (string | number)[], issues: Issue[]) { const d = this.coerce || typeof v === "string" ? new Date(v as string) : v; if (!(d instanceof Date) || Number.isNaN(d.getTime())) issues.push({ path, message: "Invalid date", code: "invalid_date" }); return d; } min() { return this; } max() { return this; } }
class ZObject extends ZType {
  shape: Record<string, ZType>; mode: "strip" | "passthrough" | "strict" = "strip";
  constructor(shape: Record<string, ZType>) { super("object"); this.shape = shape; }
  protected base(v: unknown, path: (string | number)[], issues: Issue[]) {
    if (typeof v !== "object" || v === null || Array.isArray(v)) { issues.push({ path, message: `Expected object, received ${Array.isArray(v) ? "array" : typeof v}`, code: "invalid_type" }); return v; }
    const out: P = this.mode === "passthrough" ? { ...(v as P) } : {};
    for (const [k, t] of Object.entries(this.shape)) { const r = t._run((v as P)[k], [...path, k], issues); if (r !== undefined) out[k] = r; }
    return out;
  }
  extend(more: Record<string, ZType>) { return new ZObject({ ...this.shape, ...more }); }
  merge(o: ZObject) { return new ZObject({ ...this.shape, ...o.shape }); }
  pick(keys: Record<string, true>) { return new ZObject(Object.fromEntries(Object.entries(this.shape).filter(([k]) => keys[k]))); }
  omit(keys: Record<string, true>) { return new ZObject(Object.fromEntries(Object.entries(this.shape).filter(([k]) => !keys[k]))); }
  partial() { return new ZObject(Object.fromEntries(Object.entries(this.shape).map(([k, t]) => [k, t.optional()]))); }
  required() { return new ZObject(Object.fromEntries(Object.entries(this.shape).map(([k, t]) => { const c = Object.assign(Object.create(Object.getPrototypeOf(t)), t) as ZType; c.opt = false; return [k, c]; }))); }
  passthrough() { const c = this.copy(); c.mode = "passthrough"; return c; }
  strict() { const c = this.copy(); c.mode = "strict"; return c; }
  strip() { return this; }
  keyof() { return z.enum(Object.keys(this.shape) as [string, ...string[]]); }
}
class ZArray extends ZType {
  constructor(public item: ZType) { super("array"); }
  protected base(v: unknown, path: (string | number)[], issues: Issue[]) { if (!Array.isArray(v)) { issues.push({ path, message: `Expected array, received ${typeof v}`, code: "invalid_type" }); return v; } return v.map((x, i) => this.item._run(x, [...path, i], issues)); }
  min(n: number, m?: unknown) { return this.add((v, p, i) => { if ((v as unknown[]).length < n) i.push({ path: p, message: msgOf(m, `Array must contain at least ${n} element(s)`), code: "too_small" }); }); }
  max(n: number, m?: unknown) { return this.add((v, p, i) => { if ((v as unknown[]).length > n) i.push({ path: p, message: msgOf(m, `Array must contain at most ${n} element(s)`), code: "too_big" }); }); }
  nonempty(m?: unknown) { return this.min(1, m); }
  length(n: number, m?: unknown) { return this.add((v, p, i) => { if ((v as unknown[]).length !== n) i.push({ path: p, message: msgOf(m, `Array must contain exactly ${n} element(s)`), code: "invalid_type" }); }); }
}
class ZEnum extends ZType {
  constructor(public values: unknown[]) { super("enum"); }
  protected base(v: unknown, path: (string | number)[], issues: Issue[]) { if (!this.values.includes(v)) issues.push({ path, message: `Invalid enum value. Expected ${this.values.map((x) => `'${String(x)}'`).join(" | ")}, received '${String(v)}'`, code: "invalid_enum_value" }); return v; }
  get options() { return this.values; } get enum() { return Object.fromEntries(this.values.map((x) => [String(x), x])); }
}
class ZUnion extends ZType {
  constructor(public options: ZType[]) { super("union"); }
  protected base(v: unknown, path: (string | number)[], issues: Issue[]) { for (const o of this.options) { const tmp: Issue[] = []; const r = o._run(v, path, tmp); if (!tmp.length) return r; } issues.push({ path, message: "Invalid input", code: "invalid_union" }); return v; }
}
class ZAny extends ZType { protected base(v: unknown) { return v; } }
class ZRecord extends ZType { constructor(public val: ZType) { super("record"); } protected base(v: unknown, path: (string | number)[], issues: Issue[]) { if (typeof v !== "object" || v === null) { issues.push({ path, message: "Expected object", code: "invalid_type" }); return v; } return Object.fromEntries(Object.entries(v as P).map(([k, x]) => [k, this.val._run(x, [...path, k], issues)])); } }
const coerce = <T extends { coerce: boolean }>(t: T) => { t.coerce = true; return t; };
export const z: P = {
  string: () => new ZString("string"), number: () => new ZNumber("number"), boolean: () => new ZBool("boolean"), date: () => new ZDate("date"), bigint: () => new ZNumber("bigint"),
  object: (shape: Record<string, ZType>) => new ZObject(shape), array: (t: ZType) => new ZArray(t), enum: (vals: unknown[]) => new ZEnum(vals), nativeEnum: (e: P) => new ZEnum(Object.values(e)),
  literal: (v: unknown) => new ZEnum([v]), union: (opts: ZType[]) => new ZUnion(opts), discriminatedUnion: (_k: string, opts: ZType[]) => new ZUnion(opts), any: () => new ZAny("any"), unknown: () => new ZAny("unknown"),
  record: (a: ZType, b?: ZType) => new ZRecord(b ?? a), optional: (t: ZType) => t.optional(), nullable: (t: ZType) => t.nullable(), null: () => new ZEnum([null]).nullable(), undefined: () => new ZAny("undefined").optional(),
  coerce: { string: () => coerce(new ZString("string")), number: () => coerce(new ZNumber("number")), boolean: () => coerce(new ZBool("boolean")), date: () => coerce(new ZDate("date")) },
  preprocess: (fn: (v: unknown) => unknown, t: ZType) => Object.assign(Object.create(Object.getPrototypeOf(t)), t, { _run(v: unknown, p: (string | number)[], i: Issue[]) { return ZType.prototype._run.call(t, fn(v), p, i); } }),
  ZodError, ZodType: ZType, ZodObject: ZObject, ZodString: ZString, ZodNumber: ZNumber, NEVER: undefined,
};
z.z = z;

/* ================================================================ React Hook Form */
type Rules = P;
interface FieldErr { type: string; message?: string; ref?: unknown }
function ruleValue(r: unknown): [unknown, string | undefined] { if (r && typeof r === "object" && !(r instanceof RegExp) && "value" in (r as P)) return [(r as P).value, (r as P).message]; return [r, typeof r === "string" ? r : undefined]; }
async function validateRules(v: unknown, rules: Rules | undefined, all: P): Promise<FieldErr | null> {
  if (!rules) return null;
  const empty = v === undefined || v === null || v === "" || v === false || (Array.isArray(v) && !v.length);
  if (rules.required) { const [on, m] = ruleValue(rules.required); if (on && empty) return { type: "required", message: m ?? "" }; }
  if (!empty) {
    for (const k of ["min", "max"]) if (rules[k] !== undefined) { const [lim, m] = ruleValue(rules[k]); const n = Number(v); if (k === "min" ? n < Number(lim) : n > Number(lim)) return { type: k, message: m ?? "" }; }
    for (const k of ["minLength", "maxLength"]) if (rules[k] !== undefined) { const [lim, m] = ruleValue(rules[k]); const len = String(v).length; if (k === "minLength" ? len < Number(lim) : len > Number(lim)) return { type: k, message: m ?? "" }; }
    if (rules.pattern) { const [re, m] = ruleValue(rules.pattern); if (re instanceof RegExp && !re.test(String(v))) return { type: "pattern", message: m ?? "" }; }
  }
  if (rules.validate) {
    const fns = typeof rules.validate === "function" ? { validate: rules.validate } : rules.validate;
    for (const [type, fn] of Object.entries(fns as P)) { const r = await (fn as (x: unknown, a: P) => unknown)(v, all); if (r === false || typeof r === "string") return { type, message: typeof r === "string" ? r : "" }; }
  }
  return null;
}
function formKit(React: R) {
  const h = React.createElement;
  const Ctx = React.createContext<P | null>(null);
  function useForm(opts: P = {}) {
    const ref = React.useRef<P | null>(null);
    const [, tick] = React.useState(0);
    if (!ref.current) {
      const defaults = typeof opts.defaultValues === "function" ? {} : clone(opts.defaultValues ?? {});
      const s: P = { values: clone(defaults), defaults, fields: new Map<string, { el?: HTMLInputElement | null; rules?: Rules }>(), errors: {}, touched: {}, dirty: {}, submitted: false, submitCount: 0, submitting: false, success: false, watchAll: false, watched: new Set<string>(), subs: new Set<() => void>() };
      const render = () => { tick((n) => n + 1); s.subs.forEach((f: () => void) => f()); };
      const fieldValue = (el: HTMLInputElement, opt: Rules | undefined) => { if (el.type === "checkbox") { const boxes = el.form ? Array.from(el.form.querySelectorAll<HTMLInputElement>(`input[type=checkbox][name="${el.name}"]`)) : [el]; return boxes.length > 1 ? boxes.filter((b) => b.checked).map((b) => b.value) : el.checked; } if (el.type === "radio") return el.checked ? el.value : getPath(s.values, el.name); if (el.type === "file") return el.files; let v: unknown = el.value; if (opt?.valueAsNumber) v = el.value === "" ? NaN : Number(el.value); else if (opt?.valueAsDate) v = el.value ? new Date(el.value) : null; if (opt?.setValueAs) v = opt.setValueAs(v); return v; };
      const mode = opts.mode ?? "onSubmit", reMode = opts.reValidateMode ?? "onChange";
      const runResolver = async (names?: string[]) => {
        if (!opts.resolver) return null;
        const r = await opts.resolver(s.values, opts.context, { names, fields: {}, shouldUseNativeValidation: false });
        return r.errors ?? {};
      };
      const validateField = async (name: string) => {
        if (opts.resolver) { const errs = await runResolver([name]); const e2 = getPath(errs, name) as FieldErr | undefined; s.errors = e2 ? setPath(s.errors, name, e2) : setPath(s.errors, name, undefined); clean(); return !e2; }
        const f = s.fields.get(name);
        const err = await validateRules(getPath(s.values, name), f?.rules, s.values);
        s.errors = setPath(s.errors, name, err ? { ...err, ref: f?.el } : undefined); clean();
        return !err;
      };
      const clean = () => { const strip = (o: P): P | undefined => { if (!o || typeof o !== "object") return o; const out: P = Array.isArray(o) ? [] : {}; let any = false; for (const [k, v] of Object.entries(o)) { if (v === undefined) continue; const c = v && typeof v === "object" && !("type" in v) ? strip(v) : v; if (c !== undefined) { out[k] = c; any = true; } } return any ? out : undefined; }; s.errors = strip(s.errors) ?? {}; };
      const validateAll = async () => {
        if (opts.resolver) { s.errors = (await runResolver()) ?? {}; return !Object.keys(s.errors).length; }
        let ok = true; s.errors = {};
        for (const [name, f] of s.fields as Map<string, { el?: HTMLInputElement | null; rules?: Rules }>) { const err = await validateRules(getPath(s.values, name), f.rules, s.values); if (err) { ok = false; s.errors = setPath(s.errors, name, { ...err, ref: f.el }); } }
        return ok;
      };
      const setValue = (name: string, v: unknown, o: P = {}) => {
        s.values = setPath(s.values, name, v);
        const f = s.fields.get(name);
        if (f?.el) { if (f.el.type === "checkbox") f.el.checked = !!v; else if (f.el.type !== "radio" && f.el.type !== "file") f.el.value = v === undefined || v === null ? "" : String(v); }
        if (o.shouldDirty) s.dirty = setPath(s.dirty, name, true);
        if (o.shouldTouch) s.touched = setPath(s.touched, name, true);
        if (o.shouldValidate) void validateField(name).then(render); else render();
      };
      const register = (name: string, rules?: Rules) => {
        const f = s.fields.get(name) ?? {};
        f.rules = rules; s.fields.set(name, f);
        if (getPath(s.values, name) === undefined && getPath(s.defaults, name) === undefined && rules?.value !== undefined) s.values = setPath(s.values, name, rules.value);
        const after = (kind: "change" | "blur") => { const m = s.submitted ? reMode : mode; if (m === "all" || (kind === "change" && m === "onChange") || (kind === "blur" && (m === "onBlur" || m === "onTouched")) || (kind === "change" && m === "onTouched" && getPath(s.touched, name))) void validateField(name).then(render); else if (s.watchAll || s.watched.has(name) || kind === "blur") render(); else s.subs.forEach((fn: () => void) => fn()); };
        return {
          name, required: rules?.required ? true : undefined, disabled: rules?.disabled, min: ruleValue(rules?.min)[0], max: ruleValue(rules?.max)[0], minLength: ruleValue(rules?.minLength)[0], maxLength: ruleValue(rules?.maxLength)[0],
          ref: (el: HTMLInputElement | null) => { f.el = el; if (!el) return; const v = getPath(s.values, name); if (el.type === "checkbox") { if (Array.isArray(v)) el.checked = v.includes(el.value); else if (v !== undefined) el.checked = !!v; } else if (el.type === "radio") el.checked = v !== undefined && String(v) === el.value; else if (el.type !== "file" && v !== undefined && v !== null && document.activeElement !== el) el.value = String(v); },
          onChange: async (ev: { target: HTMLInputElement; type?: string }) => { const v = fieldValue(ev.target, rules); s.values = setPath(s.values, name, v); s.dirty = setPath(s.dirty, name, JSON.stringify(v) !== JSON.stringify(getPath(s.defaults, name))); rules?.onChange?.(ev); after("change"); },
          onBlur: async (ev: unknown) => { s.touched = setPath(s.touched, name, true); rules?.onBlur?.(ev); after("blur"); },
        };
      };
      const watch = (name?: string | string[] | ((v: P, info: P) => void)) => {
        if (typeof name === "function") { const fn = () => name(s.values, {}); s.subs.add(fn); return { unsubscribe: () => s.subs.delete(fn) }; }
        if (name === undefined) { s.watchAll = true; return s.values; }
        if (Array.isArray(name)) { name.forEach((n) => s.watched.add(n)); return name.map((n) => getPath(s.values, n) ?? getPath(s.defaults, n)); }
        s.watched.add(name); return getPath(s.values, name) ?? getPath(s.defaults, name);
      };
      const handleSubmit = (onValid: (v: P, e?: unknown) => unknown, onInvalid?: (errs: P, e?: unknown) => unknown) => async (ev?: { preventDefault?: () => void; persist?: () => void }) => {
        ev?.preventDefault?.();
        s.submitting = true; s.submitted = true; s.submitCount++; render();
        let ok = false;
        try { ok = await validateAll(); if (ok) { await onValid(clone(s.values), ev); s.success = true; } else { s.success = false; await onInvalid?.(s.errors, ev); const first = Object.values(s.errors)[0] as FieldErr | undefined; (first?.ref as HTMLElement | undefined)?.focus?.(); } }
        finally { s.submitting = false; render(); }
      };
      const reset = (vals?: P, o: P = {}) => { const next = vals !== undefined ? clone(vals) : clone(s.defaults); if (!o.keepDefaultValues && vals !== undefined) s.defaults = clone(next); s.values = next; if (!o.keepErrors) s.errors = {}; s.touched = {}; s.dirty = {}; s.submitted = false; s.success = false; if (!o.keepSubmitCount) s.submitCount = 0; for (const [name, f] of s.fields as Map<string, { el?: HTMLInputElement | null }>) if (f.el) { const v = getPath(next, name); if (f.el.type === "checkbox") f.el.checked = Array.isArray(v) ? v.includes(f.el.value) : !!v; else if (f.el.type === "radio") f.el.checked = String(v) === f.el.value; else if (f.el.type !== "file") f.el.value = v === undefined || v === null ? "" : String(v); } render(); };
      const control: P = { _s: s, register, setValue, render, validateField, getValues: (n?: string) => (n ? getPath(s.values, n) : s.values), _defaults: () => s.defaults, _mode: () => (s.submitted ? reMode : mode) };
      s.api = {
        register, handleSubmit, watch, setValue, reset, control,
        getValues: (n?: string | string[]) => (n === undefined ? clone(s.values) : Array.isArray(n) ? n.map((x) => getPath(s.values, x)) : getPath(s.values, n)),
        setError: (name: string, err: FieldErr, o: P = {}) => { s.errors = setPath(s.errors, name, err); render(); if (o.shouldFocus) (s.fields.get(name)?.el as HTMLElement | undefined)?.focus?.(); },
        clearErrors: (name?: string | string[]) => { if (name === undefined) s.errors = {}; else for (const n of [name].flat()) s.errors = setPath(s.errors, n, undefined); clean(); render(); },
        trigger: async (name?: string | string[]) => { let ok: boolean; if (name === undefined) ok = await validateAll(); else { ok = true; for (const n of [name].flat()) ok = (await validateField(n)) && ok; } render(); return ok; },
        setFocus: (name: string) => (s.fields.get(name)?.el as HTMLElement | undefined)?.focus?.(), unregister: (name: string) => { s.fields.delete(name); s.values = setPath(s.values, name, undefined); },
        resetField: (name: string) => setValue(name, getPath(s.defaults, name)), getFieldState: (name: string) => ({ invalid: !!getPath(s.errors, name), isDirty: !!getPath(s.dirty, name), isTouched: !!getPath(s.touched, name), error: getPath(s.errors, name) }),
      };
      if (typeof opts.defaultValues === "function") void Promise.resolve(opts.defaultValues()).then((d: P) => reset(d));
      ref.current = s;
    }
    const s = ref.current;
    React.useEffect(() => { if (opts.values) s.api.reset(opts.values, { keepDefaultValues: false }); }, [JSON.stringify(opts.values ?? null)]); // eslint-disable-line
    const formState = { errors: s.errors, isSubmitting: s.submitting, isSubmitted: s.submitted, isSubmitSuccessful: s.success, submitCount: s.submitCount, touchedFields: s.touched, dirtyFields: s.dirty, isDirty: JSON.stringify(s.values) !== JSON.stringify(s.defaults), isValid: !Object.keys(s.errors).length, isLoading: false, isValidating: false, defaultValues: s.defaults, disabled: !!opts.disabled };
    s.formState = formState;
    s.api.control._formState = formState;
    return { ...s.api, formState };
  }
  const useCtl = (control?: P) => { const c = control ?? (React.useContext(Ctx) as P | null)?.control; const [, tick] = React.useState(0); React.useEffect(() => { if (!c) return; const f = () => tick((n) => n + 1); c._s.subs.add(f); return () => { c._s.subs.delete(f); }; }, [c]); return c; };
  function useController({ name, control, rules, defaultValue }: P) {
    const c = useCtl(control);
    if (!c) throw new Error("useController needs a control (useForm) or a FormProvider");
    const s = c._s;
    if (getPath(s.values, name) === undefined && defaultValue !== undefined) s.values = setPath(s.values, name, defaultValue);
    const f = s.fields.get(name) ?? {}; f.rules = rules; s.fields.set(name, f);
    const value = getPath(s.values, name);
    return {
      field: { name, value: value ?? "", onChange: (ev: unknown) => { const t = (ev as { target?: HTMLInputElement })?.target; const v = t && typeof t === "object" && "value" in t ? (t.type === "checkbox" ? t.checked : t.value) : ev; s.values = setPath(s.values, name, v); s.dirty = setPath(s.dirty, name, true); const m = c._mode(); if (m === "onChange" || m === "all") void c.validateField(name).then(c.render); else c.render(); }, onBlur: () => { s.touched = setPath(s.touched, name, true); const m = c._mode(); if (m === "onBlur" || m === "onTouched" || m === "all") void c.validateField(name).then(c.render); else c.render(); }, ref: (el: HTMLInputElement | null) => { f.el = el; }, disabled: rules?.disabled },
      fieldState: { invalid: !!getPath(s.errors, name), isTouched: !!getPath(s.touched, name), isDirty: !!getPath(s.dirty, name), error: getPath(s.errors, name) },
      formState: s.formState ?? { errors: s.errors },
    };
  }
  function Controller(p: P) { const r = useController(p); return p.render(r); }
  function useFieldArray({ control, name, keyName = "id" }: P) {
    const c = useCtl(control);
    const s = c._s;
    const ids = React.useRef<string[]>([]);
    const list = (getPath(s.values, name) as unknown[] | undefined) ?? [];
    while (ids.current.length < list.length) ids.current.push(Math.random().toString(36).slice(2, 10));
    ids.current.length = list.length;
    const set = (next: unknown[], idsNext: string[]) => { ids.current = idsNext; s.values = setPath(s.values, name, next); c.render(); };
    const nid = () => Math.random().toString(36).slice(2, 10);
    return {
      fields: list.map((x, i) => ({ ...(x as P), [keyName]: ids.current[i] })),
      append: (v: unknown) => { const add = [v].flat(); set([...list, ...add], [...ids.current, ...add.map(nid)]); },
      prepend: (v: unknown) => { const add = [v].flat(); set([...add, ...list], [...add.map(nid), ...ids.current]); },
      insert: (i: number, v: unknown) => { const add = [v].flat(); set([...list.slice(0, i), ...add, ...list.slice(i)], [...ids.current.slice(0, i), ...add.map(nid), ...ids.current.slice(i)]); },
      remove: (i?: number | number[]) => { if (i === undefined) { set([], []); return; } const drop = new Set([i].flat()); set(list.filter((_x, j) => !drop.has(j)), ids.current.filter((_x, j) => !drop.has(j))); },
      update: (i: number, v: unknown) => { const next = [...list]; next[i] = v; set(next, [...ids.current]); },
      move: (a: number, b: number) => { const next = [...list], ni = [...ids.current]; next.splice(b, 0, next.splice(a, 1)[0]); ni.splice(b, 0, ni.splice(a, 1)[0]!); set(next, ni); },
      swap: (a: number, b: number) => { const next = [...list], ni = [...ids.current]; [next[a], next[b]] = [next[b], next[a]]; [ni[a], ni[b]] = [ni[b]!, ni[a]!]; set(next, ni); },
      replace: (v: unknown[]) => set([...v], v.map(nid)),
    };
  }
  function useWatch({ control, name, defaultValue }: P = {}) { const c = useCtl(control); const v = name === undefined ? c._s.values : Array.isArray(name) ? name.map((n: string) => getPath(c._s.values, n)) : getPath(c._s.values, name); return v ?? defaultValue; }
  function useFormState({ control }: P = {}) { const c = useCtl(control); return c._formState ?? { errors: c._s.errors }; }
  function FormProvider({ children, ...methods }: P) { return h(Ctx.Provider, { value: methods }, children); }
  const useFormContext = () => React.useContext(Ctx) as P;
  return { useForm, useController, Controller, useFieldArray, useWatch, useFormState, FormProvider, useFormContext, get: getPath, set: setPath, appendErrors: () => ({}) };
}
export function zodResolver(schema: P) {
  return async (values: P) => {
    const r = await (schema.safeParseAsync ?? schema.safeParse).call(schema, values);
    if (r.success) return { values: r.data, errors: {} };
    let errors: P = {};
    for (const i of (r.error.issues ?? r.error.errors ?? []) as Issue[]) { const path = i.path.join("."); if (!getPath(errors, path)) errors = setPath(errors, path, { type: i.code, message: i.message }); }
    return { values: {}, errors };
  };
}

/* ================================================================ Redux */
type Reducer = (s: unknown, a: P) => unknown;
const INIT = { type: "@@redux/INIT" };
let lastStore: P | null = null;
const slices = new Map<string, Reducer>();
let autoStore: P | null = null;
const fallbackStore = (): P | null => { if (lastStore) return lastStore; if (!slices.size) return null; if (!autoStore) autoStore = createStore(combineReducers(Object.fromEntries(slices)), undefined, applyMiddleware(thunk as never)); return autoStore; };
export function createStore(reducer: Reducer, pre?: unknown, enhancer?: (cs: typeof createStore) => typeof createStore): P {
  if (typeof pre === "function" && enhancer === undefined) { enhancer = pre as never; pre = undefined; }
  if (enhancer) return (enhancer(createStore) as unknown as (r: Reducer, p: unknown) => P)(reducer, pre);
  let state = pre, cur = reducer;
  const subs = new Set<() => void>();
  const dispatch = (a: P) => { if (typeof a === "function") throw new Error("Actions must be plain objects. Use middleware (thunk) for functions"); state = cur(state, a); subs.forEach((f) => f()); return a; };
  dispatch(INIT);
  return lastStore = { dispatch, getState: () => state, subscribe: (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; }, replaceReducer: (r: Reducer) => { cur = r; dispatch(INIT); } };
}
export const compose = (...fns: ((x: unknown) => unknown)[]) => (fns.length ? fns.reduce((a, b) => (...args: unknown[]) => a((b as (...x: unknown[]) => unknown)(...args))) : (x: unknown) => x);
export function applyMiddleware(...mws: ((api: P) => (next: (a: P) => unknown) => (a: P) => unknown)[]) {
  return (cs: typeof createStore) => (reducer: Reducer, pre?: unknown) => {
    const store = cs(reducer, pre);
    let dispatch: (a: P) => unknown = () => { throw new Error("Dispatching while constructing middleware"); };
    const api = { getState: store.getState, dispatch: (a: P) => dispatch(a) };
    dispatch = (compose(...(mws.map((m) => m(api)) as never[])) as (d: unknown) => (a: P) => unknown)(store.dispatch);
    return lastStore = { ...store, dispatch };
  };
}
export function combineReducers(map: Record<string, Reducer>): Reducer { return (s, a) => { const prev = (s ?? {}) as P; const next: P = {}; let changed = false; for (const [k, r] of Object.entries(map)) { next[k] = r(prev[k], a); if (next[k] !== prev[k]) changed = true; } return changed || Object.keys(prev).length !== Object.keys(next).length ? next : prev; }; }
const thunk = (api: P) => (next: (a: P) => unknown) => (a: P) => (typeof a === "function" ? (a as (d: unknown, g: unknown, x?: unknown) => unknown)(api.dispatch, api.getState, undefined) : next(a));
/** Immer-lite: reducers mutate a copy; returning a value replaces it. */
const produce = (s: unknown, fn: (d: unknown, a?: P) => unknown, a?: P) => { const draft = s === undefined ? s : clone(s); const r = fn(draft, a); return r === undefined ? draft : r; };
export function createAction(type: string, prepare?: (...a: unknown[]) => P) { const ac = (...args: unknown[]) => (prepare ? { type, ...prepare(...args) } : { type, payload: args[0] }); return Object.assign(ac, { type, toString: () => type, match: (a: P) => a?.type === type }); }
function builderFor(): { cases: Map<string, Reducer>; matchers: [(a: P) => boolean, Reducer][]; def?: Reducer; api: P } { const b = { cases: new Map<string, Reducer>(), matchers: [] as [(a: P) => boolean, Reducer][], def: undefined as Reducer | undefined, api: {} as P }; b.api = { addCase: (t: string | { type: string }, r: Reducer) => { b.cases.set(typeof t === "string" ? t : t.type, r); return b.api; }, addMatcher: (m: (a: P) => boolean, r: Reducer) => { b.matchers.push([m, r]); return b.api; }, addDefaultCase: (r: Reducer) => { b.def = r; return b.api; } }; return b; }
function runBuilder(b: ReturnType<typeof builderFor>, s: unknown, a: P) { let out = s; const c = b.cases.get(a.type); if (c) out = produce(out, c as never, a); for (const [m, r] of b.matchers) if (m(a)) out = produce(out, r as never, a); if (!c && !b.matchers.some(([m]) => m(a)) && b.def) out = produce(out, b.def as never, a); return out; }
export function createReducer(initial: unknown, build: ((b: P) => void) | Record<string, Reducer>): Reducer { const b = builderFor(); if (typeof build === "function") build(b.api); else for (const [k, r] of Object.entries(build)) b.cases.set(k, r); const init = typeof initial === "function" ? (initial as () => unknown)() : initial; return (s = init, a) => runBuilder(b, s, a); }
export function createSlice(o: P) {
  const init = typeof o.initialState === "function" ? o.initialState() : o.initialState;
  const actions: P = {}, caseReducers: P = {};
  const reducers = typeof o.reducers === "function" ? o.reducers({ reducer: (r: Reducer) => r, preparedReducer: (prepare: unknown, reducer: Reducer) => ({ prepare, reducer }), asyncThunk: () => () => {} }) : o.reducers ?? {};
  for (const [k, r] of Object.entries(reducers as P)) { const type = `${o.name}/${k}`; const fn = typeof r === "function" ? r : r.reducer; actions[k] = createAction(type, typeof r === "object" ? r.prepare : undefined); caseReducers[type] = fn; }
  const b = builderFor();
  if (typeof o.extraReducers === "function") o.extraReducers(b.api); else if (o.extraReducers) for (const [k, r] of Object.entries(o.extraReducers as P)) b.cases.set(k, r);
  const reducer = (s = init, a: P) => { const own = caseReducers[a.type]; const after = own ? produce(s, own, a) : s; return runBuilder(b, after, a); };
  const selectors: P = {}; for (const [k, f] of Object.entries((o.selectors ?? {}) as P)) selectors[k] = (root: P, ...rest: unknown[]) => f(root[o.reducerPath ?? o.name], ...rest);
  slices.set(o.reducerPath ?? o.name, reducer as Reducer); if (autoStore && lastStore === autoStore) autoStore.replaceReducer(combineReducers(Object.fromEntries(slices)));
  return { name: o.name, reducer, actions, caseReducers, selectors, getInitialState: () => init, reducerPath: o.reducerPath ?? o.name, selectSlice: (root: P) => root[o.name] };
}
export function createAsyncThunk(type: string, payloadCreator: (arg: unknown, api: P) => unknown) {
  const pending = createAction(`${type}/pending`, (_p: unknown, requestId?: unknown, arg?: unknown) => ({ payload: undefined, meta: { requestId, arg, requestStatus: "pending" } }));
  const fulfilled = createAction(`${type}/fulfilled`, (payload: unknown, requestId?: unknown, arg?: unknown) => ({ payload, meta: { requestId, arg, requestStatus: "fulfilled" } }));
  const rejected = createAction(`${type}/rejected`, (error: unknown, requestId?: unknown, arg?: unknown, payload?: unknown) => ({ payload, error: { message: (error as Error)?.message ?? String(error) }, meta: { requestId, arg, requestStatus: "rejected", rejectedWithValue: payload !== undefined } }));
  const creator = (arg: unknown) => (dispatch: (a: P) => unknown, getState: () => unknown) => {
    const id = Math.random().toString(36).slice(2);
    dispatch(pending(undefined, id, arg));
    let rejectedValue: unknown;
    const api = { dispatch, getState, requestId: id, signal: new AbortController().signal, rejectWithValue: (v: unknown) => { rejectedValue = v; return { __rejected: true, v }; }, fulfillWithValue: (v: unknown) => v, extra: undefined };
    const p = (async () => { try { const r = await payloadCreator(arg, api); if (r && (r as P).__rejected) { const a = rejected(new Error("Rejected"), id, arg, rejectedValue); dispatch(a); return a; } const a = fulfilled(r, id, arg); dispatch(a); return a; } catch (e) { const a = rejected(e, id, arg); dispatch(a); return a; } })();
    return Object.assign(p, { unwrap: async () => { const a = await p as P; if (a.type.endsWith("/rejected")) throw a.payload ?? a.error; return a.payload; }, abort: () => {}, requestId: id, arg });
  };
  return Object.assign(creator, { pending, fulfilled, rejected, typePrefix: type });
}
export function configureStore(o: P) {
  const reducer = typeof o.reducer === "function" ? o.reducer : combineReducers(o.reducer);
  const def = [thunk];
  const mws = typeof o.middleware === "function" ? o.middleware(() => Object.assign([...def], { concat: (...m: unknown[]) => [...def, ...m.flat()], prepend: (...m: unknown[]) => [...m.flat(), ...def] })) : o.middleware ?? def;
  return createStore(reducer, o.preloadedState, applyMiddleware(...(mws as never[])));
}
export function createSelector(...args: unknown[]) {
  const fns = (Array.isArray(args[0]) ? [...(args[0] as unknown[]), args[1]] : args).filter((f) => typeof f === "function") as ((...a: unknown[]) => unknown)[];
  const result = fns.pop()!;
  let lastIn: unknown[] | null = null, last: unknown;
  return (...a: unknown[]) => { const ins = fns.map((f) => f(...a)); if (lastIn && ins.length === lastIn.length && ins.every((x, i) => x === lastIn![i])) return last; lastIn = ins; last = result(...ins); return last; };
}
const toolkit: P = { configureStore, createSlice, createAction, createReducer, createAsyncThunk, createSelector, createDraftSafeSelector: createSelector, combineReducers, combineSlices: (...slices: P[]) => combineReducers(Object.fromEntries(slices.map((s) => [s.reducerPath ?? s.name, s.reducer]))), compose, applyMiddleware, createStore, nanoid: (n = 21) => Array.from({ length: n }, () => "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-"[Math.floor(Math.random() * 64)]).join(""), current: (x: unknown) => x, original: (x: unknown) => x, isAnyOf: (...m: { match: (a: P) => boolean }[]) => (a: P) => m.some((x) => x.match(a)), isAllOf: (...m: { match: (a: P) => boolean }[]) => (a: P) => m.every((x) => x.match(a)), isFulfilled: (a: P) => /\/fulfilled$/.test(a?.type), isPending: (a: P) => /\/pending$/.test(a?.type), isRejected: (a: P) => /\/rejected$/.test(a?.type), createListenerMiddleware: () => ({ middleware: () => (next: (a: P) => unknown) => next, startListening: () => () => {} }), createEntityAdapter, bindActionCreators, legacy_createStore: createStore, produce };
function bindActionCreators(ac: P | ((...a: unknown[]) => P), dispatch: (a: P) => unknown) { if (typeof ac === "function") return (...a: unknown[]) => dispatch(ac(...a)); return Object.fromEntries(Object.entries(ac).map(([k, f]) => [k, (...a: unknown[]) => dispatch((f as (...x: unknown[]) => P)(...a))])); }
function createEntityAdapter(o: P = {}) {
  const idOf = (e: P) => (o.selectId ? o.selectId(e) : e.id);
  const sort = (s: P) => { if (o.sortComparer) s.ids.sort((a: string, b: string) => o.sortComparer(s.entities[a], s.entities[b])); };
  const op = (f: (s: P, a: any) => void) => (s: P, a: unknown) => { const v = a && typeof a === "object" && "type" in (a as P) ? (a as P).payload : a; f(s, v); sort(s); return s; };
  const addOne = (s: P, e: P) => { const id = idOf(e); if (!(id in s.entities)) s.ids.push(id); s.entities[id] = e; };
  return { getInitialState: (extra: P = {}) => ({ ids: [], entities: {}, ...extra }), addOne: op(addOne), addMany: op((s, l) => (l as P[]).forEach((e) => addOne(s, e))), setAll: op((s, l) => { s.ids = []; s.entities = {}; (l as P[]).forEach((e) => addOne(s, e)); }), setOne: op(addOne), upsertOne: op((s, e) => { const id = idOf(e as P); s.entities[id] = { ...(s.entities[id] ?? {}), ...(e as P) }; if (!s.ids.includes(id)) s.ids.push(id); }), updateOne: op((s, u) => { const { id, changes } = u as P; if (s.entities[id]) s.entities[id] = { ...s.entities[id], ...changes }; }), removeOne: op((s, id) => { s.ids = s.ids.filter((x: unknown) => x !== id); delete s.entities[id as string]; }), removeAll: op((s) => { s.ids = []; s.entities = {}; }), getSelectors: (sel: (r: P) => P = (x) => x) => ({ selectAll: (r: P) => sel(r).ids.map((id: string) => sel(r).entities[id]), selectById: (r: P, id: string) => sel(r).entities[id], selectIds: (r: P) => sel(r).ids, selectTotal: (r: P) => sel(r).ids.length, selectEntities: (r: P) => sel(r).entities }) };
}
function reduxReact(React: R) {
  const h = React.createElement;
  const Ctx = React.createContext<P | null>(null);
  const useStore = () => { const s = React.useContext(Ctx) ?? fallbackStore(); if (!s) throw new Error("could not find react-redux context value; please ensure the component is wrapped in a <Provider>"); return s; };
  function useSelector(sel: (s: unknown) => unknown, eq: (a: unknown, b: unknown) => boolean = Object.is) {
    const store = useStore();
    const cache = React.useRef<{ state: unknown; val: unknown } | null>(null);
    const get = () => { const st = store.getState(); if (cache.current && cache.current.state === st) return cache.current.val; const v = sel(st); if (cache.current && eq(cache.current.val, v)) { cache.current = { state: st, val: cache.current.val }; return cache.current.val; } cache.current = { state: st, val: v }; return v; };
    return React.useSyncExternalStore(store.subscribe, get, get);
  }
  const shallowEqual = (a: unknown, b: unknown) => { if (Object.is(a, b)) return true; if (!a || !b || typeof a !== "object" || typeof b !== "object") return false; const ka = Object.keys(a as P), kb = Object.keys(b as P); return ka.length === kb.length && ka.every((k) => Object.is((a as P)[k], (b as P)[k])); };
  function Provider({ store, children }: P) { return h(Ctx.Provider, { value: store }, children); }
  const connect = (mapState?: (s: unknown, own: P) => P, mapDispatch?: P | ((d: unknown, own: P) => P)) => (Comp: unknown) => function Connected(own: P) {
    const store = useStore();
    const st2 = useSelector((s) => (mapState ? mapState(s, own) : {}), shallowEqual) as P;
    const d = typeof mapDispatch === "function" ? mapDispatch(store.dispatch, own) : mapDispatch ? bindActionCreators(mapDispatch, store.dispatch) : { dispatch: store.dispatch };
    return h(Comp as never, { ...own, ...st2, ...(d as P) });
  };
  return { Provider, useSelector, useDispatch: () => useStore().dispatch, useStore, connect, shallowEqual, ReactReduxContext: Ctx, batch: (f: () => void) => f() };
}

/* ================================================================ Recharts */
const PALETTE = ["#3182bd", "#8884d8", "#82ca9d", "#ffc658", "#ff7300", "#a4de6c", "#d0ed57", "#8dd1e1"];
function nice(max: number, min = 0, count = 5): number[] {
  if (max === min) max = min + 1;
  const span = max - min, raw = span / (count - 1), mag = Math.pow(10, Math.floor(Math.log10(raw))), step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const lo = Math.floor(min / step) * step, hi = Math.ceil(max / step) * step;
  const out: number[] = []; for (let v = lo; v <= hi + step / 2; v += step) out.push(Number(v.toFixed(10)));
  return out;
}
function smooth(pts: [number, number][]): string {
  if (pts.length < 3) return pts.map((p, i) => `${i ? "L" : "M"}${p[0]},${p[1]}`).join("");
  let d = `M${pts[0]![0]},${pts[0]![1]}`;
  for (let i = 0; i < pts.length - 1; i++) { const p0 = pts[i - 1] ?? pts[i]!, p1 = pts[i]!, p2 = pts[i + 1]!, p3 = pts[i + 2] ?? p2; const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6], c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6]; d += `C${c1[0]},${c1[1]},${c2[0]},${c2[1]},${p2[0]},${p2[1]}`; }
  return d;
}
function chartKit(React: R) {
  const h = React.createElement;
  const mark = (name: string) => Object.assign(function Part() { return null; }, { displayName: name, __rc: name });
  const XAxis = mark("XAxis"), YAxis = mark("YAxis"), CartesianGrid = mark("CartesianGrid"), Tooltip = mark("Tooltip"), Legend = mark("Legend"), Line = mark("Line"), Bar = mark("Bar"), Area = mark("Area"), Pie = mark("Pie"), Cell = mark("Cell"), ReferenceLine = mark("ReferenceLine"), Brush = mark("Brush"), LabelList = mark("LabelList"), Scatter = mark("Scatter"), Radar = mark("Radar"), PolarGrid = mark("PolarGrid"), PolarAngleAxis = mark("PolarAngleAxis"), PolarRadiusAxis = mark("PolarRadiusAxis"), Label = mark("Label");
  const flat = (kids: unknown): { type: P; props: P }[] => { const out: { type: P; props: P }[] = []; React.Children.forEach(kids as never, (c: unknown) => { if (!React.isValidElement(c)) return; const el = c as unknown as { type: P; props: P }; if (el.type === React.Fragment) out.push(...flat(el.props.children)); else out.push(el); }); return out; };
  const kind = (el: { type: P }) => el.type?.__rc ?? el.type?.displayName ?? "";
  const val = (row: P, key: unknown) => (typeof key === "function" ? (key as (r: P) => unknown)(row) : row?.[key as string]);
  function ResponsiveContainer({ width = "100%", height = "100%", minHeight, aspect, children, className, style }: P) {
    const ref = React.useRef<HTMLDivElement | null>(null);
    const [size, setSize] = React.useState({ w: 0, h: 0 });
    React.useLayoutEffect(() => { const el = ref.current; if (!el) return; const measure = () => { const w = el.clientWidth, hh = aspect ? el.clientWidth / aspect : el.clientHeight; setSize((s) => (s.w === w && s.h === hh ? s : { w, h: hh })); }; measure(); const RO = (el.ownerDocument.defaultView as unknown as { ResizeObserver?: typeof ResizeObserver })?.ResizeObserver; if (!RO) return; const ro = new RO(measure); ro.observe(el); return () => ro.disconnect(); }, [aspect]);
    const child = React.Children.only(children as never) as unknown as { props: P };
    return h("div", { ref, className: ["recharts-responsive-container", className].filter(Boolean).join(" "), style: { width, height: aspect ? undefined : height, minHeight, ...style } }, size.w > 0 ? React.cloneElement(child as never, { width: size.w, height: size.h || Number(height) || 300 }) : null);
  }
  const cartesian = (name: string, def: string) => function Chart({ data = [], width = 400, height = 300, margin, layout = "horizontal", children, className, style, barGap = 4, barCategoryGap = "10%", stackOffset: _so, syncId: _s, onClick }: P) {
    const m = { top: 5, right: 5, bottom: 5, left: 5, ...(margin ?? {}) };
    const parts = flat(children);
    const xa = parts.find((p) => kind(p) === "XAxis")?.props, ya = parts.find((p) => kind(p) === "YAxis")?.props;
    const series = parts.filter((p) => /^(Line|Bar|Area|Scatter)$/.test(kind(p)));
    const vertical = layout === "vertical";
    const catKey = vertical ? ya?.dataKey : xa?.dataKey;
    const axisW = ya && !ya.hide ? (ya.width ?? 60) : 0, axisH = xa && !xa.hide ? (xa.height ?? 30) : 0;
    const legend = parts.find((p) => kind(p) === "Legend");
    const legendH = legend ? 28 : 0;
    const plot = { x: m.left + (vertical ? 0 : axisW), y: m.top, w: Math.max(10, width - m.left - m.right - (vertical ? 0 : axisW)), h: Math.max(10, height - m.top - m.bottom - axisH - legendH) };
    if (vertical) { plot.x = m.left + axisW; plot.w = Math.max(10, width - m.left - m.right - axisW); }
    // Values (stacks add up).
    const stacks = new Map<string, number[]>();
    const tops: number[][] = series.map((s) => data.map((row: P, i: number) => { const v = Number(val(row, s.props.dataKey)) || 0; if (s.props.stackId !== undefined) { const k = String(s.props.stackId); const acc = stacks.get(k) ?? data.map(() => 0); acc[i] += v; stacks.set(k, acc); return acc[i]!; } return v; }));
    const all = tops.flat();
    const valueAxis = vertical ? xa : ya;
    const dom = valueAxis?.domain;
    const lo = Array.isArray(dom) && typeof dom[0] === "number" ? dom[0] : Math.min(0, ...all), hiRaw = Array.isArray(dom) && typeof dom[1] === "number" ? dom[1] : Math.max(...all, 0);
    const ticks = nice(hiRaw, lo, valueAxis?.tickCount ?? 5);
    const vMin = ticks[0]!, vMax = ticks[ticks.length - 1]!;
    const n = Math.max(1, data.length);
    const isBar = series.some((s) => kind(s) === "Bar");
    const band = (vertical ? plot.h : plot.w) / (isBar || def === "bar" ? n : Math.max(1, n - 1));
    const catPos = (i: number) => (isBar || def === "bar" ? band * i + band / 2 : n === 1 ? (vertical ? plot.h : plot.w) / 2 : band * i);
    const vPos = (v: number) => (vertical ? plot.x + ((v - vMin) / (vMax - vMin || 1)) * plot.w : plot.y + plot.h - ((v - vMin) / (vMax - vMin || 1)) * plot.h);
    const at = (i: number, v: number): [number, number] => (vertical ? [vPos(v), plot.y + catPos(i)] : [plot.x + catPos(i), vPos(v)]);
    const [hover, setHover] = React.useState<number | null>(null);
    const out: unknown[] = [];
    const grid = parts.find((p) => kind(p) === "CartesianGrid")?.props;
    if (grid) {
      const lines: unknown[] = [];
      if (grid.horizontal !== false) ticks.forEach((t, i) => { const y = vertical ? null : vPos(t); if (y !== null) lines.push(h("line", { key: `h${i}`, x1: plot.x, x2: plot.x + plot.w, y1: y, y2: y, stroke: grid.stroke ?? "#ccc", strokeDasharray: grid.strokeDasharray })); });
      if (grid.vertical !== false) (vertical ? ticks.map((t) => vPos(t)) : data.map((_r: P, i: number) => plot.x + catPos(i))).forEach((x: number, i: number) => lines.push(h("line", { key: `v${i}`, x1: x, x2: x, y1: plot.y, y2: plot.y + plot.h, stroke: grid.stroke ?? "#ccc", strokeDasharray: grid.strokeDasharray })));
      out.push(h("g", { key: "grid", className: "recharts-cartesian-grid" }, ...(lines as never[])));
    }
    const fmt = (axis: P | undefined, v: unknown, i: number) => (axis?.tickFormatter ? axis.tickFormatter(v, i) : typeof v === "number" ? String(Number(v.toFixed(2))) : String(v ?? ""));
    const catAxis = vertical ? ya : xa;
    const catTicks = data.map((row: P, i: number) => ({ i, label: catKey !== undefined ? val(row, catKey) : i }));
    const every = Math.max(1, Math.ceil(catTicks.length / Math.max(1, Math.floor((vertical ? plot.h : plot.w) / 48))));
    const tickStyle = { fontSize: 12, fill: "#666" };
    if (xa && !xa.hide) out.push(h("g", { key: "xa", className: "recharts-layer recharts-cartesian-axis recharts-xAxis xAxis" }, h("line", { x1: plot.x, x2: plot.x + plot.w, y1: plot.y + plot.h, y2: plot.y + plot.h, stroke: "#666", className: "recharts-cartesian-axis-line" }), ...(vertical ? ticks.map((t, i) => h("text", { key: i, x: vPos(t), y: plot.y + plot.h + 18, textAnchor: "middle", ...tickStyle, className: "recharts-cartesian-axis-tick-value" }, fmt(xa, t, i))) : catTicks.filter((t: { i: number }) => t.i % (xa.interval === 0 ? 1 : every) === 0).map((t: { i: number; label: unknown }) => h("text", { key: t.i, x: plot.x + catPos(t.i), y: plot.y + plot.h + 18, textAnchor: "middle", ...tickStyle, className: "recharts-cartesian-axis-tick-value" }, fmt(xa, t.label, t.i))))));
    if (ya && !ya.hide) out.push(h("g", { key: "ya", className: "recharts-layer recharts-cartesian-axis recharts-yAxis yAxis" }, h("line", { x1: plot.x, x2: plot.x, y1: plot.y, y2: plot.y + plot.h, stroke: "#666", className: "recharts-cartesian-axis-line" }), ...(vertical ? catTicks.map((t: { i: number; label: unknown }) => h("text", { key: t.i, x: plot.x - 8, y: plot.y + catPos(t.i) + 4, textAnchor: "end", ...tickStyle }, fmt(ya, t.label, t.i))) : ticks.map((t, i) => h("text", { key: i, x: plot.x - 8, y: vPos(t) + 4, textAnchor: "end", ...tickStyle, className: "recharts-cartesian-axis-tick-value" }, fmt(ya, t, i))))));
    void catAxis;
    // Series.
    const bars = series.filter((s) => kind(s) === "Bar");
    const groups = [...new Set(bars.map((b, i) => (b.props.stackId !== undefined ? `s${b.props.stackId}` : `b${i}`)))];
    const gapPct = typeof barCategoryGap === "string" && barCategoryGap.endsWith("%") ? parseFloat(barCategoryGap) / 100 : Number(barCategoryGap) / (band || 1);
    const inner = band * (1 - 2 * gapPct);
    const bw = groups.length ? Math.max(1, (inner - barGap * (groups.length - 1)) / groups.length) : 0;
    series.forEach((s, si) => {
      const k = kind(s), p = s.props;
      const color = p.stroke ?? p.fill ?? PALETTE[si % PALETTE.length]!;
      const vals = tops[si]!;
      const base = p.stackId !== undefined ? vals.map((v, i) => v - (Number(val(data[i], p.dataKey)) || 0)) : vals.map(() => Math.max(vMin, 0));
      if (p.hide) return;
      if (k === "Line" || k === "Area") {
        const pts = vals.map((v, i) => at(i, v));
        const d = p.type === "monotone" || p.type === "natural" || p.type === "basis" ? smooth(pts) : pts.map((q, i) => `${i ? "L" : "M"}${q[0]},${q[1]}`).join("");
        if (k === "Area") { const bpts = base.map((v, i) => at(i, v)).reverse(); const fill = p.fill ?? color; out.push(h("g", { key: `s${si}`, className: "recharts-layer recharts-area" }, h("path", { className: "recharts-curve recharts-area-area", d: `${d}L${bpts.map((q) => `${q[0]},${q[1]}`).join("L")}Z`, fill, fillOpacity: p.fillOpacity ?? 0.6, stroke: "none" }), h("path", { className: "recharts-curve recharts-area-curve", d, fill: "none", stroke: p.stroke ?? color, strokeWidth: p.strokeWidth ?? 1 }))); }
        else out.push(h("g", { key: `s${si}`, className: "recharts-layer recharts-line" }, h("path", { className: "recharts-curve recharts-line-curve", d, fill: "none", stroke: color, strokeWidth: p.strokeWidth ?? 1, strokeDasharray: p.strokeDasharray }), p.dot === false ? null : h("g", { className: "recharts-line-dots" }, ...pts.map((q, i) => h("circle", { key: i, className: "recharts-dot recharts-line-dot", cx: q[0], cy: q[1], r: (typeof p.dot === "object" ? p.dot.r : undefined) ?? 3, fill: "#fff", stroke: color, strokeWidth: p.strokeWidth ?? 1 }))), hover !== null && p.activeDot !== false ? h("circle", { className: "recharts-active-dot", cx: pts[hover]?.[0], cy: pts[hover]?.[1], r: 4, fill: color, stroke: "#fff", strokeWidth: 2 }) : null));
      } else if (k === "Bar") {
        const gi = groups.indexOf(p.stackId !== undefined ? `s${p.stackId}` : `b${bars.indexOf(s)}`);
        const cells = flat(p.children).filter((c) => kind(c) === "Cell");
        const r = p.radius;
        out.push(h("g", { key: `s${si}`, className: "recharts-layer recharts-bar" }, h("g", { className: "recharts-bar-rectangles" }, ...vals.map((v, i) => {
          const off = band * i + band * gapPct + gi * (bw + barGap);
          const a = vPos(v), b0 = vPos(base[i]!);
          const fill = cells[i]?.props.fill ?? p.fill ?? PALETTE[si % PALETTE.length];
          const rect = vertical ? { x: Math.min(a, b0), y: plot.y + off, width: Math.abs(a - b0), height: bw } : { x: plot.x + off, y: Math.min(a, b0), width: bw, height: Math.abs(a - b0) };
          const rad = Array.isArray(r) ? r[0] : r;
          return h("g", { key: i, className: "recharts-bar-rectangle" }, h("path", { className: "recharts-rectangle", fill, d: rad ? `M${rect.x},${rect.y + rect.height}V${rect.y + rad}Q${rect.x},${rect.y} ${rect.x + rad},${rect.y}H${rect.x + rect.width - rad}Q${rect.x + rect.width},${rect.y} ${rect.x + rect.width},${rect.y + rad}V${rect.y + rect.height}Z` : `M${rect.x},${rect.y}h${rect.width}v${rect.height}h${-rect.width}Z` }));
        }))));
      } else if (k === "Scatter") out.push(h("g", { key: `s${si}`, className: "recharts-layer recharts-scatter" }, ...vals.map((v, i) => { const q = at(i, v); return h("circle", { key: i, cx: q[0], cy: q[1], r: 4, fill: p.fill ?? color }); })));
    });
    for (const rl of parts.filter((p) => kind(p) === "ReferenceLine")) { const y = rl.props.y !== undefined ? vPos(Number(rl.props.y)) : null; if (y !== null) out.push(h("line", { key: `rl${y}`, className: "recharts-reference-line-line", x1: plot.x, x2: plot.x + plot.w, y1: y, y2: y, stroke: rl.props.stroke ?? "#ccc", strokeDasharray: rl.props.strokeDasharray })); }
    const tip = parts.find((p) => kind(p) === "Tooltip");
    const onMove = (ev: { clientX: number; clientY: number; currentTarget: Element }) => { const r = ev.currentTarget.getBoundingClientRect(); const pos = vertical ? ev.clientY - r.top - plot.y : ev.clientX - r.left - plot.x; const i = isBar || def === "bar" ? Math.floor(pos / band) : Math.round(pos / band); setHover(i >= 0 && i < data.length ? i : null); };
    const svg = h("svg", { className: "recharts-surface", width, height, viewBox: `0 0 ${width} ${height}`, style: { overflow: "visible" }, onMouseMove: tip || series.some((s) => kind(s) === "Line") ? onMove : undefined, onMouseLeave: () => setHover(null), onClick: onClick ? () => onClick(hover !== null ? { activeLabel: catKey !== undefined ? val(data[hover], catKey) : hover, activePayload: series.map((s) => ({ dataKey: s.props.dataKey, value: val(data[hover!], s.props.dataKey), payload: data[hover!] })), activeTooltipIndex: hover } : {}) : undefined }, ...(out as never[]));
    const label = hover !== null && catKey !== undefined ? val(data[hover], catKey) : hover;
    const tipBox = tip && hover !== null && data[hover] ? h("div", { className: "recharts-tooltip-wrapper", style: { position: "absolute", pointerEvents: "none", top: plot.y + 8, left: Math.min(width - 150, plot.x + catPos(hover) + 12), visibility: "visible" } }, tip.props.content && typeof tip.props.content === "function" ? tip.props.content({ active: true, label, payload: series.map((s, si) => ({ name: s.props.name ?? s.props.dataKey, dataKey: s.props.dataKey, value: val(data[hover], s.props.dataKey), color: s.props.stroke ?? s.props.fill ?? PALETTE[si % PALETTE.length], payload: data[hover] })) }) : React.isValidElement(tip.props.content) ? React.cloneElement(tip.props.content as never, { active: true, label, payload: series.map((s) => ({ name: s.props.name ?? s.props.dataKey, dataKey: s.props.dataKey, value: val(data[hover], s.props.dataKey), payload: data[hover] })) }) : h("div", { className: "recharts-default-tooltip", style: { margin: 0, padding: 10, backgroundColor: "#fff", border: "1px solid #ccc", whiteSpace: "nowrap", ...(tip.props.contentStyle ?? {}) } }, h("p", { className: "recharts-tooltip-label", style: { margin: 0, ...(tip.props.labelStyle ?? {}) } }, tip.props.labelFormatter ? tip.props.labelFormatter(label) : String(label ?? "")), h("ul", { className: "recharts-tooltip-item-list", style: { padding: 0, margin: 0 } }, ...series.map((s, si) => { const v = val(data[hover], s.props.dataKey); const shown = tip.props.formatter ? [tip.props.formatter(v, s.props.name ?? s.props.dataKey, { payload: data[hover] })].flat()[0] : v; return h("li", { key: si, className: "recharts-tooltip-item", style: { display: "block", paddingTop: 4, color: s.props.stroke ?? s.props.fill ?? PALETTE[si % PALETTE.length] } }, `${s.props.name ?? String(s.props.dataKey)} : ${String(shown)}`); })))) : null;
    const legendEl = legend ? h("div", { className: "recharts-legend-wrapper", style: { position: "absolute", width: width - 10, left: 5, bottom: 5, textAlign: "center" } }, h("ul", { className: "recharts-default-legend", style: { padding: 0, margin: 0, textAlign: "center" } }, ...series.map((s, si) => h("li", { key: si, className: `recharts-legend-item legend-item-${si}`, style: { display: "inline-block", marginRight: 10 } }, h("svg", { width: 14, height: 14, viewBox: "0 0 32 32", style: { display: "inline-block", verticalAlign: "middle", marginRight: 4 } }, h("path", { fill: s.props.stroke ?? s.props.fill ?? PALETTE[si % PALETTE.length], d: kind(s) === "Line" ? "M0,16h32" : "M0,4h32v24h-32z", stroke: s.props.stroke ?? s.props.fill ?? PALETTE[si % PALETTE.length], strokeWidth: 4 })), h("span", { className: "recharts-legend-item-text", style: { color: s.props.stroke ?? s.props.fill ?? PALETTE[si % PALETTE.length] } }, (legend.props.formatter ? legend.props.formatter(s.props.name ?? s.props.dataKey) : s.props.name ?? String(s.props.dataKey))))))) : null;
    return h("div", { className: ["recharts-wrapper", className].filter(Boolean).join(" "), style: { position: "relative", cursor: "default", width, height, ...style }, "data-chart": name }, svg, legendEl, tipBox);
  };
  function PieChart({ width = 400, height = 300, children, className, style, margin: _m }: P) {
    const parts = flat(children);
    const out: unknown[] = [];
    const [hover, setHover] = React.useState<{ pi: number; i: number } | null>(null);
    const pct = (v: unknown, of: number) => (typeof v === "string" && v.endsWith("%") ? (parseFloat(v) / 100) * of : Number(v));
    parts.filter((p) => kind(p) === "Pie").forEach((pie, pi) => {
      const p = pie.props;
      const data: P[] = p.data ?? [];
      const cx = p.cx !== undefined ? pct(p.cx, width) : width / 2, cy = p.cy !== undefined ? pct(p.cy, height) : height / 2;
      const maxR = Math.min(width, height) / 2;
      const outer = p.outerRadius !== undefined ? pct(p.outerRadius, maxR) : maxR * 0.8, innerR = p.innerRadius !== undefined ? pct(p.innerRadius, maxR) : 0;
      const total = data.reduce((a, r) => a + (Number(val(r, p.dataKey ?? "value")) || 0), 0) || 1;
      const start = ((p.startAngle ?? 0) * Math.PI) / 180, end = ((p.endAngle ?? 360) * Math.PI) / 180;
      const cells = flat(p.children).filter((c) => kind(c) === "Cell");
      let a0 = start;
      const pad = ((p.paddingAngle ?? 0) * Math.PI) / 180;
      const slices = data.map((r, i) => {
        const v = Number(val(r, p.dataKey ?? "value")) || 0;
        const a1 = a0 + ((end - start) * v) / total;
        const s0 = a0 + (i ? pad / 2 : 0), s1 = a1 - pad / 2;
        const pt = (rad: number, ang: number) => [cx + rad * Math.cos(-ang), cy + rad * Math.sin(-ang)];
        const big = s1 - s0 > Math.PI ? 1 : 0;
        const [x0, y0] = pt(outer, s0), [x1, y1] = pt(outer, s1);
        const d = innerR > 0 ? (() => { const [ix0, iy0] = pt(innerR, s1), [ix1, iy1] = pt(innerR, s0); return `M${x0},${y0}A${outer},${outer},0,${big},0,${x1},${y1}L${ix0},${iy0}A${innerR},${innerR},0,${big},1,${ix1},${iy1}Z`; })() : `M${cx},${cy}L${x0},${y0}A${outer},${outer},0,${big},0,${x1},${y1}Z`;
        const mid = (s0 + s1) / 2;
        const [lx, ly] = pt(outer + 18, mid);
        a0 = a1;
        const fill = cells[i]?.props.fill ?? r.fill ?? p.fill ?? PALETTE[i % PALETTE.length];
        return h("g", { key: i, className: "recharts-layer recharts-pie-sector", onMouseEnter: () => setHover({ pi, i }), onMouseLeave: () => setHover(null) }, h("path", { className: "recharts-sector", d, fill, stroke: p.stroke ?? "#fff" }), p.label ? h("text", { x: lx, y: ly, textAnchor: lx > cx ? "start" : "end", dominantBaseline: "central", fill, fontSize: 12, className: "recharts-pie-label-text" }, typeof p.label === "function" ? String((p.label as (a: P) => unknown)({ ...r, name: val(r, p.nameKey ?? "name"), value: v, percent: v / total }) ?? "") : String(v)) : null);
      });
      out.push(h("g", { key: `p${pi}`, className: "recharts-layer recharts-pie" }, ...(slices as never[])));
    });
    const tip = parts.find((p) => kind(p) === "Tooltip");
    const legend = parts.find((p) => kind(p) === "Legend");
    const firstPie = parts.find((p) => kind(p) === "Pie")?.props;
    const hp = hover ? parts.filter((p) => kind(p) === "Pie")[hover.pi]?.props : null;
    const hr = hp ? (hp.data ?? [])[hover!.i] : null;
    return h("div", { className: ["recharts-wrapper", className].filter(Boolean).join(" "), style: { position: "relative", width, height, ...style }, "data-chart": "PieChart" }, h("svg", { className: "recharts-surface", width, height, viewBox: `0 0 ${width} ${height}` }, ...(out as never[])),
      legend && firstPie ? h("div", { className: "recharts-legend-wrapper", style: { position: "absolute", bottom: 5, left: 5, width: width - 10, textAlign: "center" } }, h("ul", { className: "recharts-default-legend", style: { padding: 0, margin: 0 } }, ...(firstPie.data ?? []).map((r: P, i: number) => h("li", { key: i, className: "recharts-legend-item", style: { display: "inline-block", marginRight: 10 } }, h("span", { style: { display: "inline-block", width: 10, height: 10, marginRight: 4, background: flat(firstPie.children).filter((c) => kind(c) === "Cell")[i]?.props.fill ?? PALETTE[i % PALETTE.length] } }), h("span", { className: "recharts-legend-item-text" }, String(val(r, firstPie.nameKey ?? "name") ?? "")))))) : null,
      tip && hr ? h("div", { className: "recharts-tooltip-wrapper", style: { position: "absolute", top: 8, left: 8, pointerEvents: "none" } }, h("div", { className: "recharts-default-tooltip", style: { padding: 10, background: "#fff", border: "1px solid #ccc", whiteSpace: "nowrap" } }, `${String(val(hr, hp!.nameKey ?? "name") ?? "")} : ${String(val(hr, hp!.dataKey ?? "value"))}`)) : null);
  }
  const LineChart = cartesian("LineChart", "line"), BarChart = cartesian("BarChart", "bar"), AreaChart = cartesian("AreaChart", "area"), ComposedChart = cartesian("ComposedChart", "line"), ScatterChart = cartesian("ScatterChart", "line");
  const RadarChart = function RadarChart(p: P) { return h("div", { className: "recharts-wrapper", style: { width: p.width, height: p.height } }); };
  return { ResponsiveContainer, LineChart, BarChart, AreaChart, ComposedChart, ScatterChart, PieChart, RadarChart, RadialBarChart: RadarChart, XAxis, YAxis, ZAxis: mark("ZAxis"), CartesianGrid, Tooltip, Legend, Line, Bar, Area, Pie, Cell, ReferenceLine, ReferenceArea: mark("ReferenceArea"), ReferenceDot: mark("ReferenceDot"), Brush, LabelList, Label, Scatter, Radar, PolarGrid, PolarAngleAxis, PolarRadiusAxis, RadialBar: mark("RadialBar"), Funnel: mark("Funnel"), FunnelChart: RadarChart, Treemap: RadarChart, Sector: mark("Sector"), Rectangle: mark("Rectangle"), Dot: mark("Dot"), Text: (p: P) => h("text", p) };
}

const kits = new WeakMap<object, Map<string, unknown>>();
export const DATA_SPECS = /^(react-hook-form|@hookform\/resolvers(\/zod)?|zod|zod\/v4|redux|@reduxjs\/toolkit(\/query)?|react-redux|redux-thunk|recharts|immer)$/;
/** The stand-in for a form / store / chart package (null = none). */
export function dataShim(spec: string, React: R): unknown {
  let m = kits.get(React); if (!m) { m = new Map(); kits.set(React, m); }
  const once = (k: string, f: () => unknown) => { if (!m!.has(k)) m!.set(k, f()); return m!.get(k); };
  if (spec === "react-hook-form") return once("rhf", () => formKit(React));
  if (spec === "@hookform/resolvers/zod" || spec === "@hookform/resolvers") return { zodResolver };
  if (spec === "zod" || spec === "zod/v4") return { ...z, default: z };
  if (spec === "redux") return { createStore, legacy_createStore: createStore, combineReducers, applyMiddleware, compose, bindActionCreators };
  if (spec === "@reduxjs/toolkit" || spec === "@reduxjs/toolkit/query") return toolkit;
  if (spec === "redux-thunk") return { thunk, default: thunk };
  if (spec === "immer") return { produce: (s: unknown, f: (d: unknown) => unknown) => produce(s, f), default: (s: unknown, f: (d: unknown) => unknown) => produce(s, f), current: (x: unknown) => x, original: (x: unknown) => x, enableMapSet: () => {} };
  if (spec === "react-redux") return once("rr", () => reduxReact(React));
  if (spec === "recharts") return once("rc", () => chartKit(React));
  return null;
}
