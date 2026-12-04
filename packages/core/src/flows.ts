/**
 * v2.1a backend workflows: steps that run on the app's server instead of the page. A workflow starts from a
 * webhook (another service calls it), from the app itself (the Run workflow step) or on a timer. It can call saved
 * API requests with their secrets, MCP tools, send emails + pushes, branch, loop and reply. The same runner
 * (compiler-react/runtime/flows.ts) runs it in the exported server function and in the studio's test runs.
 */
import type { BackendFlow, FlowEvery, FlowTrigger, Project, Step } from "./types.ts";
import { newId } from "./walk.ts";
import { mapSteps, walkSteps } from "./model.ts";

const bump = (p: Project): Project => ({ ...p, version: p.version + 1 });

/** Steps a workflow may use (the rest touch the page, the device or the visitor's cart). */
export const FLOW_STEPS: ReadonlySet<Step["kind"]> = new Set<Step["kind"]>([
  "if", "repeat", "wait", "apiRequest", "mcpTool", "runFlow", "flowSet", "sendEmail", "sendPush", "respond", "log", "track",
]);
/** Steps only a workflow can use. */
export const BACKEND_ONLY: ReadonlySet<Step["kind"]> = new Set<Step["kind"]>(["flowSet", "sendEmail", "sendPush", "respond", "log"]);

export const FLOW_EVERY: { id: FlowEvery; label: string }[] = [
  { id: "5m", label: "Every 5 minutes" }, { id: "15m", label: "Every 15 minutes" }, { id: "30m", label: "Every 30 minutes" },
  { id: "1h", label: "Every hour" }, { id: "6h", label: "Every 6 hours" }, { id: "12h", label: "Every 12 hours" },
  { id: "1d", label: "Every day" }, { id: "1w", label: "Every week" },
];
export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export const flowsOf = (p: Project): BackendFlow[] => p.backend?.flows ?? [];
export const flowById = (p: Project, id: string | undefined): BackendFlow | undefined => (id ? flowsOf(p).find((f) => f.id === id) : undefined);

/** "Send welcome email" → "send-welcome-email" (unique among the project's workflows). */
export function flowSlug(name: string, taken: Iterable<string> = []): string {
  const base = name.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48) || "workflow";
  const used = new Set(taken);
  let s = base, i = 2;
  while (used.has(s)) s = `${base}-${i++}`;
  return s;
}
/** Where a workflow lives on the server: api/flows/<path> (webhooks + calls) or api/cron/<slug> (schedules). */
export function flowPath(f: BackendFlow): string {
  return f.trigger.kind === "schedule" ? `cron/${flowSlug(f.name)}` : `flows/${f.trigger.path}`;
}
/** Env var holding a webhook's key: FLOW_<PATH>_KEY. */
export const flowKeyEnv = (f: BackendFlow) => `FLOW_${(f.trigger.kind === "schedule" ? flowSlug(f.name) : f.trigger.path).toUpperCase().replace(/[^A-Z0-9]+/g, "_")}_KEY`;

const hhmm = (at: string | undefined) => { const m = /^(\d{1,2}):(\d{2})$/.exec(at ?? ""); const h = m ? Math.min(23, Number(m[1])) : 9, mi = m ? Math.min(59, Number(m[2])) : 0; return { h, mi }; };
/** Standard 5-field cron (UTC) for a schedule. */
export function cronOf(t: FlowTrigger & { kind: "schedule" }): string {
  const { h, mi } = hhmm(t.at);
  switch (t.every) {
    case "5m": return "*/5 * * * *";
    case "15m": return "*/15 * * * *";
    case "30m": return "*/30 * * * *";
    case "1h": return "0 * * * *";
    case "6h": return "0 */6 * * *";
    case "12h": return "0 */12 * * *";
    case "1d": return `${mi} ${h} * * *`;
    case "1w": return `${mi} ${h} * * ${Math.max(0, Math.min(6, t.weekday ?? 1))}`;
  }
}
/** "Every day at 09:00 UTC". */
export function scheduleLabel(t: FlowTrigger & { kind: "schedule" }): string {
  const base = FLOW_EVERY.find((e) => e.id === t.every)?.label ?? t.every;
  const { h, mi } = hhmm(t.at);
  const at = `${String(h).padStart(2, "0")}:${String(mi).padStart(2, "0")} UTC`;
  if (t.every === "1d") return `${base} at ${at}`;
  if (t.every === "1w") return `Every ${WEEKDAYS[Math.max(0, Math.min(6, t.weekday ?? 1))]} at ${at}`;
  return base;
}

const STARTERS: Record<FlowTrigger["kind"], { name: string; steps: Step[]; sample: string }> = {
  webhook: { name: "Incoming webhook", sample: '{"type": "payment.succeeded", "amount": 42}', steps: [{ kind: "log", message: "Got a {event.type} event" }, { kind: "respond", status: "200", body: '{"ok": true}', json: true }] },
  call: { name: "Server task", sample: '{"email": "ada@example.com"}', steps: [{ kind: "respond", status: "200", body: '{"ok": true, "email": "{event.email}"}', json: true }] },
  schedule: { name: "Daily job", sample: "{}", steps: [{ kind: "log", message: "Ran at {now()}" }] },
};

export function addFlow(p: Project, kind: FlowTrigger["kind"], name?: string): { project: Project; id: string } {
  const st = STARTERS[kind];
  const flows = flowsOf(p);
  const nm = uniqueName(name?.trim() || st.name, flows.map((f) => f.name));
  const path = flowSlug(nm, flows.flatMap((f) => (f.trigger.kind === "schedule" ? [] : [f.trigger.path])));
  const trigger: FlowTrigger = kind === "schedule" ? { kind, every: "1d", at: "09:00" } : kind === "webhook" ? { kind, path, key: true } : { kind, path };
  const id = newId("flow");
  const flow: BackendFlow = { id, name: nm, on: true, trigger, steps: structuredClone(st.steps), sample: st.sample };
  return { project: bump({ ...p, backend: { flows: [...flows, flow] } }), id };
}
function uniqueName(name: string, taken: string[]): string {
  if (!taken.includes(name)) return name;
  let i = 2;
  while (taken.includes(`${name} ${i}`)) i++;
  return `${name} ${i}`;
}
export function updateFlow(p: Project, id: string, fn: (f: BackendFlow) => BackendFlow): Project {
  const flows = flowsOf(p);
  if (!flows.some((f) => f.id === id)) return p;
  return bump({ ...p, backend: { flows: flows.map((f) => (f.id === id ? fn(f) : f)) } });
}
/** Removes a workflow; Run workflow steps that pointed at it are emptied (not deleted). */
export function removeFlow(p: Project, id: string): Project {
  const unhook = (steps: Step[]) => mapSteps(steps, (s) => (s.kind === "runFlow" && s.flow === id ? { ...s, flow: "" } : s));
  const flows = flowsOf(p).filter((f) => f.id !== id).map((f) => ({ ...f, steps: unhook(f.steps) }));
  return bump({ ...p, backend: { flows }, logic: { ...p.logic, actions: p.logic.actions.map((a) => ({ ...a, steps: unhook(a.steps) })) } });
}
export function duplicateFlow(p: Project, id: string): { project: Project; id: string } | null {
  const f = flowById(p, id);
  if (!f) return null;
  const flows = flowsOf(p);
  const name = uniqueName(`${f.name} copy`, flows.map((x) => x.name));
  const trigger: FlowTrigger = f.trigger.kind === "schedule" ? { ...f.trigger } : { ...f.trigger, path: flowSlug(name, flows.flatMap((x) => (x.trigger.kind === "schedule" ? [] : [x.trigger.path]))) };
  const nid = newId("flow");
  return { project: bump({ ...p, backend: { flows: [...flows, { ...structuredClone(f), id: nid, name, trigger }] } }), id: nid };
}

export interface FlowIssue { flow: string; level: "error" | "warning"; message: string }
/** Problems the studio shows (and export notes): bad paths, steps a server can't run, empty workflows. */
export function flowIssues(p: Project): FlowIssue[] {
  const out: FlowIssue[] = [];
  const paths = new Map<string, string>();
  for (const f of flowsOf(p)) {
    const say = (level: FlowIssue["level"], message: string) => out.push({ flow: f.id, level, message: `${f.name}: ${message}` });
    if (f.trigger.kind !== "schedule") {
      const path = f.trigger.path;
      if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(path)) say("error", "its address can only use a-z, 0-9 and dashes");
      else if (paths.has(path)) say("error", `its address /api/flows/${path} is also used by ${paths.get(path)}`);
      else paths.set(path, f.name);
    } else {
      if (f.trigger.at && !/^\d{1,2}:\d{2}$/.test(f.trigger.at)) say("error", "pick a time like 09:00");
      const slug = `cron/${flowSlug(f.name)}`;
      if (paths.has(slug)) say("error", `has the same name as ${paths.get(slug)}: scheduled workflows need different names`);
      else paths.set(slug, f.name);
    }
    if (!f.steps.length) say("warning", "has no steps yet");
    for (const s of walkSteps(f.steps)) {
      if (!FLOW_STEPS.has(s.kind)) say("error", `"${s.kind}" only works on pages, not on the server`);
      if (s.kind === "runFlow") {
        const t = flowById(p, s.flow);
        if (!t) say("error", "a Run workflow step has no workflow picked");
        else if (t.id === f.id) say("error", "runs itself (that would never stop)");
      }
      if (s.kind === "sendEmail" && !s.to.trim()) say("error", "a Send email step has no recipient");
      if (s.kind === "respond" && f.trigger.kind === "schedule") say("warning", "Reply does nothing in a scheduled workflow (nobody is waiting)");
    }
  }
  for (const a of p.logic.actions) for (const s of walkSteps(a.steps)) {
    if (BACKEND_ONLY.has(s.kind)) out.push({ flow: "", level: "error", message: `${a.name}: "${s.kind}" only runs in a backend workflow` });
    if (s.kind === "runFlow") {
      const t = flowById(p, s.flow);
      if (!t) out.push({ flow: "", level: "error", message: `${a.name}: Run workflow has no workflow picked` });
      else if (t.trigger.kind === "schedule") out.push({ flow: t.id, level: "error", message: `${a.name}: ${t.name} is scheduled; only "called by the app" workflows can be run from a page` });
      else if (t.trigger.kind === "webhook" && t.trigger.key) out.push({ flow: t.id, level: "error", message: `${a.name}: ${t.name} needs its key, which can't go in a page; make it "called by the app" instead` });
    }
  }
  return out;
}

/** Workflows the server should expose (switched on). */
export const liveFlows = (p: Project) => flowsOf(p).filter((f) => f.on);
/** Scheduled workflows as { path, schedule } (Vercel crons, Wren Hosting's timer). */
export function flowCrons(p: Project): { path: string; schedule: string; flow: string }[] {
  return liveFlows(p).filter((f) => f.trigger.kind === "schedule").map((f) => ({ path: `/api/${flowPath(f)}`, schedule: cronOf(f.trigger as FlowTrigger & { kind: "schedule" }), flow: f.id }));
}

/** Workflows a page or app may call with Run workflow (not schedules, not webhooks that need their key): id → path. */
export function callableFlows(p: Project): Record<string, string> {
  const out: Record<string, string> = {};
  for (const f of flowsOf(p)) if (f.on && (f.trigger.kind === "call" || (f.trigger.kind === "webhook" && !f.trigger.key))) out[f.id] = f.trigger.path;
  return out;
}
