import type { Effects, EffectsOverride, Node, Project } from "./types.ts";
import { cascadeOf } from "./breakpoints.ts";
import { findNode } from "./walk.ts";
import { mapAll, setEffects } from "./ops.ts";

/**
 * v1.0e per-breakpoint effects. Effects cascade exactly like styles: desktop is the base, each breakpoint's
 * override applies there and on narrower ones ("max") / wider ones ("min"). An override value of null switches
 * that effect off there ("no parallax on phones"); any other value replaces it ("slower loop on tablets").
 */

type BpProject = Pick<Project, "breakpoints"> | null | undefined;
const KEYS_OF = (o: object) => Object.keys(o) as (keyof Effects)[];
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

export const hasResponsiveFx = (n: Pick<Node, "responsiveEffects">): boolean =>
  !!n.responsiveEffects && Object.values(n.responsiveEffects).some((o) => !!o && Object.keys(o).length > 0);

function applyOverride(base: Effects, o: EffectsOverride | undefined): Effects {
  if (!o) return base;
  const out: Effects = { ...base };
  for (const k of KEYS_OF(o)) {
    const v = o[k];
    if (v === null) delete out[k];
    else if (v !== undefined) (out as Record<string, unknown>)[k] = v;
  }
  return out;
}

/** The effects a layer has on a breakpoint (desktop = its own effects). */
export function effectsAt(n: Pick<Node, "effects" | "responsiveEffects">, bp: string, p?: BpProject): Effects {
  let e: Effects = { ...(n.effects ?? {}) };
  if (bp === "desktop" || !n.responsiveEffects) return e;
  for (const c of cascadeOf(p, bp)) e = applyOverride(e, n.responsiveEffects[c.id]);
  return e;
}

/** What a breakpoint inherits before its own override (the cascade above it). */
function inheritedAt(n: Pick<Node, "effects" | "responsiveEffects">, bp: string, p?: BpProject): Effects {
  let e: Effects = { ...(n.effects ?? {}) };
  for (const c of cascadeOf(p, bp)) if (c.id !== bp) e = applyOverride(e, n.responsiveEffects?.[c.id]);
  return e;
}

/** Every effect the layer has on any breakpoint (for structure: split text, scene wrappers, runtime). */
export function effectsUnion(n: Pick<Node, "effects" | "responsiveEffects">): Effects {
  const out: Effects = { ...(n.effects ?? {}) };
  for (const o of Object.values(n.responsiveEffects ?? {})) {
    if (!o) continue;
    for (const k of KEYS_OF(o)) {
      const v = o[k];
      if (v === null || v === undefined) continue;
      if (k === "appear" && out.appear && v && typeof v === "object") { out.appear = { ...(v as Effects["appear"])!, split: (v as NonNullable<Effects["appear"]>).split ?? out.appear.split }; continue; }
      if (out[k] === undefined) (out as Record<string, unknown>)[k] = v;
    }
  }
  return out;
}

/** Which effects a breakpoint changes ("off" = switched off there). */
export function overriddenFx(n: Pick<Node, "responsiveEffects">, bp: string): Partial<Record<keyof Effects, "changed" | "off">> {
  const o = n.responsiveEffects?.[bp];
  const out: Partial<Record<keyof Effects, "changed" | "off">> = {};
  if (o) for (const k of KEYS_OF(o)) if (o[k] !== undefined) out[k] = o[k] === null ? "off" : "changed";
  return out;
}

/**
 * Edit effects on a breakpoint. On desktop this is setEffects; elsewhere the patch lands in that breakpoint's
 * override: undefined switches an inherited effect off there (null), values equal to what it inherits are dropped.
 */
export function setBreakpointEffects(p: Project, id: string, bp: string, patch: Partial<Effects>): Project {
  if (bp === "desktop") return setEffects(p, id, patch);
  const hit = findNode(p, id);
  if (!hit) throw new Error(`Node not found: ${id}`);
  const inherited = inheritedAt(hit.node, bp, p);
  return mapAll(p, (n) => {
    if (n.id !== id) return n;
    const o: EffectsOverride = { ...(n.responsiveEffects?.[bp] ?? {}) };
    for (const k of KEYS_OF(patch)) {
      const v = patch[k];
      const from = inherited[k];
      if (v === undefined) { if (from === undefined) delete o[k]; else (o as Record<string, unknown>)[k] = null; }
      else if (same(v, from)) delete o[k];
      else (o as Record<string, unknown>)[k] = v;
    }
    const all = { ...(n.responsiveEffects ?? {}) };
    if (Object.keys(o).length) all[bp] = o; else delete all[bp];
    const out: Node = { ...n, responsiveEffects: all };
    if (!Object.keys(all).length) delete out.responsiveEffects;
    return out;
  });
}

/** Drop a breakpoint's effect overrides (all, or just some effects) so it follows the wider breakpoint again. */
export function resetBreakpointEffects(p: Project, id: string, bp: string, keys?: (keyof Effects)[]): Project {
  return mapAll(p, (n) => {
    if (n.id !== id || !n.responsiveEffects?.[bp]) return n;
    const all = { ...n.responsiveEffects };
    if (keys?.length) { const o = { ...all[bp]! }; for (const k of keys) delete o[k]; if (Object.keys(o).length) all[bp] = o; else delete all[bp]; }
    else delete all[bp];
    const out: Node = { ...n, responsiveEffects: all };
    if (!Object.keys(all).length) delete out.responsiveEffects;
    return out;
  });
}
