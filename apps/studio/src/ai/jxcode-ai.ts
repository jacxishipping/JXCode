import { create } from "zustand";
import { parseCss, printCss } from "../../../../packages/ai/src/css.ts";
import { parseNodes } from "../../../../packages/ai/src/wrenml.ts";
import { repairNodes } from "../../../../packages/ai/src/repair.ts";
import { ownConvert, useOwn } from "./own-model.ts";
import { coreRegistry, newId, type Node } from "../../../../packages/core/src/index.ts";
import { collabAuth } from "../account/cloud.ts";
import { jsxOf, sectionsOf } from "./jsx-split.ts";

/**
 * v2.0d JXCode AI in the studio: React → layers through JXCode Coder (our model, on the JXCode Connect server).
 * Pages are cut into sections; each goes with only the CSS it uses; what comes back is checked before it touches
 * the project (fresh ids, block types JXCode knows).
 */
export type AiState = "unknown" | "signed-out" | "soon" | "on" | "error";
export const useAi = create<{ state: AiState; model: string; checked: number }>(() => ({ state: "unknown", model: "", checked: 0 }));

async function call(path: string, body?: unknown): Promise<Response> {
  const a = collabAuth();
  if (!a) throw Object.assign(new Error("Sign in to JXCode to use JXCode AI"), { code: "signed-out" });
  return fetch(`${a.base}/account/ai/${path}`, { method: body ? "POST" : "GET", headers: { Authorization: `Bearer ${a.session}`, Accept: "application/json", ...(body ? { "Content-Type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
}
export async function checkAi(force = false): Promise<AiState> {
  const s = useAi.getState();
  const own = useOwn.getState();
  if (own.on) { useAi.setState({ state: "on", model: own.model, checked: Date.now() }); return "on"; } // v2.5e your own model: no account needed
  if (!force && s.state !== "unknown" && Date.now() - s.checked < 60_000) return s.state;
  if (!collabAuth()) { useAi.setState({ state: "signed-out", checked: Date.now() }); return "signed-out"; }
  try {
    const r = await call("status");
    const j = (await r.json().catch(() => ({}))) as { on?: boolean; model?: string };
    const state: AiState = r.ok && j.on ? "on" : r.ok || r.status === 404 ? "soon" : "error";
    useAi.setState({ state, model: j.model ?? "", checked: Date.now() });
    return state;
  } catch { useAi.setState({ state: "error", checked: Date.now() }); return "error"; }
}

/** Only the rules a section's classes use (plus the ones that aren't about classes at all). */
export function cssFor(section: string, css: string): string {
  if (!css.trim()) return "";
  const classes = new Set<string>();
  for (const m of section.matchAll(/className=(?:"([^"]*)"|'([^']*)'|\{`([^`]*)`\})/g)) for (const c of (m[1] ?? m[2] ?? m[3] ?? "").split(/\s+/)) if (c) classes.add(c);
  const rules = parseCss(css).filter((r) => {
    if (r.raw) return true;
    const used = [...r.selector.matchAll(/\.([\w-]+)/g)].map((m) => m[1]!);
    return !used.length ? !/^(html|body|:root|\*)/.test(r.selector.trim()) : used.some((c) => classes.has(c));
  });
  return printCss(rules, true);
}

const KNOWN = (t: string) => coreRegistry.has(t);
/** Fresh ids everywhere; a block type JXCode doesn't know becomes a stack (its children stay). */
export function settle(n: Node, warn: string[]): Node {
  const known = KNOWN(n.type) || n.type.startsWith("html.");
  if (!known) warn.push(n.type);
  const base: Node = known ? n : { id: "", type: "layout.stack", props: {}, ...(n.style ? { style: n.style } : {}), ...(n.children ? { children: n.children } : {}), name: n.type.split(".").pop() };
  return { ...base, id: newId(base.type.split(".")[1]), children: base.children?.map((c) => settle(c, warn)) };
}

export interface Progress { done: number; total: number; failed: { index: number; message: string }[] }
export interface Converted { nodes: Node[]; failed: { index: number; code: string; message: string }[]; unknown: string[]; sections: number; repaired: { links: number; icons: number } }

export async function convertReact(code: string, css = "", onProgress?: (p: Progress) => void): Promise<Converted> {
  const jsx = jsxOf(code);
  if (!jsx) throw new Error("No JSX found: paste a component (or just its markup)");
  const sections = sectionsOf(jsx);
  const nodes: Node[] = [], failed: Converted["failed"] = [], unknown: string[] = [];
  const repaired = { links: 0, icons: 0 };
  for (let i = 0; i < sections.length; i++) {
    const s = sections[i]!;
    try {
      let wrenml: string;
      if (useOwn.getState().on) wrenml = await ownConvert(s, cssFor(s, css));
      else {
        const r = await call("convert", { jsx: s, css: cssFor(s, css) });
        const j = (await r.json().catch(() => ({}))) as { wrenml?: string; message?: string; error?: string };
        if (!r.ok || !j.wrenml) throw new Error(j.message || `JXCode AI said ${r.status}`);
        wrenml = j.wrenml;
      }
      // v2.5e links and icons the code states plainly are put back / snapped before anything lands.
      const fixed = repairNodes(parseNodes(wrenml), s);
      repaired.links += fixed.links; repaired.icons += fixed.icons;
      for (const n of fixed.nodes) nodes.push(settle(n, unknown));
    } catch (e) {
      const err = e as Error & { code?: string };
      failed.push({ index: i, code: s, message: err.message });
      if (err.code === "signed-out" || /Couldn't reach/.test(err.message)) break;
    }
    onProgress?.({ done: i + 1, total: sections.length, failed: failed.map(({ index, message }) => ({ index, message })) });
  }
  return { nodes, failed, unknown: [...new Set(unknown)], sections: sections.length, repaired };
}
