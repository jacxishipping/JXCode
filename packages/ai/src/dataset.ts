import { compileReact } from "../../compiler-react/src/index.ts";
import { createProject } from "../../core/src/project.ts";
import { addPage } from "../../core/src/ops.ts";
import { defaultAuth } from "../../core/src/auth.ts";
import { parseToken, resolveToken } from "../../core/src/theme.ts";
import { SECTIONS } from "../../core/src/sections.ts";
import type { Node, Project, Theme } from "../../core/src/types.ts";
import { restyle, type CodeStyle } from "./codestyle.ts";
import { asFile, LIB_STYLES } from "./libstyle.ts";
import { createNode } from "../../core/src/ops.ts";
import { hash, mutate, randomBrand, randomTree, rngFrom, type Rng } from "./mutate.ts";
import { printNode } from "./wrenml.ts";

/**
 * v2.0a dataset factory: React section → WrenML pairs. Ground truth comes from the generator side: we build the
 * layers, Wren's own compiler writes the React, the code is rewritten in a human style, and the layers are the
 * answer. Nothing is labelled by hand and nothing is scraped.
 */
import { askFor, SYSTEM } from "./prompt.ts";
export { SYSTEM };
export interface Sample { id: string; source: string; style: CodeStyle; resolved: boolean; messages: { role: "system" | "user" | "assistant"; content: string }[] }
export interface SampleOpts { theme?: Theme; style?: CodeStyle; resolve?: boolean; file?: boolean; name?: string }

/** The section's JSX + CSS from a one-section project compiled by Wren. */
export function compiledSection(p: Project): { jsx: string; css: string; appCss: string; themeCss: string } {
  const files = compileReact(p).files;
  const page = files["src/pages/HomePage.tsx"]!;
  const body = page.slice(page.indexOf("return (\n") + 9, page.lastIndexOf("\n  );"));
  const lines = body.split("\n");
  const inner = lines.slice(1, -1).map((l) => l.replace(/^ {6}/, "")).join("\n");
  const rootCls = `n-stack_${p.pages[0]!.root.id}`;
  const css = (files["src/styles/nodes.css"] ?? "").split("\n").filter((l) => !l.includes(rootCls) && !l.startsWith("/*")).join("\n");
  return { jsx: inner, css, appCss: files["src/styles/app.css"] ?? "", themeCss: files["src/styles/theme.css"] ?? "" };
}
/** Theme tokens → the values they stand for (the "resolved" style: code with plain px + hex, layers to match). */
function resolveNode(n: Node, theme: Theme): Node {
  const fix = (s: Record<string, unknown> | undefined) => s && Object.fromEntries(Object.entries(s).map(([k, v]) => {
    if (typeof v !== "string" || !parseToken(v as never)) return [k, v];
    const r = resolveToken(theme, v as never);
    if (r === undefined) return [k, v];
    const px = typeof r === "string" && /^-?\d+(\.\d+)?px$/.test(r) ? Number(r.slice(0, -2)) : r;
    return [k, px];
  }));
  return { ...n, style: fix(n.style as Record<string, unknown>) as Node["style"], responsive: n.responsive && Object.fromEntries(Object.entries(n.responsive).map(([bp, s]) => [bp, fix(s as Record<string, unknown>)])) as Node["responsive"], children: n.children?.map((c) => resolveNode(c, theme)) };
}
const STYLES: CodeStyle[] = ["wren", "renamed", "inline", "tailwind"];

export function makeSample(id: string, source: string, node: Node, r: Rng, opts: SampleOpts = {}): Sample | null {
  let p = createProject(randomBrand(r));
  if (opts.theme) p.theme = opts.theme;
  p.pages[0]!.root.children = [node];
  // Links point at pages that exist; sign-in blocks get sign-in turned on (the validator insists, as it should).
  const json = JSON.stringify(node);
  for (const [, route] of json.matchAll(/"to":"(\/[\w\-/]*)"/g)) if (!p.pages.some((pg) => pg.route === route)) p = addPage(p, route!.slice(1) || "Page", route!);
  if (/"type":"block\.(signIn|account|resetPassword)"|"kind":"signIn"/.test(json)) {
    p = { ...p, auth: { ...defaultAuth(), ...(p.auth ?? {}), enabled: true } };
    for (const [k, v] of Object.entries(p.auth!)) if (/Route$/.test(k) && typeof v === "string" && v.startsWith("/") && !p.pages.some((pg) => pg.route === v)) p = addPage(p, k.replace(/Route$/, ""), v);
  }
  let code;
  try { code = compiledSection(p); } catch (e) { if ((globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.WREN_DEBUG_SAMPLES) console.error("compile:", id, String((e as Error).message).split("\n").slice(0, 3).join(" / ")); return null; }
  const style = opts.style ?? STYLES[Math.floor(r() * STYLES.length)]!;
  const resolved = opts.resolve ?? r() < 0.5;
  let out;
  try { out = restyle(code, style, r, { resolve: resolved }); } catch { return null; }
  const target = printNode(resolved ? resolveNode(node, p.theme) : node, { compact: true }).join("\n");
  // v2.5h: library styles bring imports (and styled-components their definitions); a whole file shows them all.
  const jsx = opts.file ? asFile(out.jsx, out.imports ?? [], r, opts.name ?? "Section", out.defs) : out.defs ? `${out.defs}\n\n${out.jsx}` : out.jsx;
  const user = askFor(jsx, out.css);
  return { id, source, style, resolved, messages: [{ role: "system", content: SYSTEM }, { role: "user", content: user }, { role: "assistant", content: target }] };
}

/** Sections held out of training entirely, to measure how the model does on layouts it has never seen. */
export const HOLDOUT = new Set(SECTIONS.filter((s) => hash(s.id) % 9 === 0).map((s) => s.id));

export function* generate(opts: { perSection: number; random: number; seed?: number; themes?: Theme[] }): Generator<Sample & { split: "train" | "val" | "test" }> {
  const seed = opts.seed ?? 1;
  for (const s of SECTIONS) for (let v = 0; v < opts.perSection; v++) {
    const r = rngFrom(hash(`${s.id}:${v}:${seed}`));
    const brand = randomBrand(r);
    let node = s.build({ brand, routes: [{ label: "Work", to: "/work" }, { label: "About", to: "/about" }, { label: "Contact", to: "/contact" }].slice(0, 1 + Math.floor(r() * 3)) });
    if (v > 0) node = mutate(node, r);
    const theme = opts.themes?.length ? opts.themes[Math.floor(r() * opts.themes.length)] : undefined;
    const smp = makeSample(`${s.id}-${v}`, `section:${s.id}`, node, r, { theme });
    if (smp) yield { ...smp, split: HOLDOUT.has(s.id) ? "test" : r() < 0.04 ? "val" : "train" };
  }
  for (let v = 0; v < opts.random; v++) {
    const r = rngFrom(hash(`random:${v}:${seed}`));
    const theme = opts.themes?.length ? opts.themes[Math.floor(r() * opts.themes.length)] : undefined;
    const smp = makeSample(`random-${v}`, "random", randomTree(r), r, { theme });
    if (smp) yield { ...smp, split: v % 25 === 0 ? "test" : v % 25 === 1 ? "val" : "train" };
  }
}

/**
 * v2.5h round two: mostly component-library code (styled-components, MUI, Chakra, shadcn/ui), whole pages of
 * 3-5 sections, and whole files (imports, hooks, a named component); the round-one styles stay in as replay so
 * nothing learned is forgotten. Held-out sections stay held out, pages included.
 */
const R2_OLD: CodeStyle[] = ["wren", "renamed", "inline", "tailwind"];
const r2Style = (r: Rng): CodeStyle => (r() < 0.72 ? LIB_STYLES[Math.floor(r() * LIB_STYLES.length)]! : R2_OLD[Math.floor(r() * R2_OLD.length)]!);
const pascalId = (id: string) => id.split(/[^A-Za-z0-9]+/).filter(Boolean).map((w) => w[0]!.toUpperCase() + w.slice(1)).join("");
export function* generateR2(opts: { perSection: number; random: number; pages: number; seed?: number; themes?: Theme[] }): Generator<Sample & { split: "train" | "val" | "test" }> {
  const seed = opts.seed ?? 2;
  const routes = (r: Rng) => [{ label: "Work", to: "/work" }, { label: "About", to: "/about" }, { label: "Contact", to: "/contact" }, { label: "Pricing", to: "/pricing" }].slice(0, 1 + Math.floor(r() * 4));
  const theme = (r: Rng) => (opts.themes?.length ? opts.themes[Math.floor(r() * opts.themes.length)] : undefined);
  for (const s of SECTIONS) for (let v = 0; v < opts.perSection; v++) {
    const r = rngFrom(hash(`r2:${s.id}:${v}:${seed}`));
    let node = s.build({ brand: randomBrand(r), routes: routes(r) });
    if (v > 0) node = mutate(node, r);
    const smp = makeSample(`r2-${s.id}-${v}`, `section:${s.id}`, node, r, { theme: theme(r), style: r2Style(r), file: r() < 0.4, name: `${pascalId(s.id)}Section` });
    if (smp) yield { ...smp, split: HOLDOUT.has(s.id) ? "test" : r() < 0.04 ? "val" : "train" };
  }
  for (let v = 0; v < opts.random; v++) {
    const r = rngFrom(hash(`r2:random:${v}:${seed}`));
    const smp = makeSample(`r2-random-${v}`, "random", randomTree(r), r, { theme: theme(r), style: r2Style(r), file: r() < 0.3, name: "Block" });
    if (smp) yield { ...smp, split: v % 25 === 0 ? "test" : v % 25 === 1 ? "val" : "train" };
  }
  const held = SECTIONS.filter((s) => HOLDOUT.has(s.id)), open = SECTIONS.filter((s) => !HOLDOUT.has(s.id));
  for (let v = 0; v < opts.pages; v++) {
    const r = rngFrom(hash(`r2:page:${v}:${seed}`));
    const split = v % 20 === 0 ? "test" : v % 20 === 1 ? "val" : "train";
    const pool = split === "test" ? held : open;
    const brand = randomBrand(r), nav = routes(r);
    // 2-4 sections (held-out pages 2-3: only three sections are held out, and long pages don't fit the context).
    const n = split === "test" ? 2 + Math.floor(r() * 2) : 2 + Math.floor(r() * 3);
    // In-page anchors (#faq) need their target on the same page; point them at a real page instead.
    const unanchor = (x: Node): Node => JSON.parse(JSON.stringify(x).replace(/"to":"#[\w-]*"/g, `"to":"${nav[0]!.to}"`)) as Node;
    const kids = Array.from({ length: n }, () => { const s = pool[Math.floor(r() * pool.length)]!; return unanchor(mutate(s.build({ brand, routes: nav }), r)); });
    const page = createNode("layout.stack", { style: { direction: "column", gap: 0 } as Node["style"], children: kids });
    const smp = makeSample(`r2-page-${v}`, split === "test" ? "page:held" : "page", page, r, { theme: theme(r), style: r2Style(r), file: r() < 0.7, name: `${pascalId(brand)}Page` });
    if (smp) yield { ...smp, split };
  }
}
