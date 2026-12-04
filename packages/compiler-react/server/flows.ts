/**
 * Backend workflows (v2.1a): api/flows/<path> (webhooks + calls from the app's own actions) and api/cron/<name>
 * (schedules). The steps run here, on the server, with the same formulas as the pages; saved requests, MCP tools,
 * email and push use the project's own server code, so secrets never leave the server.
 *
 * Webhooks with a key want it as ?key=… or an X-Wren-Key header (FLOW_<NAME>_KEY). Schedules are called by
 * Vercel Cron or Wren Hosting with Authorization: Bearer <CRON_SECRET>; Netlify runs them itself.
 */
import { readFlowInput, runFlowSteps, sameKey, type FlowPorts, type FlowResult, type FlowSpec } from "../src/runtime/flows";
import { checkRules, fill, pick, tryFormula, type Rule } from "../src/runtime/logic";

export type Env = Record<string, string | undefined>;

/** What this app's server can do for a workflow (generated per project in api/_flows.ts). */
export interface FlowDeps {
  call?(connection: string, endpoint: string, inputs: Record<string, unknown>, env: Env): Promise<unknown>;
  mcp?(connection: string, tool: string, args: Record<string, unknown>, env: Env): Promise<unknown>;
  mail?(m: { to: string; subject: string; text: string; replyTo?: string }, env: Env): Promise<void>;
  push?(m: { title: string; body?: string; url?: string; topic?: string; email?: string }, env: Env): Promise<{ sent: number }>;
}

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

export function portsFor(flows: Record<string, FlowSpec>, deps: FlowDeps, env: Env): FlowPorts {
  const ports: FlowPorts = {
    formula: (src, scope) => tryFormula(src, scope),
    fill: (t, scope) => fill(t, scope),
    rules: (rules, scope, match) => checkRules(rules as Rule[], scope, match),
    pick: (data, path) => pick(data, path),
    http: async (method, url, headers, body) => {
      const r = await fetch(url, { method, headers: { Accept: "application/json", ...headers }, ...(body !== undefined ? { body } : {}), signal: AbortSignal.timeout(15_000), redirect: "follow" });
      const text = await r.text();
      if (text.length > 2_000_000) throw new Error("The API sent back more than 2 MB");
      return { status: r.status, text };
    },
    log: (line) => console.log(line),
    flow: (id, input, depth) => {
      const f = flows[id];
      if (!f) return Promise.resolve(failed(`No workflow ${id}`));
      return runFlowSteps(f, input, ports, undefined, depth);
    },
  };
  if (deps.call) ports.call = (c, e, i) => deps.call!(c, e, i, env);
  if (deps.mcp) ports.mcp = (c, t, a) => deps.mcp!(c, t, a, env);
  if (deps.mail) ports.mail = (m) => deps.mail!(m, env);
  if (deps.push) ports.push = (m) => deps.push!(m, env);
  return ports;
}
const failed = (error: string): FlowResult => ({ ok: false, status: 404, body: { error }, text: JSON.stringify({ error }), type: "application/json", vars: {}, logs: [], error, steps: 0, ms: 0 });

const answer = (r: FlowResult) => new Response(r.text, { status: r.status, headers: { "Content-Type": r.type, "Cache-Control": "no-store" } });

/** POST|GET /api/flows/<path>: a webhook or a call from the app's actions. */
export async function handleFlow(req: Request, id: string, flows: Record<string, FlowSpec>, deps: FlowDeps, env: Env): Promise<Response> {
  const flow = flows[id];
  if (!flow) return json(404, { error: "not_found" });
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: { Allow: "GET, POST, OPTIONS" } });
  if (flow.trigger === "call" && req.method !== "POST") return json(405, { error: "Use POST" });
  if (flow.keyEnv) {
    const want = env[flow.keyEnv];
    if (!want) return json(503, { error: `Set ${flow.keyEnv} on the server first` });
    const given = req.headers.get("x-wren-key") ?? new URL(req.url).searchParams.get("key") ?? (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
    if (!sameKey(given, want)) return json(401, { error: "Wrong or missing key" });
  }
  let got: Awaited<ReturnType<typeof readFlowInput>>;
  try { got = await readFlowInput(req); } catch (e) { return json((e as { status?: number }).status ?? 400, { error: (e as Error).message }); }
  // The app's own Run workflow step sends { input }.
  const input = flow.trigger === "call" && got.input && typeof got.input === "object" && "input" in (got.input as object) ? (got.input as { input: unknown }).input : got.input;
  const r = await runFlowSteps(flow, input, portsFor(flows, deps, env), { method: req.method, query: got.query, headers: got.headers });
  if (!r.ok) console.error(`Workflow ${flow.name} failed: ${r.error ?? r.status}`);
  return answer(r);
}

/** GET|POST /api/cron/<name>: a scheduled workflow, started by Vercel Cron or Wren Hosting. */
export async function handleCron(req: Request, id: string, flows: Record<string, FlowSpec>, deps: FlowDeps, env: Env): Promise<Response> {
  const want = env.CRON_SECRET;
  if (!want) return json(503, { error: "Set CRON_SECRET on the server first (Wren Hosting sets it for you)" });
  const given = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!sameKey(given, want)) return json(401, { error: "Only the scheduler can start this" });
  return answer(await runCron(id, flows, deps, env));
}

/** Run a scheduled workflow now (Netlify scheduled functions call this directly). */
export async function runCron(id: string, flows: Record<string, FlowSpec>, deps: FlowDeps, env: Env): Promise<FlowResult> {
  const flow = flows[id];
  if (!flow) return failed(`No workflow ${id}`);
  const r = await runFlowSteps(flow, { at: new Date().toISOString() }, portsFor(flows, deps, env));
  console.log(`Workflow ${flow.name}: ${r.ok ? "done" : `failed (${r.error})`} in ${r.ms} ms`);
  return r;
}
