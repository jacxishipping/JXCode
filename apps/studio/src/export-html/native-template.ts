import { NATIVE_BIND } from "../runtime/Renderer.tsx";
import type { NodeSpec } from "./app.ts";

/**
 * v1.1t (framework round two): a drawn page written as the framework's own template. The static markup stays as
 * Wren draws it, but everything that changes is the framework's job now:
 *   Show when  → v-if / {#if} / @if          (rules on form answers or the signed-in person stay with the runtime)
 *   live values → {{ }} / {…} / [attr.x]     (text, labels, image src + alt bound to variables or formulas)
 *   lists       → v-for / {#each} / @for      (repeaters over list variables + collection lists, one row as template)
 *   row links   → :href / href={…} / [attr.href] filled from the row ("/blog/:slug")
 *   components  → <FeatureCard title="…" /> / <wren-feature-card> (v1.1u: project components with text, image + link
 *                 props become the framework's own components; copies pass their props, per row inside lists)
 * All of it reads Wren's engine through `w` (src/wren/use), which re-renders when variables change.
 */
export type Dialect = "vue" | "svelte" | "angular";

interface Syntax {
  text(expr: string): string;
  attr(name: string, expr: string): string;
  when(expr: string, body: string): string;
  each(list: string, body: string): string;
  escText(s: string): string;
  escAttr(s: string): string;
}

const html = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
/** An expression inside a double-quoted attribute (Vue + Angular read attribute values as HTML first). */
const ex = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
const q = (s: string) => `'${s.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;

const SYNTAX: Record<Dialect, Syntax> = {
  vue: {
    text: (e) => `{{ ${e} }}`,
    attr: (n, e) => ` :${n}="${ex(e)}"`,
    when: (e, b) => `<template v-if="${e}">${b}</template>`,
    each: (l, b) => `<template v-for="(item, i) in ${l}" :key="i">${b}</template>`,
    escText: (s) => html(s).replace(/\{\{/g, "{{ '{{' }}"),
    escAttr: (s) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;"),
  },
  svelte: {
    text: (e) => `{${e}}`,
    attr: (n, e) => ` ${n}={${e}}`,
    when: (e, b) => `{#if ${e}}${b}{/if}`,
    each: (l, b) => `{#each ${l} as item, i}${b}{/each}`,
    escText: (s) => html(s).replace(/\{/g, "&#123;").replace(/\}/g, "&#125;"),
    escAttr: (s) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/\{/g, "&#123;").replace(/\}/g, "&#125;"),
  },
  angular: {
    text: (e) => `{{ ${e} }}`,
    attr: (n, e) => ` [attr.${n}]="${ex(e)}"`,
    when: (e, b) => `@if (${e}) {${b}}`,
    each: (l, b) => `@for (item of ${l}; track $index; let i = $index) {${b}}`,
    escText: (s) => html(s).replace(/\{/g, "&#123;").replace(/\}/g, "&#125;").replace(/@/g, "&#64;"),
    escAttr: (s) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/\{/g, "&#123;").replace(/\}/g, "&#125;").replace(/@/g, "&#64;"),
  },
};

const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);
const ROW = /\bitem\b|\bindex\b/;
const rowBound = (b: string) => b === "item" || b === "index" || b.startsWith("item.") || (b.startsWith("=") && ROW.test(b));
const live = (b: string) => b.startsWith("state.") || (b.startsWith("=") && !ROW.test(b));

export interface NativeStats { conditions: number; values: number; loops: number; kept: number; components?: number; inlined?: number; approx?: number }

/** v1.1u: a project component written as a framework component. */
export interface CompTpl {
  id: string;
  /** Vue / Svelte: the import name; Angular: the class name without "Component". */
  name: string;
  /** Angular selector. */
  selector: string;
  props: { key: string; ident: string; fallback: string }[];
  /** The master drawn alone, a token where each prop's value goes. */
  markup: string;
  tokens: Map<string, string>;
}
export interface NativeCtx { comps?: Map<string, CompTpl>; used?: Set<string> }

const TOKEN = /xWrenProp\d+x/g;
/** Text split at prop tokens: literal pieces + identifiers. */
function pieces(s: string, tokens: Map<string, string>): ({ lit: string } | { id: string })[] {
  const out: ({ lit: string } | { id: string })[] = [];
  let at = 0;
  for (const m of s.matchAll(TOKEN)) {
    const id = tokens.get(m[0]);
    if (!id) continue;
    if (m.index! > at) out.push({ lit: s.slice(at, m.index) });
    out.push({ id }); at = m.index! + m[0].length;
  }
  if (at < s.length) out.push({ lit: s.slice(at) });
  return out;
}
const parse = (markup: string) => new DOMParser().parseFromString(`<!doctype html><body><div id="wren-root">${markup}</div>`, "text/html").getElementById("wren-root")!;
const compRootOf = (markup: string) => parse(markup).querySelector("wren-c")?.firstElementChild ?? null;

function serializer(dialect: Dialect, nodes: Record<string, NodeSpec>, stats: NativeStats, ctx: NativeCtx, tok: Map<string, string> | null, compRoot: Element | null) {
  const S = SYNTAX[dialect];
  const args = (loop: boolean) => (loop ? ", item, i" : "");

  const kids = (e: Element, loop: boolean) => Array.from(e.childNodes).map((c) => node(c, loop)).join("");
  function node(c: ChildNode, loop: boolean): string {
    if (c.nodeType === 3) {
      const t = c.textContent ?? "";
      if (tok && TOKEN.test(t)) { TOKEN.lastIndex = 0; return pieces(t, tok).map((p) => ("lit" in p ? S.escText(p.lit) : S.text(p.id))).join(""); }
      TOKEN.lastIndex = 0;
      return S.escText(t);
    }
    if (c.nodeType !== 1) return "";
    return el(c as Element, loop);
  }

  function el(e: Element, loop: boolean): string {
    const tag = e.localName;
    if (tag === "wren-c") return instance(e, loop);
    if (tag === "wren-if" && e.hasAttribute("data-native")) {
      stats.conditions++;
      return S.when(`w.show(${q(e.getAttribute("data-wif") ?? "")}${args(loop)})`, kids(e, loop));
    }
    if (tag === "wren-if") stats.kept++;
    const each = e.getAttribute("data-each");
    const wid = e.getAttribute("data-wid");
    const spec = wid ? nodes[wid] : undefined;
    // Bound props this layer type can show natively (row values only inside a loop).
    const handled = spec?.bind ? Object.entries(spec.bind).filter(([k, b]) => (NATIVE_BIND[spec.type] ?? []).includes(k) && typeof b === "string" && (live(b) || (loop && rowBound(b)))) : [];
    const isRoot = !!compRoot && e === compRoot;
    let attrs = isRoot && dialect === "svelte" ? " {...rest}" : "";
    for (const a of Array.from(e.attributes)) {
      if (a.name === "data-each" || a.name === "data-route" || a.name === "data-native") continue;
      if (a.name === "href" && loop && e.hasAttribute("data-route")) { attrs += S.attr("href", `w.route(${q(e.getAttribute("data-route")!)}, item)`); continue; }
      if (handled.some(([k]) => k === a.name)) continue;
      if (isRoot && a.name === "class" && dialect === "svelte") { attrs += ` class="${S.escAttr(a.value)} {cls}"`; continue; }
      if (tok && TOKEN.test(a.value)) {
        TOKEN.lastIndex = 0;
        // A prop's value inside an attribute (an image's src, a link's href): the attribute becomes an expression.
        const expr = pieces(a.value, tok).map((p) => ("lit" in p ? q(p.lit) : p.id)).join(" + ");
        attrs += dialect === "angular" ? ` [attr.${a.name}]="${ex(expr)}"` : dialect === "vue" ? ` :${a.name}="${ex(expr)}"` : ` ${a.name}={${expr}}`;
        continue;
      }
      TOKEN.lastIndex = 0;
      attrs += a.value === "" && !a.name.startsWith("data-") && a.name !== "alt" && a.name !== "value" ? ` ${a.name}` : ` ${a.name}="${S.escAttr(a.value)}"`;
    }
    if (isRoot && dialect === "svelte" && !e.hasAttribute("class")) attrs += " class={cls}";
    if (isRoot && dialect === "angular") attrs += ` [class]="cls"`;
    let textKey: string | null = null;
    for (const [k] of handled) {
      if (k === "text" || k === "label") textKey = k;
      else attrs += S.attr(k, `w.value(${q(wid!)}, ${q(k)}${args(loop)})`);
    }
    if (handled.length) { attrs += " data-wn"; stats.values += handled.length; }
    if (VOID.has(tag)) return `<${tag}${attrs}>`;
    let body: string;
    if (each) {
      stats.loops++;
      const row = Array.from(e.children).find((c) => c.localName === "wren-row");
      const empty = Array.from(e.children).find((c) => c.localName === "wren-empty");
      const list = `w.rows(${q(each)})`;
      body = S.each(list, row ? kids(row, true) : "") + (empty ? S.when(`!${list}.length`, kids(empty, loop)) : "");
    } else if (textKey) {
      // The text goes where the layer draws it: down through single wrappers (a link's <a>), not into split-word spans.
      let target: Element = e;
      while (target.children.length === 1 && !Array.from(target.childNodes).some((n) => n.nodeType === 3 && n.textContent?.trim()) && !target.children[0]!.classList.contains("nb-split")) target = target.children[0]!;
      const expr = S.text(`w.value(${q(wid!)}, ${q(textKey)}${args(loop)})`);
      body = target === e ? expr : wrapDown(e, target, expr, loop);
    } else body = kids(e, loop);
    return `<${tag}${attrs}>${body}</${tag}>`;
  }

  /** e's children, with `target`'s content swapped for expr (target is a single-child descendant of e). */
  function wrapDown(e: Element, target: Element, expr: string, loop: boolean): string {
    const child = e.children[0]!;
    if (child === target) {
      const inner = el(Object.assign(child.cloneNode(false) as Element), loop);
      return inner.replace(new RegExp(`></${child.localName}>$`), `>${expr}</${child.localName}>`);
    }
    const shell = el(child.cloneNode(false) as Element, loop);
    return shell.replace(new RegExp(`></${child.localName}>$`), `>${wrapDown(child, target, expr, loop)}</${child.localName}>`);
  }

  /** A component copy: the framework component's tag with this copy's props, or (when it doesn't match) as drawn. */
  function instance(e: Element, loop: boolean): string {
    const info = ctx.comps?.get(e.getAttribute("data-c") ?? "");
    const inst = e.firstElementChild;
    const tplRoot = info ? compRootOf(info.markup) : null;
    if (!info || !tplRoot || !inst || e.children.length !== 1) { stats.inlined = (stats.inlined ?? 0) + 1; return kids(e, loop); }
    const iid = e.getAttribute("data-i") ?? "";
    let shown: Record<string, string> = {};
    try { shown = JSON.parse(e.getAttribute("data-v") || "{}") as Record<string, string>; } catch { /* drawn values only */ }
    const spec = nodes[iid];
    const bound = (key: string) => { const b = spec?.bind?.[`values.${key}`]; return typeof b === "string" && (live(b) || (loop && rowBound(b))) ? b : null; };
    // What this copy adds on its root: its own classes (variant, styles, effects) + attributes (motion, active/disabled).
    const tCls = new Set(Array.from(tplRoot.classList));
    const cls = Array.from(inst.classList).filter((c) => !tCls.has(c));
    const extra: Record<string, string> = {};
    for (const a of Array.from(inst.attributes)) {
      if (a.name === "class") continue;
      const t = tplRoot.getAttribute(a.name);
      if (t !== null && TOKEN.test(t)) { TOKEN.lastIndex = 0; continue; }
      TOKEN.lastIndex = 0;
      if (t !== a.value) extra[a.name] = a.value;
    }
    // It must draw exactly like the component would with these values; a copy that doesn't stays as drawn
    // (inside a list, where its values change per row, it's written as the component anyway).
    if (!sameAs(tplRoot, inst, info, shown, cls, extra)) {
      if (!(loop && info.props.some((p) => { const b = bound(p.key); return !!b && rowBound(b); }))) { stats.inlined = (stats.inlined ?? 0) + 1; return kids(e, loop); }
      stats.approx = (stats.approx ?? 0) + 1;
    }
    stats.components = (stats.components ?? 0) + 1;
    ctx.used?.add(info.id);
    let out = "";
    for (const p of info.props) {
      const b = bound(p.key);
      if (b) { const expr = `w.value(${q(iid)}, ${q(`values.${p.key}`)}${args(loop)})`; out += dialect === "vue" ? ` :${p.ident}="${ex(expr)}"` : dialect === "svelte" ? ` ${p.ident}={${expr}}` : ` [${p.ident}]="${ex(expr)}"`; continue; }
      const v = shown[p.key] ?? "";
      if (v !== p.fallback) out += ` ${p.ident}="${S.escAttr(v)}"`;
    }
    if (cls.length) out += ` ${dialect === "vue" ? "class" : "cls"}="${S.escAttr(cls.join(" "))}"`;
    const ex2 = Object.entries(extra);
    if (dialect === "angular") { if (ex2.length) out += ` [attrs]="${ex(`{ ${ex2.map(([k, v]) => `${q(k)}: ${q(v)}`).join(", ")} }`)}"`; }
    else for (const [k, v] of ex2) out += v === "" && !k.startsWith("data-") ? ` ${k}` : ` ${k}="${S.escAttr(v)}"`;
    return dialect === "angular" ? `<${info.selector}${out}></${info.selector}>` : `<${info.name}${out} />`;
  }

  return { kids, el };
}

/** Does the component (its template with these values + the copy's extras) draw exactly what the copy drew? */
function sameAs(tplRoot: Element, inst: Element, info: CompTpl, shown: Record<string, string>, cls: string[], extra: Record<string, string>): boolean {
  const byIdent = new Map(info.props.map((p) => [p.ident, shown[p.key] ?? ""]));
  const fill = (s: string) => pieces(s, info.tokens).map((p) => ("lit" in p ? p.lit : byIdent.get(p.id) ?? "")).join("");
  const want = tplRoot.cloneNode(true) as Element;
  const walk = (n: Node) => {
    if (n.nodeType === 3) { n.textContent = fill(n.textContent ?? ""); return; }
    if (n.nodeType !== 1) return;
    for (const a of Array.from((n as Element).attributes)) if (TOKEN.test(a.value)) { TOKEN.lastIndex = 0; (n as Element).setAttribute(a.name, fill(a.value)); } else TOKEN.lastIndex = 0;
    n.childNodes.forEach(walk);
  };
  walk(want);
  for (const c of cls) want.classList.add(c);
  for (const [k, v] of Object.entries(extra)) want.setAttribute(k, v);
  const got = inst.cloneNode(true) as Element;
  const tidy = (n: Node) => {
    for (const c of Array.from(n.childNodes)) {
      if (c.nodeType === 3 && !c.textContent) { c.remove(); continue; }
      if (c.nodeType === 1) { const x = c as Element; x.removeAttribute("aria-current"); if (x.hasAttribute("class")) x.setAttribute("class", Array.from(x.classList).sort().join(" ")); tidy(x); }
    }
  };
  const top = (x: Element) => { x.removeAttribute("aria-current"); if (x.hasAttribute("class")) x.setAttribute("class", Array.from(x.classList).sort().join(" ")); tidy(x); return x; };
  return top(want).isEqualNode(top(got));
}

export function nativeTemplate(markup: string, dialect: Dialect, nodes: Record<string, NodeSpec>, stats: NativeStats = { conditions: 0, values: 0, loops: 0, kept: 0 }, ctx: NativeCtx = {}): string {
  return serializer(dialect, nodes, stats, ctx, null, null).kids(parse(markup), false);
}

/** v1.1u: a component's own template, its props where the master had their values. */
export function componentTemplate(info: CompTpl, dialect: Dialect, nodes: Record<string, NodeSpec>, stats: NativeStats): string {
  const root = compRootOf(info.markup);
  if (!root) return "";
  return serializer(dialect, nodes, stats, {}, info.tokens, root).el(root, false);
}
