import { LANGUAGES } from "./languages.ts";
import type { LanguageId, Node, Project } from "./types.ts";

/**
 * v1.1v: every piece of hand-written code in a project, and what happens to it in each language. Wren's own layers
 * convert to every language; code you wrote yourself can't be translated, so it's flagged instead of silently
 * dropped: kept as written, shown in a web view, drawn once as static markup, kept on the website only, or in
 * need of a rewrite.
 */
export type CustomKind = "code-component" | "html-embed" | "layer-css" | "site-css" | "head-code" | "page-head" | "hand-written";
export interface CustomPiece {
  id: string;
  kind: CustomKind;
  /** What it's called in the studio ("Pricing widget", "Hero: CSS rules", "Site stylesheet"). */
  name: string;
  /** The layer it sits on (code component copies, embeds, layer CSS), to select it. */
  nodeId?: string;
  pageId?: string;
  /** Lines of code. */
  lines: number;
}
export type CustomFate = "kept" | "web-view" | "static" | "web-only" | "left-out" | "rewrite";
export interface CustomFlag extends CustomPiece { fate: CustomFate; note: string }

export const FATE_LABEL: Record<CustomFate, string> = { kept: "Kept as written", "web-view": "Web view", static: "Static markup", "web-only": "Website only", "left-out": "Left out", rewrite: "Needs a rewrite" };
export const KIND_LABEL: Record<CustomKind, string> = { "code-component": "Code component", "html-embed": "HTML embed", "layer-css": "Layer CSS", "site-css": "Site stylesheet", "head-code": "Head + body code", "page-head": "Page head tags", "hand-written": "Hand-written code" };

const count = (s: string | undefined) => (s ?? "").trim() ? (s ?? "").trim().split("\n").length : 0;

function* walk(n: Node, pageId: string): Generator<{ node: Node; pageId: string }> {
  yield { node: n, pageId };
  for (const c of n.children ?? []) yield* walk(c, pageId);
}

const nameOf = (n: Node) => (typeof n.name === "string" && n.name.trim() ? n.name.trim() : "");

export function customCodeIn(p: Project): CustomPiece[] {
  const out: CustomPiece[] = [];
  const roots = [...p.pages.map((pg) => ({ root: pg.root, pageId: pg.id, where: pg.name })), ...(p.components ?? []).map((c) => ({ root: c.root, pageId: `cmp:${c.id}`, where: c.name }))];
  const usedCode = new Map<string, { nodeId: string; pageId: string }>();
  const cssOf = new Map<string, { first: string; where: string; layers: number; lines: number }>();
  for (const r of roots) {
    for (const { node, pageId } of walk(r.root, r.pageId)) {
      if (node.type === "code.component") {
        const id = String(node.props.component ?? "");
        if (!usedCode.has(id)) usedCode.set(id, { nodeId: node.id, pageId });
      }
      if (node.type === "element.html") out.push({ id: `html:${node.id}`, kind: "html-embed", name: nameOf(node) || `HTML embed on ${r.where}`, nodeId: node.id, pageId, lines: count(String(node.props.code ?? "")) });
      const css = count(node.style?.css) + (node.rules ?? []).reduce((n, rule) => n + count(rule.css) + 1, 0);
      if (css) { const g = cssOf.get(r.pageId) ?? { first: node.id, where: r.where, layers: 0, lines: 0 }; g.layers++; g.lines += css; cssOf.set(r.pageId, g); }
    }
  }
  // Layer CSS: one entry per page (or component), pointing at its first layer with CSS.
  for (const [pageId, g] of cssOf) out.push({ id: `css:${pageId}`, kind: "layer-css", name: `${g.where}: CSS on ${g.layers} layer${g.layers === 1 ? "" : "s"}`, nodeId: g.first, pageId, lines: g.lines });
  for (const c of p.codeComponents ?? []) {
    const use = usedCode.get(c.id);
    out.unshift({ id: `code:${c.id}`, kind: "code-component", name: c.name, ...(use ? { nodeId: use.nodeId, pageId: use.pageId } : {}), lines: count(c.source) });
  }
  if (count(p.site?.css)) out.push({ id: "site:css", kind: "site-css", name: "Site stylesheet", lines: count(p.site?.css) });
  const head = count(p.site?.headCode) + count(p.site?.bodyCode);
  if (head) out.push({ id: "site:head", kind: "head-code", name: "Head + body code", lines: head });
  for (const pg of p.pages) if (count(pg.meta?.head)) out.push({ id: `head:${pg.id}`, kind: "page-head", name: `${pg.name}: head tags`, pageId: pg.id, lines: count(pg.meta?.head) });
  for (const c of p.customCode ?? []) out.push({ id: `hand:${c.id}`, kind: "hand-written", name: `${c.name} (${LANGUAGES[c.language]?.label ?? c.language})`, lines: count(c.source) });
  return out;
}

type Family = "react" | "web" | "markdown" | "native";
function familyOf(p: Project, lang: LanguageId): Family {
  if (lang === "react-native" || lang === "swift" || lang === "kotlin") return "native";
  if (lang === "markdown") return "markdown";
  if ((lang === "typescript" || lang === "javascript") && !["vue", "svelte", "angular"].includes(String(p.targets.framework ?? "react"))) return "react";
  return "web";
}

/** What each piece of custom code becomes in `lang`. */
export function flagCustomCode(p: Project, lang: LanguageId = p.targets.language): CustomFlag[] {
  const fam = familyOf(p, lang);
  const label = (LANGUAGES[lang]?.label ?? lang).replace(/ \(React\)$/, "");
  const fw = (lang === "typescript" || lang === "javascript") && fam === "web" ? String(p.targets.framework) : "";
  const target = fw ? fw.charAt(0).toUpperCase() + fw.slice(1) : label;
  const on = lang === "swift" ? "on iOS" : lang === "kotlin" ? "on Android" : "on iOS + Android";
  return customCodeIn(p).map((c): CustomFlag => {
    const f = (fate: CustomFate, note: string): CustomFlag => ({ ...c, fate, note });
    switch (c.kind) {
      case "code-component":
        if (fam === "react") return f("kept", lang === "javascript" ? "Ships as its own .jsx file, types taken out" : "Ships as its own .tsx file, exactly as written");
        if (fam === "native") return f("web-view", `Shown ${on} in a web view from the published website; the website keeps it as React`);
        if (fam === "markdown") return f("static", "Its text is read into the Markdown once; nothing interactive");
        return f("static", `Drawn once as plain markup: its React code doesn't run in ${target}`);
      case "html-embed":
        if (fam === "markdown") return f("left-out", "Markdown pages leave embeds out");
        if (fam === "native") return f("web-view", `Shown ${on} in a web view`);
        return f("kept", "Goes into the page as written");
      case "layer-css":
      case "site-css":
        if (fam === "markdown") return f("left-out", "Markdown has no styles");
        if (fam === "native") return f("web-only", `The website keeps it; ${on} the layers use their own styles`);
        return f("kept", "Goes into the stylesheet as written");
      case "head-code":
      case "page-head":
        if (fam === "markdown") return f("left-out", "Markdown pages have no <head>");
        if (fam === "native") return f("web-only", `Only on the website: apps have no <head>`);
        return f("kept", "Goes into every page's <head> / <body> as written");
      case "hand-written": {
        const own = (p.customCode ?? []).find((x) => `hand:${x.id}` === c.id);
        return own?.language === lang ? f("kept", "Already in this language") : f("rewrite", `Written in ${LANGUAGES[own?.language ?? lang]?.label ?? "another language"}: rewrite it in ${label} before publishing`);
      }
    }
  });
}
