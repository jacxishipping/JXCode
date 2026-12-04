import * as core from "../../core/src/index.ts";
import type { Project } from "../../core/src/index.ts";
import { CORE_OPS, CORE_TYPES, CORE_VALUES, type CoreOp } from "./core-ops.ts";
import { done, fail, type McpSession, type ToolDef } from "./protocol.ts";

/**
 * v2.2b power tools: everything in Wren, not just the hand-made tools.
 * - list_operations / run_operation: every operation packages/core exports (pages, layers, styles, data, logic, backend
 *   workflows, store, auth, SEO, languages, motion, app settings, push, plugins, branches…), with real parameter names
 *   and return types from the generated manifest.
 * - get_json / set_json: read or change any part of the Project Tree by path (the escape hatch for anything else).
 * - get_schema: the TypeScript definition of any project type, so the model knows the exact shape.
 * - studio_view: drive the studio itself (workspace, page, selection, device, preview, panels) when the host can.
 * Every change is one normal edit = one undo step, and the reply lists any new errors the change introduced.
 */

export interface UiControl {
  state(): Record<string, unknown>;
  set(o: Record<string, unknown>): string[];
}
type Edit = (s: McpSession, label: string, fn: (p: Project) => Project) => Project;

const CAP = 20_000;
const OPS = new Map<string, CoreOp>(CORE_OPS.map((o) => [o.name, o]));
const VALUES = new Set(CORE_VALUES.map((v) => v.name));
const lib = core as unknown as Record<string, unknown>;

/** Split "a: X, b = 2, c?: {x: 1, y: 2}" at top-level commas. */
export function splitParams(params: string): { name: string; type: string; optional: boolean }[] {
  const out: string[] = []; let d = 0, cur = "";
  for (const c of params) {
    if ("<({[".includes(c)) d++; else if (">)}]".includes(c)) d--;
    if (c === "," && d === 0) { out.push(cur); cur = ""; } else cur += c;
  }
  if (cur.trim()) out.push(cur);
  return out.map((raw) => {
    const t = raw.trim();
    const m = /^(\.\.\.)?(\{[^}]*\}|\[[^\]]*\]|\w+)(\?)?\s*(?::\s*([\s\S]*?))?(?:\s*=\s*([\s\S]*))?$/.exec(t);
    const name = m?.[2]?.startsWith("{") || m?.[2]?.startsWith("[") ? "options" : (m?.[2] ?? t);
    return { name, type: (m?.[4] ?? (m?.[5] !== undefined ? `default ${m[5]}` : "unknown")).trim(), optional: !!m?.[3] || m?.[5] !== undefined };
  });
}
const takesProject = (o: CoreOp) => /^\w+\??\s*:\s*(?:Readonly<|Pick<|Partial<)?Project\b/.test(o.params.trim());
const returnsProject = (o: CoreOp) => /^(?:Project\b|\{\s*project\s*:\s*Project\b)/.test(o.ret.trim());
export const opKind = (o: CoreOp): "edit" | "read" | "helper" => (takesProject(o) ? (returnsProject(o) ? "edit" : "read") : "helper");

/** JSON-safe, size-capped copy of any value (Sets/Maps/functions turned into something readable). */
export function capped(v: unknown, max = CAP): unknown {
  const seen = new WeakSet<object>();
  const plain = (x: unknown): unknown => {
    if (typeof x === "function") return `[function ${(x as { name?: string }).name || ""}]`;
    if (x instanceof Set) return [...x].map(plain);
    if (x instanceof Map) return Object.fromEntries([...x].map(([k, y]) => [String(k), plain(y)]));
    if (x && typeof x === "object") {
      if (seen.has(x)) return "[circular]"; seen.add(x);
      return Array.isArray(x) ? x.map(plain) : Object.fromEntries(Object.entries(x).map(([k, y]) => [k, plain(y)]));
    }
    return x;
  };
  const p = plain(v);
  const s = JSON.stringify(p) ?? "null";
  if (s.length <= max) return p;
  // Too big: show the outline (keys, array lengths) a few levels deep so the model can ask for a narrower path.
  const outline = (x: unknown, depth: number): unknown => {
    if (Array.isArray(x)) return depth <= 0 ? `[${x.length} items]` : x.slice(0, 12).map((y) => outline(y, depth - 1)).concat(x.length > 12 ? [`…${x.length - 12} more`] : []);
    if (x && typeof x === "object") return depth <= 0 ? `{${Object.keys(x).slice(0, 12).join(", ")}${Object.keys(x).length > 12 ? ", …" : ""}}` : Object.fromEntries(Object.entries(x).map(([k, y]) => [k, outline(y, depth - 1)]));
    return typeof x === "string" && x.length > 120 ? `${x.slice(0, 120)}…` : x;
  };
  for (const depth of [4, 3, 2, 1]) {
    const o = { tooBig: `${s.length} characters: here's the outline, read a narrower path`, outline: outline(p, depth) };
    if (JSON.stringify(o).length <= max) return o;
  }
  return { tooBig: `${s.length} characters`, start: s.slice(0, max - 200) };
}

/* ------------------------------------------------------------------ paths */

/** "pages[0].root.children" / "pages/0/root" / "theme.colors.primary" → ["pages", 0, …]. Ids work too: "pages[home]". */
export function parsePath(path: string): (string | number)[] {
  const t = path.trim().replace(/^\$\.?/, "").replace(/^\//, "");
  if (!t) return [];
  const parts: (string | number)[] = [];
  for (const m of t.matchAll(/\[(?:"([^"]*)"|'([^']*)'|([^\]]*))\]|([^./[\]]+)/g)) {
    const raw = m[1] ?? m[2] ?? m[3] ?? m[4] ?? "";
    parts.push(/^\d+$/.test(raw) ? Number(raw) : raw);
  }
  return parts;
}
/** One step down. In arrays, a non-number key matches an item's id, key, route or name. */
function step(cur: unknown, k: string | number): { value: unknown; key: string | number } | null {
  if (Array.isArray(cur)) {
    if (typeof k === "number") return k < cur.length ? { value: cur[k], key: k } : null;
    const i = cur.findIndex((x) => x && typeof x === "object" && ["id", "key", "route", "name", "slug"].some((f) => (x as Record<string, unknown>)[f] === k));
    return i < 0 ? null : { value: cur[i], key: i };
  }
  if (cur && typeof cur === "object" && k in (cur as object)) return { value: (cur as Record<string, unknown>)[String(k)], key: String(k) };
  return null;
}
export function readPath(root: unknown, path: (string | number)[]): unknown {
  let cur = root;
  for (const [i, k] of path.entries()) {
    const s = step(cur, k);
    if (!s) throw new Error(`Nothing at ${fmt(path.slice(0, i + 1))}${cur && typeof cur === "object" ? ` (there: ${Array.isArray(cur) ? `${cur.length} items` : Object.keys(cur).slice(0, 30).join(", ")})` : ""}`);
    cur = s.value;
  }
  return cur;
}
const fmt = (p: (string | number)[]) => p.map((k, i) => (typeof k === "number" ? `[${k}]` : i ? `.${k}` : k)).join("") || "(the whole project)";

/** Where an object with this id lives (layers, pages, collections, flows, anything with an id). */
export function locate(root: unknown, id: string): (string | number)[] | null {
  const st: { v: unknown; p: (string | number)[] }[] = [{ v: root, p: [] }];
  while (st.length) {
    const { v, p } = st.shift()!;
    if (v && typeof v === "object") {
      if (!Array.isArray(v) && (v as Record<string, unknown>).id === id) return p;
      for (const [k, y] of Object.entries(v)) if (y && typeof y === "object") st.push({ v: y, p: [...p, Array.isArray(v) ? Number(k) : k] });
    }
  }
  return null;
}

export type JsonOp = "set" | "merge" | "insert" | "remove";
export function writePath(p: Project, path: (string | number)[], op: JsonOp, value: unknown, index?: number): Project {
  if (!path.length) {
    if (op !== "merge" || !value || typeof value !== "object") throw new Error("At the top level only op=merge with an object works (the project can't be replaced or removed)");
    return { ...p, ...(value as object), id: p.id } as Project;
  }
  if (path[0] === "id") throw new Error("The project id can't change");
  const next = structuredClone(p) as unknown as Record<string, unknown>;
  // Walk to the parent, resolving id-keys to real indexes.
  let parent: unknown = next;
  for (const [i, k] of path.slice(0, -1).entries()) {
    const s = step(parent, k);
    if (!s) {
      if (op !== "remove" && parent && typeof parent === "object" && !Array.isArray(parent) && typeof k === "string") { (parent as Record<string, unknown>)[k] = typeof path[i + 1] === "number" ? [] : {}; parent = (parent as Record<string, unknown>)[k]; continue; }
      throw new Error(`Nothing at ${fmt(path.slice(0, i + 1))}`);
    }
    parent = s.value;
  }
  const last = path[path.length - 1]!;
  const hit = step(parent, last);
  if (op === "remove") {
    if (!hit) throw new Error(`Nothing at ${fmt(path)}`);
    if (Array.isArray(parent)) parent.splice(Number(hit.key), 1); else delete (parent as Record<string, unknown>)[String(hit.key)];
  } else if (op === "insert") {
    let arr = hit?.value;
    if (arr === undefined && parent && typeof parent === "object" && !Array.isArray(parent)) { arr = []; (parent as Record<string, unknown>)[String(last)] = arr; }
    if (!Array.isArray(arr)) throw new Error(`${fmt(path)} isn't a list: insert adds an item to a list`);
    arr.splice(index === undefined || index < 0 ? arr.length : Math.min(index, arr.length), 0, value);
  } else if (op === "merge") {
    let cur = hit?.value;
    if (cur === undefined && parent && typeof parent === "object" && !Array.isArray(parent)) { cur = {}; (parent as Record<string, unknown>)[String(last)] = cur; }
    if (!cur || typeof cur !== "object" || Array.isArray(cur) || !value || typeof value !== "object" || Array.isArray(value)) throw new Error(`merge needs an object at ${fmt(path)} and an object value`);
    for (const [k, v] of Object.entries(value)) { if (v === null) delete (cur as Record<string, unknown>)[k]; else (cur as Record<string, unknown>)[k] = v; }
  } else {
    if (Array.isArray(parent)) { if (!hit) { if (last === parent.length) parent.push(value); else throw new Error(`No item ${String(last)} in ${fmt(path.slice(0, -1))}`); } else parent[Number(hit.key)] = value; }
    else if (parent && typeof parent === "object") (parent as Record<string, unknown>)[String(hit?.key ?? last)] = value;
    else throw new Error(`${fmt(path.slice(0, -1))} isn't an object`);
  }
  return next as unknown as Project;
}

/* ------------------------------------------------------------------ checks */

const isProject = (x: unknown): x is Project => !!x && typeof x === "object" && Array.isArray((x as Project).pages) && !!(x as Project).theme;
function newErrors(before: Project, after: Project) {
  const key = (i: { path: string; message: string }) => `${i.path}|${i.message}`;
  const old = new Set(core.validateProject(before).filter((i) => i.level === "error").map(key));
  return core.validateProject(after).filter((i) => i.level === "error" && !old.has(key(i))).slice(0, 20).map((i) => `${i.path}: ${i.message}`);
}
/** Map named args ({name: "Shop"}) onto the positional parameters after the project. */
/** Types that take an object or a list (so JSON text for them should be parsed). */
const objectish = (t: string) => /^(\{|Partial<|Pick<|Omit<|Record<|Readonly<|NonNullable<|[A-Z]\w*(\[\])?(\s*\||\s*$|<|\[))/.test(t.trim()) && !/^(string|number|boolean)\b/.test(t.trim());
const numberish = (t: string) => /^number\b/.test(t.trim()) || /^default -?\d/.test(t.trim());
function fixValue(type: string, v: unknown): unknown {
  if (typeof v !== "string") return v;
  const s = v.trim();
  if (/^[[{]/.test(s) && (objectish(type) || type === "unknown")) { try { return JSON.parse(s); } catch { return v; } }
  if (numberish(type) && s !== "" && Number.isFinite(Number(s))) return Number(s);
  if (/^boolean\b/.test(type.trim()) && /^(true|false)$/i.test(s)) return /^true$/i.test(s);
  return v;
}
function argsFor(o: CoreOp, a: Record<string, unknown>, skipProject: boolean): unknown[] {
  const ps = splitParams(o.params).slice(skipProject ? 1 : 0);
  let raw = a.args;
  if (typeof raw === "string") { const t = raw.trim(); if (/^[[{]/.test(t)) { try { raw = JSON.parse(t); } catch { /* plain */ } } else if (ps.length === 1) raw = [raw]; }
  if (Array.isArray(raw)) return raw.map((v, i) => fixValue(ps[i]?.type ?? "unknown", v));
  // No args object: models often put the arguments next to "name" instead.
  const loose = raw === undefined ? Object.fromEntries(Object.entries(a).filter(([k]) => !["name", "apply", "args"].includes(k))) : {};
  let named = { ...((raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>), ...loose };
  let unknownKeys = Object.keys(named).filter((k) => !ps.some((p) => p.name === k));
  // One object parameter left (patch, options, t…): stray keys are its fields ({kind: "fade"} for setPageTransition(t)).
  const open = ps.filter((p) => named[p.name] === undefined && objectish(p.type));
  if (unknownKeys.length && open.length === 1) {
    const box = Object.fromEntries(unknownKeys.map((k) => [k, named[k]]));
    named = { ...Object.fromEntries(Object.entries(named).filter(([k]) => !unknownKeys.includes(k))), [open[0]!.name]: box };
    unknownKeys = [];
  }
  if (unknownKeys.length) throw new Error(`${o.name} has no parameter ${unknownKeys.join(", ")}. Parameters: ${ps.map((p) => `${p.name}${p.optional ? "?" : ""}: ${p.type}`).join(", ") || "none"}`);
  const out = ps.map((p) => fixValue(p.type, named[p.name]));
  while (out.length && out[out.length - 1] === undefined) out.pop();
  const missing = ps.filter((p, i) => !p.optional && (out[i] === undefined || out[i] === null));
  if (missing.length) throw new Error(`${o.name} needs ${missing.map((p) => `${p.name} (${p.type})`).join(", ")}`);
  return out;
}

/* ------------------------------------------------------------------ shape checks (v2.3e) */

/** Top-level field names of an interface / object type (null when it can't tell: unions, mapped types, aliases). */
export function fieldsOf(typeText: string, seen = new Set<string>()): Set<string> | null {
  let t = typeText.trim();
  const named = /^[A-Z]\w*$/.test(t) ? t : null;
  if (named) { if (seen.has(named)) return new Set(); seen.add(named); t = CORE_TYPES[named] ?? ""; if (!t) return null; }
  const head = /^(?:export\s+)?(?:interface\s+\w+(?:<[^>]*>)?\s*(?:extends\s+([^{]+))?|type\s+\w+(?:<[^>]*>)?\s*=\s*)\{/.exec(t);
  const start = head ? head.index + head[0].length - 1 : t.startsWith("{") ? 0 : -1;
  if (start < 0) return null;
  const out = new Set<string>(); let d = 0, line = "";
  for (let i = start; i < t.length; i++) {
    const c = t[i]!;
    if (c === "{" || c === "(" || c === "<" || c === "[") { if (d === 1 && c === "[" && /^\s*$/.test(line)) return null; d++; if (d === 1) continue; }
    if (c === "}" || c === ")" || c === ">" || c === "]") { d--; if (d === 0) break; }
    if (d === 1) { if (c === ";" || c === "," || c === "\n") { const m = /^\s*(?:readonly\s+)?["']?([A-Za-z_$][\w$]*)["']?\??\s*:/.exec(line.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/, "")); if (m) out.add(m[1]!); line = ""; } else line += c; }
  }
  const tail = /^\s*(?:readonly\s+)?["']?([A-Za-z_$][\w$]*)["']?\??\s*:/.exec(line); if (tail) out.add(tail[1]!);
  for (const base of (head?.[1] ?? "").split(",").map((x) => x.trim()).filter(Boolean)) {
    const b = /^([A-Z]\w*)/.exec(base)?.[1]; const more = b ? fieldsOf(b, seen) : null;
    if (!more) return null; for (const k of more) out.add(k);
  }
  return out.size ? out : null;
}
/** The object type a parameter type stands for: Partial<Omit<MotionAnimation, "id">> → MotionAnimation. */
function baseType(t: string): string | null {
  let x = t.trim().replace(/\s*\|\s*(undefined|null)\b/g, "").trim();
  for (let i = 0; i < 4; i++) { const m = /^(?:Partial|Readonly|NonNullable|Required|Omit|Pick)<\s*([\s\S]+?)(?:,[\s\S]*)?>$/.exec(x); if (!m) break; x = m[1]!.trim(); }
  if (x.startsWith("{")) return x;
  return /^[A-Z]\w*$/.test(x) && CORE_TYPES[x] ? x : null;
}
/** Fields the model made up (style on a keyframe, kind on a page transition): a plain message, or null. */
export function strayFields(typeText: string, value: unknown, what: string): string | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const b = baseType(typeText); if (!b) return null;
  const f = fieldsOf(b); if (!f) return null;
  const extra = Object.keys(value).filter((k) => !f.has(k));
  if (!extra.length) return null;
  return `${what}: ${/^[A-Z]/.test(b) ? b : "it"} has no ${extra.map((k) => `"${k}"`).join(", ")}. Its fields: ${[...f].join(", ")}${/^[A-Z]/.test(b) ? ` (get_schema ${b} for details)` : ""}`;
}
/** set_json: the type at a path, from where it sits (effects, keyframes, animations, page transition). */
function typeAtPath(path: (string | number)[], op: JsonOp): string | null {
  const last = path[path.length - 1], prev = path[path.length - 2];
  const key = op === "insert" ? last : typeof last === "number" ? prev : last;
  const item = op === "insert" || typeof last === "number";
  if (key === "effects" && !item) return "Effects";
  if (key === "keyframes" && item) return "Keyframe";
  if (key === "animations" && item && path[0] === "motion") return "MotionAnimation";
  if (key === "pageTransition" && !item) return "PageTransition";
  return null;
}

/* ------------------------------------------------------------------ tools */

const str = (d: string, extra: Record<string, unknown> = {}) => ({ type: "string", description: d, ...extra });
const obj = (properties: Record<string, unknown>, required: string[] = []) => ({ type: "object", properties, required, additionalProperties: true });

export function powerTools(project: () => Project, edit: Edit, ui?: UiControl): ToolDef[] {
  const tools: ToolDef[] = [
    { name: "list_operations", title: "Every Wren operation", scope: "read", annotations: { readOnlyHint: true },
      description: `Search all ${CORE_OPS.length} operations Wren can do (pages, layers, styles, data, logic, backend workflows, store + products, sign-in, SEO, languages, motion, app settings, push, plugins, branches…) plus its built-in catalogs. Each shows parameters and what it returns; run one with run_operation. Search by words like "flow", "product", "locale", "breakpoint".`,
      inputSchema: obj({ search: str("Words to match in names, files or descriptions (all must match)"), file: str("Only one area, e.g. flows, commerce, auth, seo, motion, languages"), limit: { type: "integer", description: "Default 40" } }),
      run: async (a) => {
        const words = String(a.search ?? "").toLowerCase().split(/\s+/).filter(Boolean);
        const hay = (o: { name: string; file: string; doc?: string; params?: string }) => `${o.name} ${o.file} ${o.doc ?? ""} ${o.params ?? ""}`.toLowerCase();
        const ok = (o: { name: string; file: string; doc?: string; params?: string }) => (!a.file || o.file === a.file) && words.every((w) => hay(o).includes(w) || o.name.toLowerCase().includes(w.replace(/s$/, "")));
        const limit = Math.min(200, Number(a.limit ?? 40));
        const ops = CORE_OPS.filter((o) => ok(o) && typeof lib[o.name] === "function");
        const values = CORE_VALUES.filter((v) => ok(v) && v.name in lib);
        const areas = [...new Set(CORE_OPS.map((o) => o.file))].sort();
        return done(`${ops.length} operation${ops.length === 1 ? "" : "s"}${values.length ? ` + ${values.length} catalog${values.length === 1 ? "" : "s"}` : ""}${ops.length > limit ? ` (first ${limit}: narrow the search)` : ""}`, {
          operations: ops.slice(0, limit).map((o) => ({ name: o.name, area: o.file, kind: opKind(o), params: o.params, returns: o.ret || undefined, ...(o.doc ? { about: o.doc.slice(0, 160) } : {}) })),
          ...(values.length ? { catalogs: values.slice(0, 30).map((v) => v.name) } : {}),
          ...(!words.length && !a.file ? { areas } : {}),
          howTo: "kind edit = changes the project (the project argument is filled in for you), read = looks at it, helper = plain function. Pass the other arguments by name in args {…} or in order as a list.",
        });
      } },
    { name: "run_operation", title: "Run any Wren operation", scope: "edit",
      description: "Run one of Wren's operations by name (see list_operations). The project is passed in for you; give the other arguments by name ({\"kind\": \"webhook\", \"name\": \"Order paid\"}) or as a list. Edits become one undo step; reads and catalogs just return data. Returns the operation's result (new ids etc.) and any new errors.",
      inputSchema: obj({ name: str("Operation or catalog name, e.g. addFlow, enableStore, addProduct, SECTIONS"), args: { description: "Arguments after the project: an object by parameter name, or a list in order" }, apply: { type: "boolean", description: "For helpers that build a whole new project (starters, imports): put it in place of the current one" } }, ["name"]),
      run: async (a, ctx) => {
        const name = String(a.name ?? "").trim();
        const fn = lib[name];
        if (VALUES.has(name) && !OPS.has(name)) return name in lib ? done(name, { value: capped(fn) }) : fail(`No catalog ${name}`);
        const o = OPS.get(name);
        if (!o || typeof fn !== "function") {
          const near = CORE_OPS.filter((x) => x.name.toLowerCase().includes(name.toLowerCase().slice(0, 5))).slice(0, 8).map((x) => x.name);
          return fail(`No operation "${name}".${near.length ? ` Close: ${near.join(", ")}.` : ""} Use list_operations to search.`);
        }
        const kind = opKind(o);
        let args: unknown[];
        try { args = argsFor(o, a, kind !== "helper"); } catch (e) { return fail((e as Error).message); }
        const ps = splitParams(o.params).slice(kind !== "helper" ? 1 : 0);
        for (const [i, v] of args.entries()) { const why = ps[i] && strayFields(ps[i]!.type, v, `${name} ${ps[i]!.name}`); if (why) return fail(why); }
        const call = (...xs: unknown[]) => (fn as (...y: unknown[]) => unknown)(...xs);
        try {
          if (kind === "edit") {
            const before = project(); let extra: Record<string, unknown> = {};
            const after = edit(ctx.session, labelOf(name), (q) => {
              const r = call(q, ...args);
              if (r instanceof Promise) throw new Error(`${name} is async: not supported as an edit`);
              if (isProject(r)) return r;
              const { project: next, ...rest } = r as { project: Project };
              if (!isProject(next)) throw new Error(`${name} didn't return a project`);
              extra = rest; return next;
            });
            const errs = newErrors(before, after);
            return done(`Ran ${name}`, { ...(capped(extra) as object), ...(errs.length ? { newErrors: errs } : {}) });
          }
          const input = kind === "read" ? [structuredClone(project()), ...args] : args;
          let r = call(...input);
          if (r instanceof Promise) r = await r;
          if (isProject(r) && a.apply === true) {
            const before = project(); const keep = before.id;
            const after = edit(ctx.session, labelOf(name), () => ({ ...(r as Project), id: keep }));
            const errs = newErrors(before, after);
            return done(`Ran ${name} and replaced the project`, errs.length ? { newErrors: errs } : {});
          }
          return done(`${name} →`, { result: capped(r) });
        } catch (e) {
          return fail(`${name} failed: ${(e as Error).message}. Parameters: ${o.params || "none"}`);
        }
      } },
    { name: "get_json", title: "Read any part of the project", scope: "read", annotations: { readOnlyHint: true },
      description: "Read any part of the Project Tree by path, e.g. \"theme.colors\", \"pages[/pricing].root\", \"data.collections[Products].fields\", \"backend.flows\", \"store\", \"seo\". In lists, [x] matches an index or an item's id/key/route/name. Or give find=<id> to locate anything with that id. Empty path = the top-level outline.",
      inputSchema: obj({ path: str("Dot/bracket path; empty = top level"), find: str("An id to locate (layer, page, collection, flow…)") }),
      run: async (a) => {
        const p = project();
        try {
          if (a.find) { const at = locate(p, String(a.find)); if (!at) return fail(`Nothing has id ${String(a.find)}`); return done(`Found at ${fmt(at)}`, { path: fmt(at), value: capped(readPath(p, at)) }); }
          const path = parsePath(String(a.path ?? ""));
          if (!path.length) return done("Project outline", { keys: Object.fromEntries(Object.entries(p).map(([k, v]) => [k, Array.isArray(v) ? `[${v.length} items]` : v && typeof v === "object" ? `{${Object.keys(v).slice(0, 14).join(", ")}}` : v])) });
          try { return done(fmt(path), { value: capped(readPath(p, path)) }); }
          catch (e) {
            // A section that simply isn't set up yet (motion, seo, store…) reads as empty, not as an error.
            // The deepest part that exists: unset only if the first missing step is a key of a plain object.
            let k = 0, at: unknown = p;
            for (; k < path.length; k++) { try { at = readPath(at, [path[k]!]); } catch { break; } }
            const parent = k < path.length && typeof path[k] === "string" ? at : undefined;
            if (parent && typeof parent === "object" && !Array.isArray(parent)) {
              const dflt = path[0] === "motion" ? (() => { try { return readPath(core.motionOf(p), path.slice(1)); } catch { return null; } })() : null;
              return done(`${fmt(path)} isn't set yet`, { value: capped(dflt), hint: `Create it with set_json (op set) or a run_operation; get_schema shows its shape${path.length === 1 ? ` (e.g. ${String(path[0]).replace(/^\w/, (c) => c.toUpperCase())}…)` : ""}` });
            }
            throw e;
          }
        } catch (e) { return fail((e as Error).message); }
      } },
    { name: "set_json", title: "Change any part of the project", scope: "edit",
      description: "Change anything in the Project Tree by path when no tool or operation fits. op: set (replace the value), merge (shallow-merge an object; null removes a key), insert (add to a list, optional index), remove. Read the spot with get_json and the shape with get_schema first. One undo step; new errors are reported back.",
      inputSchema: obj({ path: str("Same paths as get_json"), op: str("set, merge, insert or remove", { enum: ["set", "merge", "insert", "remove"] }), value: { description: "The new value (any JSON)" }, index: { type: "integer", description: "For insert: position (default the end)" }, label: str("Short undo label, e.g. \"Rename hero\"") }, ["path", "op"]),
      run: async (a, ctx) => {
        const path = parsePath(String(a.path ?? "")); const op = String(a.op ?? "set").toLowerCase() as JsonOp;
        if (typeof a.value === "string" && /^\s*[[{]/.test(a.value)) { try { a = { ...a, value: JSON.parse(a.value) }; } catch { /* a plain string */ } }
        if (!["set", "merge", "insert", "remove"].includes(op)) return fail("op must be set, merge, insert or remove");
        if (op !== "remove" && a.value === undefined) return fail("value is needed");
        const tAt = typeAtPath(path, op);
        if (tAt && op !== "remove") { const why = strayFields(op === "merge" ? `Partial<${tAt}>` : tAt, a.value, `set_json ${fmt(path)}`); if (why) return fail(why); }
        const before = project();
        try {
          const after = edit(ctx.session, String(a.label ?? `${op} ${fmt(path)}`).slice(0, 60), (q) => {
            const next = writePath(q, path, op, a.value, a.index === undefined ? undefined : Number(a.index));
            if (!Array.isArray(next.pages) || !next.pages.length || !next.theme) throw new Error("That would break the project (it needs pages and a theme)");
            return next;
          });
          const errs = newErrors(before, after);
          return done(`${op === "remove" ? "Removed" : "Changed"} ${fmt(path)}`, errs.length ? { newErrors: errs, hint: "Fix these or undo" } : {});
        } catch (e) { return fail((e as Error).message); }
      } },
    { name: "get_schema", title: "Exact shape of a project type", scope: "read", annotations: { readOnlyHint: true },
      description: "The TypeScript definition of any project type (Project, Page, Node, StyleTokens, BackendFlow, Step, Collection, StoreConfig, AuthConfig…), so set_json values and operation arguments have the exact shape. No type = the list of names.",
      inputSchema: obj({ type: str("Type name, e.g. Project, Step, BackendFlow") }),
      run: async (a) => {
        if (!a.type) return done(`${Object.keys(CORE_TYPES).length} types`, { types: Object.keys(CORE_TYPES).sort() });
        const t = String(a.type); const def = CORE_TYPES[t] ?? CORE_TYPES[Object.keys(CORE_TYPES).find((k) => k.toLowerCase() === t.toLowerCase()) ?? ""];
        if (!def) return fail(`No type ${t}. Close: ${Object.keys(CORE_TYPES).filter((k) => k.toLowerCase().includes(t.toLowerCase().slice(0, 4))).slice(0, 10).join(", ") || "none"}`);
        // Also show the types it mentions, one level down, so the model rarely needs a second call.
        const refs = [...new Set([...def.matchAll(/\b([A-Z]\w+)\b/g)].map((m) => m[1]!))].filter((k) => k !== t && CORE_TYPES[k]).slice(0, 8);
        return done(t, { definition: def, related: Object.fromEntries(refs.map((k) => [k, CORE_TYPES[k]!.slice(0, 1500)])) });
      } },
  ];
  if (ui) tools.push({ name: "studio_view", title: "Drive the studio", scope: "read",
    description: "See and change what the studio shows (not the project): workspace (design, data, logic, users, store, integrations, agents, analytics, plugins), page, selected layer, device (desktop, tablet, phone or a custom size id), mode (edit/preview), a panel/sheet (settings, motion, translations, code, comments, branches, issues…), zoom, board, code view, settings tab, data/logic selection. No arguments = the current view.",
    inputSchema: obj({ workspace: str("Workspace"), page: str("Page id, route or name"), select: str("Layer id, or \"none\""), device: str("Device"), mode: str("edit or preview", { enum: ["edit", "preview"] }), panel: str("Sheet/panel to open, or \"none\""), zoom: { type: "number", description: "0 = fit" }, board: { type: "boolean" }, codeView: { type: "boolean" }, settingsTab: str("general, seo, code, versions, languages, git"), logic: str("Action or workflow id to open in Logic"), data: str("Collection id to open in Data") }),
    run: async (a) => {
      const keys = Object.keys(a).filter((k) => a[k] !== undefined);
      if (!keys.length) return done("Studio view", ui.state());
      try { const did = ui.set(a); return done(did.length ? did.join(", ") : "Nothing changed", ui.state()); } catch (e) { return fail((e as Error).message); }
    } });
  return tools;
}
const labelOf = (name: string) => name.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^\w/, (c) => c.toUpperCase()).slice(0, 50);
export const POWER_HELP = "For anything the simple tools don't cover, Wren gives you everything: list_operations finds any of its operations (backend workflows, store, sign-in, SEO, languages, motion, app settings, plugins, branches…), run_operation runs it, get_schema shows exact shapes, and get_json / set_json read or change any part of the project by path.";
