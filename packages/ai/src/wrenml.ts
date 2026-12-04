import { coreRegistry, type Registry } from "../../core/src/registry.ts";
import { newId } from "../../core/src/walk.ts";
import { fontStack, primaryFamily } from "../../core/src/fonts.ts";
import type { Node, Page, Project } from "../../core/src/types.ts";

/**
 * v2.0a WrenML: a Wren project as plain lines, made for a language model to read and write.
 *
 *   page {"name":"Home","route":"/"}
 *     stack .gap=space.5 .padding=space.8 +name="Hero"
 *       heading text="Made by hand" level="2"
 *       button label="Shop" @label=state.cta
 *
 * One layer per line, two spaces of indent per level. A line is the block type (short form when it's unique, e.g.
 * `heading` = element.heading), then `#id`, `key=value` props, `.key=value` style, `@prop=path` bindings and
 * `+field=json` for anything else on the layer. Values are JSON, or a bare word when it can't be mistaken
 * (space.5, #fff, 12px, center). Project-level settings are `@key json` lines before the pages.
 * Full mode is lossless; compact mode (what the model writes) leaves out ids and props equal to their defaults,
 * and parse puts both back.
 */
export interface PrintOptions { compact?: boolean; registry?: Registry }
const BARE = /^[A-Za-z#_][\w.\-#%/]*$/;
const RESERVED = new Set(["true", "false", "null"]);
const fmt = (v: unknown): string => (typeof v === "string" && BARE.test(v) && !RESERVED.has(v) ? v : JSON.stringify(v));
const KNOWN = new Set(["id", "type", "props", "style", "bind", "children"]);
const PAGE_SKIP = new Set(["root"]);

let shortCache: { reg: Registry; toShort: Map<string, string>; toLong: Map<string, string> } | null = null;
function shortNames(reg: Registry) {
  if (shortCache?.reg === reg) return shortCache;
  const count = new Map<string, number>();
  for (const d of reg.all()) { const s = d.type.split(".")[1]!; count.set(s, (count.get(s) ?? 0) + 1); }
  const toShort = new Map<string, string>(), toLong = new Map<string, string>();
  for (const d of reg.all()) {
    const [kind, s] = d.type.split(".") as [string, string];
    if (count.get(s) === 1 && (kind === "element" || kind === "layout" || kind === "block")) { toShort.set(d.type, s); toLong.set(s, d.type); }
  }
  shortCache = { reg, toShort, toLong };
  return shortCache;
}
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function printNode(n: Node, opts: PrintOptions = {}, depth = 0, out: string[] = []): string[] {
  const reg = opts.registry ?? coreRegistry;
  const { toShort } = shortNames(reg);
  const parts: string[] = [toShort.get(n.type) ?? n.type];
  if (!opts.compact) parts.push(`#${n.id}`);
  let defs: Record<string, unknown> = {};
  if (opts.compact && reg.has(n.type)) defs = reg.defaultsFor(n.type);
  for (const [k, v] of Object.entries(n.props ?? {})) {
    if (v === undefined) continue;
    if (opts.compact && k in defs && same(defs[k], v)) continue;
    parts.push(`${k}=${fmt(v)}`);
  }
  // A default the layer cleared (no value at all) has to be said, or parse would bring it back.
  if (opts.compact) for (const k of Object.keys(defs)) if (!(k in (n.props ?? {}))) parts.push(`-${k}`);
  for (const [k, v] of Object.entries(n.style ?? {})) {
    if (v === undefined) continue;
    // Compact: a full font stack is written as its family ("Figtree"); parse expands it back.
    const short = opts.compact && k === "fontFamily" && typeof v === "string" && v.includes(",") && fontStack(primaryFamily(v)) === v ? primaryFamily(v) : v;
    parts.push(`.${k}=${fmt(short)}`);
  }
  for (const [k, v] of Object.entries(n.bind ?? {})) parts.push(`@${k}=${fmt(v)}`);
  for (const [k, v] of Object.entries(n)) {
    if (KNOWN.has(k) || v === undefined) continue;
    const out = opts.compact && k === "rules" && Array.isArray(v) ? v.map((r) => { const { id: _id, ...rest } = r as { id?: string }; return rest; }) : v;
    parts.push(`+${k}=${JSON.stringify(out)}`);
  }
  if (n.style && !Object.keys(n.style).length) parts.push("+style={}");
  if (n.children && !n.children.length) parts.push("+children=[]");
  out.push("  ".repeat(depth) + parts.join(" "));
  for (const c of n.children ?? []) printNode(c, opts, depth + 1, out);
  return out;
}

export function printPage(p: Page, opts: PrintOptions = {}): string {
  const head: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(p)) if (!PAGE_SKIP.has(k) && !(opts.compact && k === "id")) head[k] = v;
  return [`page ${JSON.stringify(head)}`, ...printNode(p.root, opts, 1)].join("\n");
}

export function printProject(p: Project, opts: PrintOptions = {}): string {
  const lines = ["@wren 1"];
  for (const [k, v] of Object.entries(p)) if (k !== "pages" && v !== undefined) lines.push(`@${k} ${JSON.stringify(v)}`);
  for (const pg of p.pages) lines.push(printPage(pg, opts));
  return lines.join("\n") + "\n";
}

// ---------------------------------------------------------------- parse

export class WrenMLError extends Error {
  line: number;
  constructor(line: number, msg: string) { super(`line ${line}: ${msg}`); this.line = line; }
}
/** Split a line into tokens; JSON strings / objects / arrays stay whole. */
function tokens(s: string, line: number): string[] {
  const out: string[] = [];
  let i = 0;
  while (i < s.length) {
    while (s[i] === " ") i++;
    if (i >= s.length) break;
    const start = i;
    let depth = 0, inStr = false;
    for (; i < s.length; i++) {
      const c = s[i]!;
      if (inStr) { if (c === "\\") i++; else if (c === '"') inStr = false; continue; }
      if (c === '"') inStr = true;
      else if (c === "{" || c === "[") depth++;
      else if (c === "}" || c === "]") depth--;
      else if (c === " " && depth === 0) break;
    }
    if (inStr || depth !== 0) throw new WrenMLError(line, "unclosed quote or bracket");
    out.push(s.slice(start, i));
  }
  return out;
}
function value(raw: string, line: number): unknown {
  if (raw === "") return "";
  const c = raw[0]!;
  if (c === '"' || c === "{" || c === "[" || /^-?\d/.test(raw) || RESERVED.has(raw)) {
    try { return JSON.parse(raw); } catch { if (/^-?\d/.test(raw) && BARE.test("x" + raw)) return raw; throw new WrenMLError(line, `bad value ${raw.slice(0, 40)}`); }
  }
  return raw;
}
export interface ParseOptions { registry?: Registry; /** fill props left out (compact) with the block's defaults */ defaults?: boolean }

export function parseNodeLine(src: string, line: number, opts: ParseOptions = {}): Node {
  const reg = opts.registry ?? coreRegistry;
  const t = tokens(src.trim(), line);
  if (!t.length) throw new WrenMLError(line, "empty layer");
  const name = t[0]!;
  const type = name.includes(".") ? name : shortNames(reg).toLong.get(name) ?? name;
  const n: Node = { id: "", type, props: {} };
  const cleared: string[] = [];
  for (const tok of t.slice(1)) {
    const first = tok[0]!;
    if (first === "#") { n.id = tok.slice(1); continue; }
    if (first === "-" && !tok.includes("=")) { cleared.push(tok.slice(1)); continue; }
    const eq = tok.indexOf("=");
    if (eq < 1) throw new WrenMLError(line, `expected key=value, got ${tok.slice(0, 40)}`);
    const key = tok.slice(first === "." || first === "@" || first === "+" ? 1 : 0, eq), v = value(tok.slice(eq + 1), line);
    if (first === ".") (n.style ??= {})[key as never] = v as never;
    else if (first === "@") (n.bind ??= {})[key] = String(v);
    else if (first === "+") (n as unknown as Record<string, unknown>)[key] = v;
    else n.props[key] = v;
  }
  if (opts.defaults !== false) {
    const f = n.style?.fontFamily;
    if (typeof f === "string" && f && !f.includes(",")) (n.style as Record<string, unknown>).fontFamily = fontStack(f.replace(/^['"]|['"]$/g, ""));
    if (Array.isArray(n.rules)) n.rules = n.rules.map((r) => (r.id ? r : { ...r, id: newId("rule") }));
  }
  if (opts.defaults !== false && reg.has(type)) {
    const d = reg.defaultsFor(type);
    for (const k of cleared) delete d[k];
    n.props = { ...d, ...n.props };
  }
  if (!n.id) n.id = newId("n");
  return n;
}

/** Parse a layer tree (lines indented by two spaces per level). */
export function parseNodes(text: string, opts: ParseOptions = {}, lineOffset = 0): Node[] {
  const roots: Node[] = [];
  const stack: { depth: number; node: Node }[] = [];
  const lines = text.split("\n");
  let base = -1;
  lines.forEach((raw, i) => {
    if (!raw.trim() || raw.trim().startsWith("//")) return;
    const indent = raw.length - raw.trimStart().length;
    if (indent % 2) throw new WrenMLError(i + 1 + lineOffset, "indent must be a multiple of two spaces");
    if (base < 0) base = indent;
    const depth = (indent - base) / 2;
    if (depth < 0) throw new WrenMLError(i + 1 + lineOffset, "indent is left of the first layer");
    const node = parseNodeLine(raw, i + 1 + lineOffset, opts);
    while (stack.length && stack[stack.length - 1]!.depth >= depth) stack.pop();
    const parent = stack[stack.length - 1];
    if (!parent) { if (depth !== 0 && roots.length) throw new WrenMLError(i + 1 + lineOffset, "layer is indented too far"); roots.push(node); }
    else { if (depth > parent.depth + 1) throw new WrenMLError(i + 1 + lineOffset, "layer is indented too far"); (parent.node.children ??= []).push(node); }
    stack.push({ depth, node });
  });
  return roots;
}

export function parsePage(head: Record<string, unknown>, body: string, opts: ParseOptions = {}, lineOffset = 0): Page {
  const roots = parseNodes(body, opts, lineOffset);
  if (roots.length !== 1) throw new WrenMLError(lineOffset + 1, `a page needs exactly one root layer (found ${roots.length})`);
  return { id: (head.id as string) || newId("pg"), name: String(head.name ?? "Page"), route: String(head.route ?? "/"), ...head, root: roots[0]! } as Page;
}

/** Parse a whole project (or just pages: project settings default to `base`). */
export function parseProject(text: string, opts: ParseOptions & { base?: Partial<Project> } = {}): Project {
  const lines = text.replace(/\r/g, "").split("\n");
  const p: Record<string, unknown> = { ...(opts.base ? JSON.parse(JSON.stringify(opts.base)) : {}) };
  const pages: Page[] = [];
  let cur: { head: Record<string, unknown>; start: number; body: string[] } | null = null;
  const flush = () => { if (cur) pages.push(parsePage(cur.head, cur.body.join("\n"), opts, cur.start)); cur = null; };
  lines.forEach((l, i) => {
    if (l.startsWith("@wren")) return;
    if (l.startsWith("@") && !cur) {
      const sp = l.indexOf(" ");
      try { p[l.slice(1, sp)] = JSON.parse(l.slice(sp + 1)); } catch { throw new WrenMLError(i + 1, `bad project setting ${l.slice(0, 30)}`); }
      return;
    }
    if (l.startsWith("page ") || l === "page") {
      flush();
      let head: Record<string, unknown> = {};
      try { head = l.length > 5 ? JSON.parse(l.slice(5)) as Record<string, unknown> : {}; } catch { throw new WrenMLError(i + 1, "bad page header"); }
      cur = { head, start: i + 1, body: [] };
      return;
    }
    if (!l.trim()) return;
    if (!cur) throw new WrenMLError(i + 1, "layer outside a page");
    (cur as { body: string[] }).body.push(l);
  });
  flush();
  p.pages = pages.length ? pages : (p.pages ?? []);
  return p as unknown as Project;
}
