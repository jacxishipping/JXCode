/**
 * Backend workflows from Wren (v2.1a): one runner shared by the exported server functions (api/flows/*, api/cron/*)
 * and the studio's test runs. It has no imports of its own: formulas, saved requests, MCP tools, email and push come
 * in as ports, so the same steps behave the same everywhere.
 */

export type FlowScope = Record<string, unknown>;
type Rule = { source: string; op: string; value?: string };
type Pair = { key: string; value: string };
type Map1 = { path: string; key: string };

/** The steps a workflow can run (the subset of Wren's steps that make sense on a server). */
export type FlowStep =
  | { kind: "if"; rules: Rule[]; match?: "all" | "any"; then: FlowStep[]; else: FlowStep[] }
  | { kind: "repeat"; times: string; steps: FlowStep[] }
  | { kind: "wait"; ms: number }
  | { kind: "apiRequest"; method: string; url: string; body?: string; headers?: Pair[]; map?: Map1[]; onError?: FlowStep[]; connection?: string; endpoint?: string; inputs?: Pair[] }
  | { kind: "mcpTool"; connection: string; tool: string; args?: Pair[]; map?: Map1[]; onError?: FlowStep[] }
  | { kind: "runFlow"; flow: string; input?: string; map?: Map1[]; onError?: FlowStep[] }
  | { kind: "flowSet"; name: string; value: string }
  | { kind: "sendEmail"; to: string; subject: string; body: string; replyTo?: string }
  | { kind: "sendPush"; title: string; body?: string; topic?: string; email?: string; url?: string }
  | { kind: "respond"; status?: string; body: string; json?: boolean }
  | { kind: "log"; message: string }
  | { kind: "track"; event: string; props?: Pair[] }
  | { kind: string; [k: string]: unknown };

export interface FlowSpec {
  id: string;
  name: string;
  trigger: "webhook" | "call" | "schedule";
  /** Env var with the webhook's key (webhooks that want one). */
  keyEnv?: string;
  steps: FlowStep[];
}

export interface FlowPorts {
  formula(src: string, scope: FlowScope): unknown;
  fill(template: string, scope: FlowScope): string;
  rules(rules: Rule[], scope: FlowScope, match: "all" | "any"): boolean;
  pick(data: unknown, path: string): unknown;
  /** Any HTTP request (API request steps without a saved connection). */
  http(method: string, url: string, headers: Record<string, string>, body: string | undefined): Promise<{ status: number; text: string }>;
  /** A saved request with its secret (api/connect's logic, or the studio's vault). */
  call?(connection: string, endpoint: string, inputs: Record<string, unknown>): Promise<unknown>;
  mcp?(connection: string, tool: string, args: Record<string, unknown>): Promise<unknown>;
  mail?(m: { to: string; subject: string; text: string; replyTo?: string }): Promise<void>;
  push?(m: { title: string; body?: string; url?: string; topic?: string; email?: string }): Promise<{ sent: number }>;
  /** Another workflow, by id (Run workflow inside a workflow). */
  flow?(id: string, input: unknown, depth: number): Promise<FlowResult>;
  sleep?(ms: number): Promise<void>;
  log?(line: string): void;
}

export interface FlowResult {
  ok: boolean;
  status: number;
  /** The Reply step's body (JSON when it parses), or { ok: true }. */
  body: unknown;
  /** Raw text of the reply + its type. */
  text: string;
  type: string;
  vars: Record<string, unknown>;
  logs: string[];
  error?: string;
  steps: number;
  ms: number;
}

class Stop extends Error {}
const MAX_STEPS = 5000, MAX_WAIT_MS = 20_000, MAX_REPEAT = 1000, MAX_DEPTH = 8, MAX_LOGS = 200;
const toJson = (t: string): unknown => { try { return JSON.parse(t); } catch { return t; } };
const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };

/**
 * Run one workflow. `input` is its event (webhook body, the page's input, {} for schedules); `request` adds the
 * method, query + headers webhooks were called with. Never throws: failures come back as ok: false + error.
 */
export async function runFlowSteps(flow: FlowSpec, input: unknown, ports: FlowPorts, request?: { method?: string; query?: Record<string, string>; headers?: Record<string, string> }, depth = 0): Promise<FlowResult> {
  const t0 = Date.now();
  const vars: Record<string, unknown> = {};
  const logs: string[] = [];
  let steps = 0, waited = 0;
  let reply: { status: number; text: string; type: string } | null = null;
  const log = (line: string) => { const l = line.slice(0, 2000); if (logs.length < MAX_LOGS) logs.push(l); ports.log?.(`[${flow.name}] ${l}`); };
  const scope = (): FlowScope => ({ ...vars, vars, event: input, input, request: request ?? {}, flow: { id: flow.id, name: flow.name } });
  const fx = (src: string | undefined) => (src?.trim() ? ports.formula(src, scope()) : undefined);
  const fill = (t: string | undefined) => (t ? ports.fill(t, scope()) : "");
  const save = (maps: Map1[] | undefined, from: unknown) => { for (const m of maps ?? []) if (m.key) vars[m.key] = m.path?.trim() ? ports.pick(from, m.path) : from; };
  const sleep = ports.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));

  async function run(list: FlowStep[]): Promise<void> {
    for (const s of list) {
      if (++steps > MAX_STEPS) throw new Error(`Stopped after ${MAX_STEPS} steps (a loop that never ends?)`);
      const st = s as Record<string, unknown> & { kind: string };
      switch (st.kind) {
        case "if": { const x = s as Extract<FlowStep, { kind: "if" }>; await run(ports.rules(x.rules ?? [], scope(), x.match ?? "all") ? x.then ?? [] : x.else ?? []); break; }
        case "repeat": {
          const x = s as Extract<FlowStep, { kind: "repeat" }>;
          const n = Math.max(0, Math.min(MAX_REPEAT, Math.floor(num(fx(x.times) ?? x.times))));
          for (let i = 0; i < n; i++) { vars.index = i; await run(x.steps ?? []); }
          break;
        }
        case "wait": {
          const ms = Math.max(0, Math.min(num(st.ms), MAX_WAIT_MS - waited));
          waited += ms;
          if (ms) await sleep(ms);
          break;
        }
        case "flowSet": { const x = s as Extract<FlowStep, { kind: "flowSet" }>; if (x.name?.trim()) vars[x.name.trim()] = fx(x.value); break; }
        case "log": log(fill(String(st.message ?? ""))); break;
        case "respond": {
          const x = s as Extract<FlowStep, { kind: "respond" }>;
          // The first Reply is the answer; the workflow keeps going after it (later Replies are only logged).
          if (reply) { log("Already replied: this Reply was skipped"); break; }
          const status = Math.max(100, Math.min(599, Math.floor(num(x.status?.trim() ? fill(x.status) : 200)) || 200));
          if (x.json) {
            // JSON replies: {formulas} inside strings are filled; a whole-value formula keeps its type.
            const text = fillJson(x.body ?? "", (f) => ports.formula(f, scope()));
            reply = { status, text, type: "application/json" };
          } else reply = { status, text: fill(x.body), type: "text/plain; charset=utf-8" };
          break;
        }
        case "apiRequest": {
          const x = s as Extract<FlowStep, { kind: "apiRequest" }>;
          try {
            let res: unknown;
            if (x.connection) {
              if (!ports.call) throw new Error("Saved requests aren't set up on this server");
              res = await ports.call(x.connection, x.endpoint ?? "", Object.fromEntries((x.inputs ?? []).filter((i) => i.key && i.value?.trim()).map((i) => [i.key, fx(i.value)])));
            } else {
              const url = fill(x.url);
              if (!/^https?:\/\//i.test(url)) throw new Error(`Not a web address: ${url}`);
              const headers = Object.fromEntries((x.headers ?? []).filter((h) => h.key?.trim()).map((h) => [h.key.trim(), fill(h.value)]));
              const body = x.body && x.method !== "GET" ? fill(x.body) : undefined;
              if (body && !Object.keys(headers).some((k) => k.toLowerCase() === "content-type")) headers["Content-Type"] = "application/json";
              const r = await ports.http(x.method || "GET", url, headers, body);
              res = toJson(r.text);
              if (r.status >= 400) throw Object.assign(new Error(`${x.method || "GET"} ${url} answered ${r.status}`), { reply: res });
            }
            save(x.map, res);
          } catch (e) {
            vars.error = (e as Error).message;
            log(`API request failed: ${(e as Error).message}`);
            if (x.onError?.length) await run(x.onError); else throw e;
          }
          break;
        }
        case "mcpTool": {
          const x = s as Extract<FlowStep, { kind: "mcpTool" }>;
          try {
            if (!ports.mcp) throw new Error("MCP tools aren't set up on this server");
            const out = await ports.mcp(x.connection, x.tool, Object.fromEntries((x.args ?? []).filter((a) => a.key && a.value?.trim()).map((a) => [a.key, fx(a.value)])));
            save(x.map, out);
          } catch (e) {
            vars.error = (e as Error).message;
            log(`MCP tool ${x.tool} failed: ${(e as Error).message}`);
            if (x.onError?.length) await run(x.onError); else throw e;
          }
          break;
        }
        case "runFlow": {
          const x = s as Extract<FlowStep, { kind: "runFlow" }>;
          try {
            if (!ports.flow) throw new Error("Workflows can't run other workflows here");
            if (depth + 1 > MAX_DEPTH) throw new Error("Too many workflows inside each other");
            const r = await ports.flow(x.flow, x.input?.trim() ? fx(x.input) : input, depth + 1);
            logs.push(...r.logs.slice(0, Math.max(0, MAX_LOGS - logs.length)).map((l) => `  ${l}`));
            if (!r.ok) throw new Error(r.error ?? `The workflow answered ${r.status}`);
            save(x.map, r.body);
          } catch (e) {
            vars.error = (e as Error).message;
            if (x.onError?.length) await run(x.onError); else throw e;
          }
          break;
        }
        case "sendEmail": {
          const x = s as Extract<FlowStep, { kind: "sendEmail" }>;
          if (!ports.mail) throw new Error("Email isn't set up: pick how emails are sent in Settings → Email");
          const to = fill(x.to).trim();
          if (!to) throw new Error("Send email: nobody to send to");
          await ports.mail({ to, subject: fill(x.subject), text: fill(x.body), ...(x.replyTo?.trim() ? { replyTo: fill(x.replyTo) } : {}) });
          log(`Emailed ${to}`);
          break;
        }
        case "sendPush": {
          const x = s as Extract<FlowStep, { kind: "sendPush" }>;
          if (!ports.push) throw new Error("Push notifications are off: turn them on in Settings → Push notifications");
          const r = await ports.push({ title: fill(x.title), ...(x.body ? { body: fill(x.body) } : {}), ...(x.url ? { url: fill(x.url) } : {}), ...(x.topic?.trim() ? { topic: fill(x.topic) } : {}), ...(x.email?.trim() ? { email: fill(x.email) } : {}) });
          log(`Push sent to ${r.sent} device${r.sent === 1 ? "" : "s"}`);
          break;
        }
        case "track": break; // analytics events are counted by the page; on the server they're a no-op for now
        default: log(`Skipped "${st.kind}": it only works on pages`);
      }
    }
  }

  try {
    await run(flow.steps);
    const r = reply as { status: number; text: string; type: string } | null;
    const text = r ? r.text : JSON.stringify({ ok: true });
    return { ok: !r || r.status < 400, status: r?.status ?? 200, text, type: r?.type ?? "application/json", body: r ? (r.type.startsWith("application/json") ? toJson(r.text) : r.text) : { ok: true }, vars, logs, steps, ms: Date.now() - t0 };
  } catch (e) {
    if (!(e instanceof Stop)) log(`Failed: ${(e as Error).message}`);
    return { ok: false, status: 500, text: JSON.stringify({ error: "flow_failed", message: (e as Error).message }), type: "application/json", body: { error: "flow_failed", message: (e as Error).message }, vars, logs, error: (e as Error).message, steps, ms: Date.now() - t0 };
  }
}

/**
 * Fill {formulas} in a JSON reply. A string that is only "{formula}" takes the formula's value as is (numbers,
 * lists, objects); formulas inside longer strings become text. Text that isn't valid JSON is filled as plain text.
 */
export function fillJson(src: string, formula: (f: string) => unknown): string {
  let tree: unknown;
  try { tree = JSON.parse(src); } catch { return src.replace(/\{([^{}]+)\}/g, (_, f: string) => { const v = formula(f); return v == null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v); }); }
  const walk = (v: unknown): unknown => {
    if (typeof v === "string") {
      const whole = /^\{([^{}]+)\}$/.exec(v.trim());
      if (whole) return formula(whole[1]!) ?? null;
      return v.replace(/\{([^{}]+)\}/g, (_, f: string) => { const x = formula(f); return x == null ? "" : typeof x === "object" ? JSON.stringify(x) : String(x); });
    }
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]));
    return v;
  };
  return JSON.stringify(walk(tree));
}

/** Constant-time text compare (webhook keys). */
export function sameKey(a: string, b: string): boolean {
  if (!a || !b) return false;
  let d = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) d |= (a.charCodeAt(i % a.length) || 0) ^ (b.charCodeAt(i % b.length) || 0);
  return d === 0;
}

/** What a webhook was sent: JSON, a form, or plain text, plus the query string. */
export async function readFlowInput(req: Request): Promise<{ input: unknown; query: Record<string, string>; headers: Record<string, string> }> {
  const url = new URL(req.url);
  const query = Object.fromEntries([...url.searchParams].filter(([k]) => k !== "key"));
  const headers: Record<string, string> = {};
  req.headers.forEach((v, k) => { if (!/^(authorization|cookie|x-wren-key|proxy-authorization)$/i.test(k)) headers[k.toLowerCase()] = v; });
  let input: unknown = query;
  if (req.method !== "GET" && req.method !== "HEAD") {
    const text = await req.text();
    if (text.length > 1_000_000) throw Object.assign(new Error("Too big"), { status: 413 });
    const type = req.headers.get("content-type") ?? "";
    if (type.includes("application/x-www-form-urlencoded")) input = Object.fromEntries(new URLSearchParams(text));
    else if (text.trim()) { const j = toJson(text); input = typeof j === "string" ? { text: j } : j; }
    if (input && typeof input === "object" && !Array.isArray(input) && Object.keys(query).length) input = { ...query, ...(input as object) };
  }
  return { input, query, headers };
}
