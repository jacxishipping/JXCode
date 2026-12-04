import type { AnalyticsConfig, Experiment, ExperimentVariant, Node, Project } from "./types.ts";
import type { Issue } from "./validate.ts";
import { newId } from "./walk.ts";
import { toKey, walkSteps } from "./model.ts";

/**
 * v1.0l Analytics + A/B tests. Wren Analytics (first-party, cookieless, on Wren Connect), GA4 + Plausible as extra
 * destinations, a Track event step, and experiments: visitors are split between variants (sticky per browser),
 * layers show per variant through "Show when" rules on ab.<key>, and a goal (event or page) decides the winner.
 */

const bump = (p: Project): Project => ({ ...p, version: p.version + 1 });
export const analyticsOf = (p: Project): AnalyticsConfig => p.analytics ?? {};
const put = (p: Project, a: AnalyticsConfig): Project => bump({ ...p, analytics: a });
export const setAnalytics = (p: Project, patch: Partial<AnalyticsConfig>): Project => put(p, { ...analyticsOf(p), ...patch });
export const experimentsOf = (p: Project): Experiment[] => analyticsOf(p).experiments ?? [];
export const experimentById = (p: Project, id: string) => experimentsOf(p).find((e) => e.id === id);
const putExps = (p: Project, list: Experiment[]) => put(p, { ...analyticsOf(p), experiments: list });

const uniqueKey = (taken: string[], base: string) => { let k = base, i = 2; while (taken.includes(k)) k = `${base}${i++}`; return k; };

export function addExperiment(p: Project, name = "New test"): { project: Project; id: string } {
  const id = newId("exp");
  const key = uniqueKey(experimentsOf(p).map((e) => e.key), toKey(name, "test"));
  const e: Experiment = { id, key, name: name.trim() || "New test", status: "draft", goal: { kind: "event", value: "" },
    variants: [{ key: "a", name: "A (original)", weight: 50 }, { key: "b", name: "B", weight: 50 }] };
  return { project: putExps(p, [...experimentsOf(p), e]), id };
}
export function updateExperiment(p: Project, id: string, patch: Partial<Omit<Experiment, "id">>): Project {
  return putExps(p, experimentsOf(p).map((e) => {
    if (e.id !== id) return e;
    const next = { ...e, ...patch };
    if (patch.name !== undefined && patch.key === undefined && e.status === "draft") next.key = uniqueKey(experimentsOf(p).filter((x) => x.id !== id).map((x) => x.key), toKey(patch.name, "test"));
    return next;
  }));
}
export const removeExperiment = (p: Project, id: string): Project => putExps(p, experimentsOf(p).filter((e) => e.id !== id));

export function addExpVariant(p: Project, id: string): Project {
  const e = experimentById(p, id);
  if (!e || e.variants.length >= 6) return p;
  const key = uniqueKey(e.variants.map((v) => v.key), String.fromCharCode(97 + e.variants.length));
  const each = Math.floor(100 / (e.variants.length + 1));
  return updateExperiment(p, id, { variants: [...e.variants, { key, name: key.toUpperCase(), weight: each }].map((v) => ({ ...v, weight: each })) });
}
export function updateExpVariant(p: Project, id: string, key: string, patch: Partial<ExperimentVariant>): Project {
  const e = experimentById(p, id);
  return e ? updateExperiment(p, id, { variants: e.variants.map((v) => (v.key === key ? { ...v, ...patch, key: v.key } : v)) }) : p;
}
export function removeExpVariant(p: Project, id: string, key: string): Project {
  const e = experimentById(p, id);
  if (!e || e.variants.length <= 2 || e.status !== "draft") return p;
  return updateExperiment(p, id, { variants: e.variants.filter((v) => v.key !== key) });
}
export const startExperiment = (p: Project, id: string, now = Date.now()): Project => updateExperiment(p, id, { status: "running", started: now, winner: undefined, ended: undefined });
/** Done: everyone sees the winner from now on (the rules on ab.<key> keep working). */
export const finishExperiment = (p: Project, id: string, winner: string, now = Date.now()): Project => updateExperiment(p, id, { status: "done", winner, ended: now });

/** The variant a visitor gets: done → winner, draft → the first (original), running → weighted pick by `roll` (0..1). */
export function pickVariant(e: Pick<Experiment, "status" | "winner" | "variants">, roll: number): string {
  if (e.status === "done" && e.winner) return e.winner;
  if (e.status !== "running") return e.variants[0]?.key ?? "a";
  const total = e.variants.reduce((t, v) => t + Math.max(0, v.weight), 0) || 1;
  let at = roll * total;
  for (const v of e.variants) { at -= Math.max(0, v.weight); if (at < 0) return v.key; }
  return e.variants[e.variants.length - 1]!.key;
}

/** Layers whose Show-when rules read this experiment. */
export function experimentUses(p: Project, e: Experiment): Node[] {
  const out: Node[] = [];
  const src = `ab.${e.key}`;
  const walk = (n: Node) => { if ((n.visibleIf ?? []).some((r) => r.source === src || (r.op === "formula" && (r.value ?? "").includes(src)))) out.push(n); (n.children ?? []).forEach(walk); };
  for (const pg of p.pages) walk(pg.root);
  for (const c of p.components ?? []) walk(c.root);
  return out;
}

// ---------------- results ----------------

export interface VariantStats { key: string; visitors: number; conversions: number }
export interface VariantResult extends VariantStats { rate: number; lift: number | null; chanceToBeat: number | null }

/** Standard normal CDF (Abramowitz–Stegun 7.1.26). */
function phi(z: number): number {
  const t = 1 / (1 + 0.3275911 * Math.abs(z) / Math.SQRT2);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-(z * z) / 2);
  return z >= 0 ? (1 + y) / 2 : (1 - y) / 2;
}

/**
 * Conversion rate per variant, lift against the first (original), and the chance each beats the original
 * (normal approximation of the difference in rates). `leader` is set once a variant is ≥95% likely to beat the
 * original with at least 100 visitors on each side; otherwise the test needs more data.
 */
export function abResults(stats: VariantStats[]): { variants: VariantResult[]; leader: string | null; enough: boolean } {
  const base = stats[0];
  const rate = (s: VariantStats) => (s.visitors > 0 ? s.conversions / s.visitors : 0);
  const variants = stats.map((s, i): VariantResult => {
    const r = rate(s);
    if (i === 0 || !base || base.visitors === 0 || s.visitors === 0) return { ...s, rate: r, lift: null, chanceToBeat: null };
    const rb = rate(base);
    const se = Math.sqrt((r * (1 - r)) / s.visitors + (rb * (1 - rb)) / base.visitors);
    const chance = se === 0 ? (r > rb ? 1 : r < rb ? 0 : 0.5) : phi((r - rb) / se);
    return { ...s, rate: r, lift: rb > 0 ? (r - rb) / rb : null, chanceToBeat: chance };
  });
  const enough = stats.length > 1 && stats.every((s) => s.visitors >= 100);
  const best = variants.slice(1).filter((v) => (v.chanceToBeat ?? 0) >= 0.95).sort((a, b) => b.rate - a.rate)[0];
  const worst = variants.slice(1).every((v) => v.chanceToBeat !== null && v.chanceToBeat <= 0.05);
  return { variants, leader: !enough ? null : best ? best.key : worst ? base!.key : null, enough };
}

// ---------------- checks ----------------

export function analyticsIssues(p: Project): Issue[] {
  const out: Issue[] = [];
  const a = analyticsOf(p);
  if (a.ga4?.measurementId && !/^G-[A-Z0-9]{4,}$/.test(a.ga4.measurementId)) out.push({ level: "error", path: "analytics.ga4", message: `Google Analytics: "${a.ga4.measurementId}" isn't a measurement ID (G-…)` });
  if (a.plausible?.domain && !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(a.plausible.domain)) out.push({ level: "error", path: "analytics.plausible", message: `Plausible: "${a.plausible.domain}" isn't a domain` });
  const keys = new Set<string>();
  experimentsOf(p).forEach((e) => {
    const path = `analytics.experiments.${e.id}`;
    if (keys.has(e.key)) out.push({ level: "error", path, message: `Two tests are called ${e.key}` });
    keys.add(e.key);
    if (e.variants.length < 2) out.push({ level: "error", path, message: `${e.name}: needs at least two variants` });
    if (e.variants.reduce((t, v) => t + Math.max(0, v.weight), 0) <= 0) out.push({ level: "error", path, message: `${e.name}: give a variant some traffic` });
    if (e.status !== "draft" && !e.goal.value.trim()) out.push({ level: "error", path, message: `${e.name}: pick the goal (an event or a page)` });
    if (e.status === "running" && !experimentUses(p, e).length) out.push({ level: "warning", path, message: `${e.name} is running but no layer shows per variant yet (Show when · Experiment)` });
    if (e.status === "running" && !a.wren && !a.ga4?.measurementId) out.push({ level: "warning", path, message: `${e.name}: turn on Wren Analytics to see its results` });
  });
  // Track steps need a name.
  for (const act of p.logic.actions) for (const s of walkSteps(act.steps)) if (s.kind === "track" && !s.event.trim()) out.push({ level: "error", path: `logic.actions.${act.id}`, message: `${act.name}: name the event to track` });
  return out;
}

/** Event names the app sends (for goal pickers): Track steps + forms (form_submit) + store (purchase). */
export function trackedEvents(p: Project): string[] {
  const names = new Set<string>();
  for (const act of p.logic.actions) for (const s of walkSteps(act.steps)) if (s.kind === "track" && s.event.trim()) names.add(s.event.trim());
  if (p.logic.actions.some((a) => [...walkSteps(a.steps)].some((s) => s.kind === "submitForm"))) names.add("form_submit");
  if (p.store?.enabled) { names.add("add_to_cart"); names.add("begin_checkout"); }
  return [...names].sort();
}
