import { createProject } from "../../core/src/project.ts";
import { addPage } from "../../core/src/ops.ts";
import { setAuthEnabled } from "../../core/src/auth.ts";
import { validateProject, hasErrors } from "../../core/src/validate.ts";
import type { Node } from "../../core/src/types.ts";
import { parseNodes } from "./wrenml.ts";

/**
 * v2.0a: how close a model's WrenML is to the answer.
 *  parse     it parses as WrenML (one root layer)
 *  valid     Wren's own validator has no errors for it
 *  structure layer types in order, with depth (LCS ratio)
 *  facts     every prop / style / binding as a fact, F1 between the two bags
 *  score     0 unless it parses; then 0.1 valid + 0.35 structure + 0.55 facts (exact = 1)
 */
export interface Score { parse: boolean; valid: boolean; exact: boolean; structure: number; facts: number; score: number; error?: string }

function shape(n: Node, d = 0, out: string[] = []): string[] { out.push(`${d}:${n.type}`); for (const c of n.children ?? []) shape(c, d + 1, out); return out; }
function facts(n: Node, out: string[] = []): string[] {
  const t = n.type;
  out.push(t);
  for (const [k, v] of Object.entries(n.props ?? {})) out.push(`${t}|${k}=${JSON.stringify(v)}`);
  for (const [k, v] of Object.entries(n.style ?? {})) out.push(`${t}|.${k}=${JSON.stringify(v)}`);
  for (const [k, v] of Object.entries(n.bind ?? {})) out.push(`${t}|@${k}=${v}`);
  for (const [bp, s] of Object.entries(n.responsive ?? {})) for (const [k, v] of Object.entries(s ?? {})) out.push(`${t}|${bp}.${k}=${JSON.stringify(v)}`);
  for (const c of n.children ?? []) facts(c, out);
  return out;
}
function lcs(a: string[], b: string[]): number {
  if (!a.length || !b.length) return 0;
  let prev = new Array<number>(b.length + 1).fill(0);
  for (let i = 1; i <= a.length; i++) {
    const cur = new Array<number>(b.length + 1).fill(0);
    for (let j = 1; j <= b.length; j++) cur[j] = a[i - 1] === b[j - 1] ? prev[j - 1]! + 1 : Math.max(prev[j]!, cur[j - 1]!);
    prev = cur;
  }
  return prev[b.length]!;
}
function f1(a: string[], b: string[]): number {
  const m = new Map<string, number>();
  for (const x of b) m.set(x, (m.get(x) ?? 0) + 1);
  let hit = 0;
  for (const x of a) { const k = m.get(x) ?? 0; if (k > 0) { hit++; m.set(x, k - 1); } }
  if (!a.length || !b.length) return a.length === b.length ? 1 : 0;
  const p = hit / a.length, r = hit / b.length;
  return p + r ? (2 * p * r) / (p + r) : 0;
}
import { extractWrenML } from "./extract.ts";
export { extractWrenML };
const norm = (n: Node): Node => ({ ...n, id: "", children: n.children?.map(norm), ...(n.rules ? { rules: n.rules.map(({ id: _i, ...r }) => r as never) } : {}) });

export function scoreWrenML(predicted: string, gold: string): Score {
  const g = parseNodes(gold)[0]!;
  let p: Node;
  try {
    const roots = parseNodes(extractWrenML(predicted));
    if (roots.length !== 1) throw new Error(`${roots.length} root layers`);
    p = roots[0]!;
  } catch (e) {
    return { parse: false, valid: false, exact: false, structure: 0, facts: 0, score: 0, error: (e as Error).message };
  }
  let proj = createProject("score");
  // v2.5e the pages the original project had (the answer's links point at them): only invented routes count against it.
  const routes = new Set<string>();
  const seen = (n: Node) => { for (const [k, v] of Object.entries(n.props ?? {})) if ((k === "to" || k.endsWith("To")) && typeof v === "string" && v.startsWith("/")) routes.add(v.split(/[?#]/)[0]!); n.children?.forEach(seen); };
  seen(g);
  for (const r of routes) if (!proj.pages.some((pg) => pg.route === r)) proj = addPage(proj, r.slice(1) || "Home", r);
  // …and its sign-in, when the answer's own steps sign people in or out (a project setting, not the layers' job).
  if (/"kind":"sign(In|Out)"|"type":"[^"]*\.(sign[A-Z]\w*|account\w*|userMenu)"/.test(JSON.stringify(g))) {
    proj = setAuthEnabled(proj, true);
    for (const r of [proj.auth!.signInRoute, proj.auth!.resetRoute]) if (r && !proj.pages.some((pg) => pg.route === r)) proj = addPage(proj, r.slice(1), r);
  }
  proj.pages[0]!.root.children = [p];
  const valid = !hasErrors(validateProject(proj));
  const sa = shape(p), sb = shape(g);
  const structure = lcs(sa, sb) / Math.max(sa.length, sb.length);
  const fa = f1(facts(p), facts(g));
  const exact = JSON.stringify(norm(p)) === JSON.stringify(norm(g));
  return { parse: true, valid, exact, structure, facts: fa, score: exact ? 1 : 0.1 * +valid + 0.35 * structure + 0.55 * fa };
}
export function summarize(scores: Score[]) {
  const avg = (f: (s: Score) => number) => (scores.length ? scores.reduce((a, s) => a + f(s), 0) / scores.length : 0);
  return { n: scores.length, parse: avg((s) => +s.parse), valid: avg((s) => +s.valid), exact: avg((s) => +s.exact), structure: avg((s) => s.structure), facts: avg((s) => s.facts), score: avg((s) => s.score) };
}
