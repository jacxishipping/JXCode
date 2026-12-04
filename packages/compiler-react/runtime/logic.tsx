import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { useFormValues } from "./forms";

/** Formulas, rules and action helpers. Shared by the builder canvas and exported apps. */

export type Scope = Record<string, unknown>;

// ---------------- formulas ----------------
// Numbers, 'text', true/false/null, references (count, state.count, item.price, event.name, field.email),
// + - * / %, == != < <= > >=, && || !, a ? b : c, and functions like upper(), round(), sum(), concat().

type Tok = { t: "num" | "str" | "id" | "op" | "(" | ")" | "," | "?" | ":" | "eof"; v: string };
type Ast =
  | { k: "lit"; v: unknown }
  | { k: "ref"; path: string }
  | { k: "un"; op: string; a: Ast }
  | { k: "bin"; op: string; a: Ast; b: Ast }
  | { k: "if"; c: Ast; a: Ast; b: Ast }
  | { k: "call"; fn: string; args: Ast[] };

function lex(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i]!;
    if (/\s/.test(c)) { i++; continue; }
    if (/[0-9]/.test(c) || (c === "." && /[0-9]/.test(src[i + 1] ?? ""))) {
      let j = i;
      while (j < src.length && /[0-9._]/.test(src[j]!)) j++;
      out.push({ t: "num", v: src.slice(i, j).replace(/_/g, "") });
      i = j; continue;
    }
    if (c === '"' || c === "'") {
      let j = i + 1, s = "";
      while (j < src.length && src[j] !== c) { if (src[j] === "\\") j++; s += src[j] ?? ""; j++; }
      if (j >= src.length) throw new Error("Text is missing its closing quote");
      out.push({ t: "str", v: s });
      i = j + 1; continue;
    }
    if (/[A-Za-z_$]/.test(c)) {
      let j = i;
      while (j < src.length && /[A-Za-z0-9_$.]/.test(src[j]!)) j++;
      out.push({ t: "id", v: src.slice(i, j) });
      i = j; continue;
    }
    const two = src.slice(i, i + 2);
    if (["==", "!=", "<=", ">=", "&&", "||"].includes(two)) { out.push({ t: "op", v: two }); i += 2; continue; }
    if (c === "=") { out.push({ t: "op", v: "==" }); i++; continue; }
    if ("+-*/%<>!".includes(c)) { out.push({ t: "op", v: c }); i++; continue; }
    if (c === "(" || c === ")" || c === "," || c === "?" || c === ":") { out.push({ t: c, v: c }); i++; continue; }
    throw new Error(`Unexpected "${c}"`);
  }
  out.push({ t: "eof", v: "" });
  return out;
}

const PREC: Record<string, number> = { "||": 1, "&&": 2, "==": 3, "!=": 3, "<": 4, "<=": 4, ">": 4, ">=": 4, "+": 5, "-": 5, "*": 6, "/": 6, "%": 6 };

export function parseFormula(src: string): Ast {
  const toks = lex(src);
  let i = 0;
  const peek = () => toks[i]!;
  const next = () => toks[i++]!;
  const expect = (t: Tok["t"], what: string) => { const x = next(); if (x.t !== t) throw new Error(`Expected ${what}`); return x; };
  const primary = (): Ast => {
    const x = next();
    if (x.t === "num") return { k: "lit", v: Number(x.v) };
    if (x.t === "str") return { k: "lit", v: x.v };
    if (x.t === "(") { const e = ternary(); expect(")", "\")\""); return e; }
    if (x.t === "id") {
      if (x.v === "true" || x.v === "false") return { k: "lit", v: x.v === "true" };
      if (x.v === "null") return { k: "lit", v: null };
      if (peek().t === "(") {
        next();
        const args: Ast[] = [];
        if (peek().t !== ")") { args.push(ternary()); while (peek().t === ",") { next(); args.push(ternary()); } }
        expect(")", "\")\"");
        const fn = x.v.toLowerCase();
        if (!FNS[fn]) throw new Error(`Unknown function ${x.v}()`);
        return { k: "call", fn, args };
      }
      return { k: "ref", path: x.v };
    }
    throw new Error(x.t === "eof" ? "The formula ends too early" : `Unexpected "${x.v}"`);
  };
  const unary = (): Ast => {
    const x = peek();
    if (x.t === "op" && (x.v === "-" || x.v === "!")) { next(); return { k: "un", op: x.v, a: unary() }; }
    return primary();
  };
  const binary = (min: number): Ast => {
    let left = unary();
    for (;;) {
      const x = peek();
      const p = x.t === "op" ? PREC[x.v] : undefined;
      if (p === undefined || p < min) return left;
      next();
      left = { k: "bin", op: x.v, a: left, b: binary(p + 1) };
    }
  };
  const ternary = (): Ast => {
    const c = binary(1);
    if (peek().t !== "?") return c;
    next();
    const a = ternary();
    expect(":", "\":\"");
    return { k: "if", c, a, b: ternary() };
  };
  const e = ternary();
  if (peek().t !== "eof") throw new Error(`Unexpected "${peek().v}"`);
  return e;
}

const num = (v: unknown) => (typeof v === "number" ? v : typeof v === "boolean" ? Number(v) : Number(v ?? 0) || 0);
const numeric = (v: unknown) => typeof v === "number" || (typeof v === "string" && v.trim() !== "" && !Number.isNaN(Number(v)));
export const text = (v: unknown): string => (v == null ? "" : Array.isArray(v) ? v.map(text).join(", ") : typeof v === "object" ? JSON.stringify(v) : String(v));
export const truthy = (v: unknown) => !(v === false || v == null || v === "" || v === 0 || v === "false" || (Array.isArray(v) && v.length === 0));
const isEmpty = (v: unknown) => v == null || v === "" || v === false || (Array.isArray(v) && v.length === 0);
const field = (x: unknown, f: unknown) => (f === undefined ? x : (x as Record<string, unknown> | null)?.[text(f)]);

const FNS: Record<string, (...a: unknown[]) => unknown> = {
  upper: (s) => text(s).toUpperCase(),
  lower: (s) => text(s).toLowerCase(),
  trim: (s) => text(s).trim(),
  len: (x) => (Array.isArray(x) ? x.length : text(x).length),
  count: (x) => (Array.isArray(x) ? x.length : isEmpty(x) ? 0 : 1),
  round: (n, d) => { const f = 10 ** num(d ?? 0); return Math.round(num(n) * f) / f; },
  floor: (n) => Math.floor(num(n)),
  ceil: (n) => Math.ceil(num(n)),
  abs: (n) => Math.abs(num(n)),
  min: (...a) => Math.min(...a.flat().map(num)),
  max: (...a) => Math.max(...a.flat().map(num)),
  sum: (list, f) => (Array.isArray(list) ? list.reduce<number>((t, x) => t + num(field(x, f)), 0) : num(list)),
  avg: (list, f) => (Array.isArray(list) && list.length ? list.reduce<number>((t, x) => t + num(field(x, f)), 0) / list.length : 0),
  concat: (...a) => a.map(text).join(""),
  join: (list, sep) => (Array.isArray(list) ? list.map(text).join(sep === undefined ? ", " : text(sep)) : text(list)),
  contains: (a, b) => (Array.isArray(a) ? a.map(text).includes(text(b)) : text(a).toLowerCase().includes(text(b).toLowerCase())),
  number: (x) => num(x),
  text: (x) => text(x),
  if: (c, a, b) => (truthy(c) ? a : b),
  default: (a, b) => (isEmpty(a) ? b : a),
  empty: (x) => isEmpty(x),
  now: () => new Date().toISOString(),
  today: () => new Date().toISOString().slice(0, 10),
  format: (n, d) => num(n).toLocaleString(undefined, { minimumFractionDigits: num(d ?? 0), maximumFractionDigits: num(d ?? 0) }),
  money: (n, cur) => num(n).toLocaleString(undefined, { style: "currency", currency: text(cur || "USD") }),
  random: (a, b) => (a === undefined ? Math.random() : Math.floor(num(a) + Math.random() * (num(b ?? a) - num(a) + 1))),
  // v0.9b: lists + objects
  first: (list) => (Array.isArray(list) ? list[0] : list),
  last: (list) => (Array.isArray(list) ? list[list.length - 1] : list),
  at: (list, i) => (Array.isArray(list) ? list[num(i) < 0 ? list.length + num(i) : num(i)] : undefined),
  pluck: (list, f) => (Array.isArray(list) ? list.map((x) => field(x, f)) : []),
  where: (list, f, v) => (Array.isArray(list) ? list.filter((x) => (v === undefined ? truthy(field(x, f)) : text(field(x, f)) === text(v))) : []),
  sortBy: (list, f, dir) => {
    if (!Array.isArray(list)) return [];
    const k = (x: unknown) => (f === undefined ? x : field(x, f));
    const out = [...list].sort((a, b) => { const x = k(a), y = k(b); return numeric(x) && numeric(y) ? num(x) - num(y) : text(x).localeCompare(text(y)); });
    return text(dir).toLowerCase() === "desc" ? out.reverse() : out;
  },
  slice: (x, a, b) => (Array.isArray(x) ? x.slice(num(a), b === undefined ? undefined : num(b)) : text(x).slice(num(a), b === undefined ? undefined : num(b))),
  reverse: (list) => (Array.isArray(list) ? [...list].reverse() : text(list).split("").reverse().join("")),
  unique: (list) => (Array.isArray(list) ? [...new Map(list.map((x) => [typeof x === "object" ? JSON.stringify(x) : x, x])).values()] : list),
  indexOf: (list, v) => (Array.isArray(list) ? list.map(text).indexOf(text(v)) : text(list).indexOf(text(v))),
  split: (s, sep) => text(s).split(sep === undefined ? "," : text(sep)).map((x) => x.trim()).filter((x) => x !== ""),
  replace: (s, a, b) => text(s).split(text(a)).join(text(b ?? "")),
  startsWith: (s, p) => text(s).startsWith(text(p)),
  endsWith: (s, p) => text(s).endsWith(text(p)),
  get: (o, k) => field(o, k),
  keys: (o) => (o && typeof o === "object" ? Object.keys(o) : []),
  json: (x) => JSON.stringify(x ?? null),
};
export const FORMULA_FUNCTIONS = Object.keys(FNS);
// Names are case-insensitive (sortBy = sortby): register the lowercase spelling of camelCase ones.
for (const k of FORMULA_FUNCTIONS) if (k !== k.toLowerCase()) FNS[k.toLowerCase()] = FNS[k]!;

/** a.b.c from the scope; a first segment that isn't a scope root reads from state ("count" = "state.count"). */
/**
 * screen.width / screen.height / screen.device ("phone" < 600 ≤ "tablet" < 1024 ≤ "desktop") for formulas + rules:
 * the window in exported apps, the device frame on the canvas (it sets __wrenScreen), the phone in native apps.
 */
export function screenScope(): { width: number; height: number; device: string } {
  const g = globalThis as { innerWidth?: number; innerHeight?: number; __wrenScreen?: { width: number; height: number } };
  const s = g.__wrenScreen ?? { width: g.innerWidth ?? 1280, height: g.innerHeight ?? 800 };
  return { width: s.width, height: s.height, device: s.width < 600 ? "phone" : s.width < 1024 ? "tablet" : "desktop" };
}

export function lookup(scope: Scope, path: string): unknown {
  const parts = path.split(".");
  let cur: unknown = parts[0]! in scope ? scope : parts[0] === "screen" ? { screen: screenScope() } : scope.state ?? {};
  for (const k of parts) { if (cur == null) return undefined; cur = (cur as Record<string, unknown>)[k]; }
  return cur;
}

function compare(op: string, l: unknown, r: unknown): boolean {
  if (numeric(l) && numeric(r)) {
    const a = num(l), b = num(r);
    return op === "==" ? a === b : op === "!=" ? a !== b : op === "<" ? a < b : op === "<=" ? a <= b : op === ">" ? a > b : a >= b;
  }
  const a = text(l), b = text(r);
  const c = a.localeCompare(b);
  return op === "==" ? a === b : op === "!=" ? a !== b : op === "<" ? c < 0 : op === "<=" ? c <= 0 : op === ">" ? c > 0 : c >= 0;
}

function run(a: Ast, s: Scope): unknown {
  switch (a.k) {
    case "lit": return a.v;
    case "ref": return lookup(s, a.path);
    case "un": { const v = run(a.a, s); return a.op === "!" ? !truthy(v) : -num(v); }
    case "if": return truthy(run(a.c, s)) ? run(a.a, s) : run(a.b, s);
    case "call": return FNS[a.fn]!(...a.args.map((x) => run(x, s)));
    case "bin": {
      if (a.op === "&&") return truthy(run(a.a, s)) && truthy(run(a.b, s));
      if (a.op === "||") return truthy(run(a.a, s)) || truthy(run(a.b, s));
      const l = run(a.a, s), r = run(a.b, s);
      switch (a.op) {
        case "+": return numeric(l) && numeric(r) ? num(l) + num(r) : text(l) + text(r);
        case "-": return num(l) - num(r);
        case "*": return num(l) * num(r);
        case "/": return num(r) === 0 ? 0 : num(l) / num(r);
        case "%": return num(r) === 0 ? 0 : num(l) % num(r);
        default: return compare(a.op, l, r);
      }
    }
  }
}

const cache = new Map<string, Ast>();
/** Evaluate a formula. Throws on syntax errors; see tryFormula for the forgiving version. */
export function formula(src: string, scope: Scope): unknown {
  let ast = cache.get(src);
  if (!ast) { ast = parseFormula(src); cache.set(src, ast); }
  return run(ast, scope);
}
export function tryFormula(src: string, scope: Scope): unknown {
  try { return formula(src, scope); } catch (e) { console.warn(`Formula "${src}": ${(e as Error).message}`); return undefined; }
}
/** null when the formula is fine, else a short reason. */
export function formulaError(src: string): string | null {
  try { parseFormula(src); return null; } catch (e) { return (e as Error).message; }
}
/** "Thanks {event.name}!" fills every {…} with its formula. */
export function fill(template: string, scope: Scope): string {
  return template.replace(/\{([^{}]+)\}/g, (_m, e: string) => text(tryFormula(e, scope)));
}

// ---------------- rules ----------------

export interface Rule { source: string; op: "is" | "isNot" | "contains" | "gt" | "lt" | "empty" | "notEmpty" | "isTrue" | "isFalse" | "formula"; value?: string }

export function checkRules(rules: Rule[] | undefined, scope: Scope, match: "all" | "any" = "all"): boolean {
  if (!rules?.length) return true;
  const one = (r: Rule): boolean => {
    if (r.op === "formula") return truthy(tryFormula(r.value || "false", scope));
    const v = lookup(scope, r.source);
    const want = r.value ?? "";
    switch (r.op) {
      case "is": return Array.isArray(v) ? v.map(text).includes(want) : text(v) === want;
      case "isNot": return Array.isArray(v) ? !v.map(text).includes(want) : text(v) !== want;
      case "contains": return Array.isArray(v) ? v.map(text).includes(want) : text(v).toLowerCase().includes(want.toLowerCase());
      case "gt": return num(v) > num(want);
      case "lt": return num(v) < num(want);
      case "empty": return isEmpty(v);
      case "notEmpty": return !isEmpty(v);
      case "isTrue": return truthy(v);
      case "isFalse": return !truthy(v);
    }
  };
  return match === "any" ? rules.some(one) : rules.every(one);
}

/** A/B test assignments (ab.<key> in rules + formulas): set by runtime/analytics before the first render, or by the builder's Preview. */
export const AB: Record<string, string> = {};

/** The signed-in member as rules + formulas see it: user.signedIn, user.role, user.email, user.name, user.id. */
export function userScope(u: object | null | undefined): Record<string, unknown> {
  return u ? { ...(u as Record<string, unknown>), signedIn: true } : { signedIn: false, id: "", email: "", name: "", role: "" };
}

/** Renders its children only while the rules pass. Form fields come from the nearest form. */
/** Render prop version of When: children get whether the rules pass (e.g. a button disabled while they do). */
export function Check({ rules, match, state, item, user, screen, children }: { rules: Rule[]; match?: "all" | "any"; state?: object; item?: object; user?: object | null; screen?: object; children: (pass: boolean) => ReactNode }) {
  const values = useFormValues();
  return <>{children(checkRules(rules, { state: state ?? {}, item: item ?? {}, field: values, user: userScope(user), ab: AB, ...(screen ? { screen } : {}) }, match))}</>;
}

export function When({ rules, match, state, item, user, screen, children }: { rules: Rule[]; match?: "all" | "any"; state?: object; item?: object; user?: object | null; screen?: object; children?: ReactNode }) {
  const values = useFormValues();
  return checkRules(rules, { state: state ?? {}, item: item ?? {}, field: values, user: userScope(user), ab: AB, ...(screen ? { screen } : {}) }, match) ? <>{children}</> : null;
}

// ---------------- action helpers ----------------

export const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, Math.max(0, ms)));

export function scrollToTarget(target: string, doc: Document = document) {
  const win = doc.defaultView ?? window;
  if (!target || target === "top") { win.scrollTo({ top: 0, behavior: "smooth" }); return; }
  doc.getElementById(target.replace(/^#/, ""))?.scrollIntoView({ behavior: "smooth", block: "start" });
}

/** a.b.0.c out of a JSON reply ("" = the whole reply). */
export function pick(data: unknown, path: string): unknown {
  if (!path) return data;
  return path.split(".").reduce<unknown>((o, k) => (o == null ? undefined : (o as Record<string, unknown>)[k]), data);
}

/** fetch + JSON (falls back to text). Throws on HTTP errors so the action can run its error steps. */
export async function request(method: string, url: string, body?: string, headers: Record<string, string> = {}): Promise<unknown> {
  const res = await fetch(url, { method, headers: body ? { "Content-Type": "application/json", ...headers } : headers, body: method === "GET" || method === "DELETE" ? undefined : body });
  const raw = await res.text();
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
  try { return JSON.parse(raw); } catch { return raw; }
}

/** Coerce a value for a typed state variable. */
export function asType(v: unknown, type: "number" | "string" | "boolean" | "list" | "object"): unknown {
  if (type === "number") return num(v);
  if (type === "boolean") return truthy(v);
  if (type === "list") return Array.isArray(v) ? v : v == null || v === "" ? [] : [v];
  if (type === "object") return v && typeof v === "object" && !Array.isArray(v) ? v : {};
  return text(v);
}

// ---------------- triggers ----------------

/** "change": runs whenever `value` changes after the page opened (a formula the page re-evaluates on every render). */
export interface TriggerDef { kind: "load" | "timer" | "scroll" | "change"; run: () => void; ms?: number; repeat?: boolean; percent?: number; value?: unknown }

/** Page triggers: run on load, after/every N ms, or when the page is scrolled past a depth. */
export function useTriggers(list: TriggerDef[], win?: Window) {
  const ref = useRef(list);
  ref.current = list;
  useEffect(() => {
    const w = win ?? window;
    const stops: (() => void)[] = [];
    ref.current.forEach((t, i) => {
      const fire = () => ref.current[i]?.run();
      if (t.kind === "change") return;
      if (t.kind === "load") fire();
      else if (t.kind === "timer") {
        const ms = Math.max(50, t.ms ?? 1000);
        if (t.repeat) { const h = w.setInterval(fire, ms); stops.push(() => w.clearInterval(h)); }
        else { const h = w.setTimeout(fire, ms); stops.push(() => w.clearTimeout(h)); }
      } else {
        let inside = false;
        const on = () => {
          const el = w.document.documentElement;
          const max = el.scrollHeight - w.innerHeight;
          const pct = max > 0 ? (w.scrollY / max) * 100 : 100;
          const past = pct >= (t.percent ?? 50);
          if (past && !inside) { inside = true; fire(); if (!t.repeat) w.removeEventListener("scroll", on); }
          else if (!past) inside = false;
        };
        w.addEventListener("scroll", on, { passive: true });
        stops.push(() => w.removeEventListener("scroll", on));
      }
    });
    return () => stops.forEach((s) => s());
  }, [win]);
  // "When this changes": compare each watched value with the last one (the first render only records it).
  const seen = useRef(new Map<number, string>());
  const watched = list.map((t) => (t.kind === "change" ? JSON.stringify(t.value ?? null) : "")).join("");
  useEffect(() => {
    ref.current.forEach((t, i) => {
      if (t.kind !== "change") return;
      const now = JSON.stringify(t.value ?? null);
      const before = seen.current.get(i);
      seen.current.set(i, now);
      if (before !== undefined && before !== now) t.run();
    });
  }, [watched]);
}

// ---------------- formulas on styles ----------------

/** Style values a formula can drive, with the unit plain numbers get. */
export const DYN_STYLE_UNITS: Record<string, string> = {
  opacity: "", color: "", background: "", borderColor: "", width: "px", height: "px", fontSize: "px", fontWeight: "", rotate: "deg", scale: "",
  translateX: "px", translateY: "px", textDecoration: "", borderRadius: "px", gap: "px", display: "", filter: "", boxShadow: "",
};

/** Inline style from formulas, e.g. { opacity: "item.done ? 0.4 : 1", translateX: "index * 8" }. */
export function dynStyle(spec: Record<string, string> | undefined, scope: Scope): CSSProperties {
  const out: Record<string, string | number> = {};
  let tx: string | undefined, ty: string | undefined;
  for (const [prop, src] of Object.entries(spec ?? {})) {
    if (!(prop in DYN_STYLE_UNITS) || !String(src ?? "").trim()) continue;
    let v: unknown;
    try { v = formula(String(src), scope); } catch { continue; }
    if (v === undefined || v === null || v === "" || (typeof v === "number" && !Number.isFinite(v))) continue;
    const unit = DYN_STYLE_UNITS[prop]!;
    const val = typeof v === "number" ? (unit ? `${v}${unit}` : v) : text(v).replace(/[;{}<>]/g, "");
    if (prop === "translateX") tx = String(val);
    else if (prop === "translateY") ty = String(val);
    else out[prop] = val;
  }
  if (tx !== undefined || ty !== undefined) out.translate = `${tx ?? "0px"} ${ty ?? "0px"}`;
  return out as CSSProperties;
}

// ---------------- element steps ----------------

/** Focus, blur, click, select, play, pause or scroll to a layer (data-mid in exported apps, data-nid on the canvas). */
export function elementOp(target: string, op: string, doc: Document = document): void {
  const el = doc.querySelector<HTMLElement>(`[data-mid="${target}"], [data-nid="${target}"]`);
  if (!el) return;
  const media = (el.matches("video, audio") ? el : el.querySelector("video, audio")) as HTMLMediaElement | null;
  const field = (el.matches("input, textarea, select, button, a, [tabindex]") ? el : el.querySelector("input, textarea, select, button, a, [tabindex]")) as HTMLElement | null;
  switch (op) {
    case "focus": (field ?? el).focus(); break;
    case "blur": (field ?? el).blur(); break;
    case "click": (field ?? el).click(); break;
    case "select": { const f = field as HTMLInputElement | null; if (f && typeof f.select === "function") { f.focus(); f.select(); } break; }
    case "play": void media?.play().catch(() => {}); break;
    case "pause": media?.pause(); break;
    case "toggle": if (media) { if (media.paused) void media.play().catch(() => {}); else media.pause(); } break;
    case "mute": if (media) media.muted = !media.muted; break;
    case "scrollIntoView": el.scrollIntoView({ behavior: "smooth", block: "center" }); break;
    // v1.0e: show / hide with the layer's own enter + exit animations
    case "show": showLayer(el, true); break;
    case "hide": showLayer(el, false); break;
    case "toggleShow": showLayer(el, el.hasAttribute("data-nb-hidden")); break;
  }
}

const pendingHide = new WeakMap<HTMLElement, ReturnType<typeof setTimeout>>();
/** Shows or hides a layer, playing its enter / exit animation first (data-enter / data-exit hold their length in ms). */
export function showLayer(el: HTMLElement, show: boolean): void {
  clearTimeout(pendingHide.get(el));
  el.classList.remove("nb-entering", "nb-exiting");
  const reduced = !!el.ownerDocument.defaultView?.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  if (show) {
    if (!el.hasAttribute("data-nb-hidden")) return;
    el.removeAttribute("data-nb-hidden");
    const ms = Number(el.dataset.enter || 0);
    if (!ms || reduced) return;
    void el.offsetWidth;
    el.classList.add("nb-entering");
    pendingHide.set(el, setTimeout(() => el.classList.remove("nb-entering"), ms + 30));
    return;
  }
  if (el.hasAttribute("data-nb-hidden")) return;
  const ms = Number(el.dataset.exit || 0);
  if (!ms || reduced) { el.setAttribute("data-nb-hidden", ""); return; }
  el.classList.add("nb-exiting");
  pendingHide.set(el, setTimeout(() => { el.classList.remove("nb-exiting"); el.setAttribute("data-nb-hidden", ""); }, ms));
}
