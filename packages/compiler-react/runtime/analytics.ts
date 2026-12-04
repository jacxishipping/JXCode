import { AB } from "./logic";

/**
 * Analytics for exported apps (v1.0l): Wren Analytics (first-party, cookieless: an anonymous id in this browser's
 * storage, no cookies, no IP kept), plus GA4 / Plausible when the app has them. A/B tests: each visitor gets one
 * variant per running test (kept in this browser), rules read it as ab.<key>, and every event carries the
 * assignments so results can compare variants.
 */

export interface ExperimentSpec { key: string; status: "draft" | "running" | "done"; winner?: string; variants: { key: string; weight: number }[] }
export interface AnalyticsSettings { endpoint?: string; site?: string; ga4?: string; plausible?: string; experiments?: ExperimentSpec[] }

type Win = Window & { gtag?: (...a: unknown[]) => void; plausible?: (e: string, o?: { props?: Record<string, unknown> }) => void };
let cfg: AnalyticsSettings = {};
let vid = "";
let lastPath = "";
let started = false;
const running: Record<string, string> = {};

const store = (k: string, v?: string): string | null => {
  try { if (v !== undefined) localStorage.setItem(k, v); return localStorage.getItem(k); } catch { return v ?? null; }
};
const quiet = () => { const n = navigator as Navigator & { globalPrivacyControl?: boolean }; return n.globalPrivacyControl === true || n.doNotTrack === "1"; };

/** The variant a visitor gets: done → winner, draft → the original (first), running → weighted, sticky per browser. */
export function pickVariant(e: ExperimentSpec, roll: number): string {
  if (e.status === "done" && e.winner) return e.winner;
  if (e.status !== "running") return e.variants[0]?.key ?? "a";
  const total = e.variants.reduce((t, v) => t + Math.max(0, v.weight), 0) || 1;
  let at = roll * total;
  for (const v of e.variants) { at -= Math.max(0, v.weight); if (at < 0) return v.key; }
  return e.variants[e.variants.length - 1]!.key;
}
export function assign(e: ExperimentSpec, roll = Math.random()): string {
  if (e.status !== "running") return pickVariant(e, 0);
  const k = `wren.ab.${e.key}`;
  const had = store(k);
  if (had && e.variants.some((v) => v.key === had)) return had;
  return store(k, pickVariant(e, roll)) ?? pickVariant(e, roll);
}

function send(kind: "pv" | "ev" | "x", name: string, props?: Record<string, unknown>) {
  if (!cfg.endpoint || !cfg.site || quiet()) return;
  const body = JSON.stringify({
    s: cfg.site, k: kind, n: name.slice(0, 80), p: location.pathname.slice(0, 300), v: vid,
    ...(kind === "pv" && document.referrer ? { r: document.referrer.slice(0, 300) } : {}),
    w: Math.round(window.innerWidth), ...(Object.keys(running).length ? { ab: running } : {}), ...(props && Object.keys(props).length ? { props } : {}),
  });
  const url = `${cfg.endpoint.replace(/\/+$/, "")}/a/c`;
  try { if (navigator.sendBeacon?.(url, new Blob([body], { type: "text/plain" }))) return; } catch { /* fall back */ }
  void fetch(url, { method: "POST", body, keepalive: true, headers: { "Content-Type": "text/plain" } }).catch(() => undefined);
}

/** Record a page view (called on start + every route change). */
export function pageview(path = location.pathname) {
  if (path === lastPath) return;
  lastPath = path;
  send("pv", path);
  const w = window as Win;
  w.gtag?.("event", "page_view", { page_path: path });
}

/** A named event (Track event step, forms, store). Props: short text / numbers only. */
export function track(name: string, props: Record<string, unknown> = {}) {
  const clean = Object.fromEntries(Object.entries(props).slice(0, 12).map(([k, v]) => [k.slice(0, 40), typeof v === "number" || typeof v === "boolean" ? v : String(v ?? "").slice(0, 120)]));
  send("ev", name, clean);
  const w = window as Win;
  w.gtag?.("event", name, { ...clean, ...running });
  w.plausible?.(name, { props: clean });
}

/** Call once before the first render: assigns variants (so rules can read ab.<key>) and starts page views. */
export function startAnalytics(settings: AnalyticsSettings) {
  cfg = settings;
  vid = store("wren.vid") ?? "";
  if (!vid) vid = store("wren.vid", (crypto.randomUUID?.() ?? `${Date.now()}${Math.random()}`).replace(/-/g, "").slice(0, 24)) ?? "";
  for (const e of settings.experiments ?? []) {
    const v = assign(e);
    AB[e.key] = v;
    if (e.status === "running") running[e.key] = v;
  }
  if (started) return;
  started = true;
  // Exposure once per test per tab session (results count each visitor once anyway).
  for (const [k, v] of Object.entries(running)) { const s = `wren.ab.seen.${k}`; try { if (!sessionStorage.getItem(s)) { sessionStorage.setItem(s, v); send("x", k); } } catch { send("x", k); } }
  pageview();
  const h = history as History & { __wren?: boolean };
  if (!h.__wren) {
    h.__wren = true;
    for (const m of ["pushState", "replaceState"] as const) {
      const orig = h[m].bind(h);
      h[m] = ((...a: Parameters<History["pushState"]>) => { orig(...a); queueMicrotask(() => pageview()); }) as History["pushState"];
    }
    window.addEventListener("popstate", () => pageview());
  }
}
