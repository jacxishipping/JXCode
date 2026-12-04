import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createRequire } from "node:module";
import { createServer, type Server } from "node:http";
import { envVarsOf, addAction, addConnection, addEndpoint, addFlow, createProject, cronOf, flowIssues, flowKeyEnv, removeFlow, updateApi, updateEndpoint, updateFlow, validateProject, type Project, type Step } from "../packages/core/src/index.ts";
import { compileReact } from "../packages/compiler-react/src/index.ts";
import { fillJson, runFlowSteps, type FlowPorts } from "../packages/compiler-react/runtime/flows.ts";

/* a tiny formula stand-in for the runner's unit tests (the real engine is wired in the export) */
const get = (scope: Record<string, unknown>, path: string) => path.split(".").reduce<unknown>((o, k) => (o && typeof o === "object" ? (o as Record<string, unknown>)[k] : undefined), scope);
const ports = (extra: Partial<FlowPorts> = {}): FlowPorts => ({
  formula: (src, scope) => { const t = src.trim(); if (/^-?\d+(\.\d+)?$/.test(t)) return Number(t); if (/^'.*'$/.test(t)) return t.slice(1, -1); const m = /^(\w[\w.]*)\s*\+\s*(\d+)$/.exec(t); if (m) return Number(get(scope, m[1]!)) + Number(m[2]); return get(scope, t); },
  fill: (tpl, scope) => tpl.replace(/\{([^{}]+)\}/g, (_, f: string) => String(get(scope, f.trim()) ?? "")),
  rules: (rules, scope) => rules.every((r) => (r.op === "is" ? String(get(scope, r.source)) === String(r.value) : r.op === "notEmpty" ? !!get(scope, r.source) : true)),
  pick: (data, path) => get(data as Record<string, unknown>, path),
  http: async () => ({ status: 200, text: "{}" }),
  sleep: async () => {},
  ...extra,
});

test("workflows: add, slug, schedules, issues, removing unhooks Run workflow steps", () => {
  let p = createProject("Flows");
  const w = addFlow(p, "webhook", "Stripe events"); p = w.project;
  const c = addFlow(p, "call", "Send welcome"); p = c.project;
  const s = addFlow(p, "schedule", "Nightly report"); p = s.project;
  const flows = p.backend!.flows;
  assert.deepEqual(flows.map((f) => f.trigger.kind === "schedule" ? f.trigger.every : f.trigger.path), ["stripe-events", "send-welcome", "1d"]);
  assert.equal(flowKeyEnv(flows[0]!), "FLOW_STRIPE_EVENTS_KEY");
  assert.equal(cronOf({ kind: "schedule", every: "1w", weekday: 5, at: "18:30" }), "30 18 * * 5");
  assert.equal(cronOf({ kind: "schedule", every: "15m" }), "*/15 * * * *");
  assert.deepEqual(flowIssues(p), []);
  // A second webhook with the same address, a page action using a backend-only step, Run workflow on a keyed webhook.
  p = updateFlow(p, c.id, (f) => ({ ...f, trigger: { kind: "call", path: "stripe-events" } }));
  const a = addAction(p, "Bad", [{ kind: "sendEmail", to: "a@b.c", subject: "x", body: "y" }, { kind: "runFlow", flow: w.id }] as Step[]); p = a.project;
  const msgs = flowIssues(p).map((i) => i.message).join("\n");
  assert.match(msgs, /also used by Stripe events/);
  assert.match(msgs, /only runs in a backend workflow/);
  assert.match(msgs, /needs its key/);
  assert.ok(validateProject(p).some((i) => i.level === "error" && /backend workflow/.test(i.message)), "Issues shows workflow problems");
  const q = removeFlow(p, w.id);
  const step = q.logic.actions.find((x) => x.id === a.id)!.steps[1]!;
  assert.equal(step.kind === "runFlow" && step.flow, "", "Run workflow steps pointing at it are emptied");
});

test("runner: values, branches, loops, JSON replies keep types, errors run On error", async () => {
  const steps: Step[] = [
    { kind: "flowSet", name: "n", value: "0" },
    { kind: "repeat", times: "3", steps: [{ kind: "flowSet", name: "n", value: "n + 2" }] },
    { kind: "if", rules: [{ source: "event.type", op: "is", value: "paid" }], match: "all", then: [{ kind: "flowSet", name: "who", value: "event.email" }], else: [] },
    { kind: "apiRequest", method: "GET", url: "https://api.example.com/x", map: [{ path: "id", key: "rid" }], onError: [{ kind: "log", message: "fallback for {event.email}" }] },
    { kind: "respond", status: "201", body: '{"n": "{n}", "who": "hi {who}", "rid": "{rid}"}', json: true },
  ] as Step[];
  const r = await runFlowSteps({ id: "f", name: "Test", trigger: "call", steps: steps as never }, { type: "paid", email: "ada@x.io" }, ports({ http: async () => ({ status: 500, text: '{"err":1}' }) }));
  assert.equal(r.ok, true, r.error);
  assert.equal(r.status, 201);
  assert.deepEqual(r.body, { n: 6, who: "hi ada@x.io", rid: null });
  assert.ok(r.logs.some((l) => /fallback for ada@x.io/.test(l)), r.logs.join("\n"));
  assert.ok(r.logs.some((l) => /answered 500/.test(l)));
  // Without On error a failure stops the workflow with a 500.
  const bad = await runFlowSteps({ id: "f", name: "T", trigger: "call", steps: [{ kind: "sendEmail", to: "a@b.c", subject: "s", body: "b" }] }, {}, ports());
  assert.equal(bad.ok, false);
  assert.equal(bad.status, 500);
  assert.match(bad.error!, /Email isn't set up/);
  // Runaway loops stop.
  const loop = await runFlowSteps({ id: "f", name: "T", trigger: "call", steps: [{ kind: "repeat", times: "1000", steps: [{ kind: "repeat", times: "1000", steps: [{ kind: "log", message: "x" }] }] }] }, {}, ports());
  assert.match(loop.error!, /Stopped after 5000 steps/);
  // Nested workflows, with a depth limit.
  const flows: Record<string, { id: string; name: string; trigger: "call"; steps: never }> = {
    a: { id: "a", name: "A", trigger: "call", steps: [{ kind: "runFlow", flow: "b", input: "event", map: [{ path: "x", key: "x" }] }, { kind: "respond", body: '{"x": "{x}"}', json: true }] as never },
    b: { id: "b", name: "B", trigger: "call", steps: [{ kind: "respond", body: '{"x": "{event.v}"}', json: true }] as never },
    loop: { id: "loop", name: "L", trigger: "call", steps: [{ kind: "runFlow", flow: "loop" }] as never },
  };
  const P: FlowPorts = ports({ flow: (id, input, depth) => runFlowSteps(flows[id]!, input, P, undefined, depth) });
  assert.deepEqual((await runFlowSteps(flows.a!, { v: 7 }, P)).body, { x: 7 });
  assert.match((await runFlowSteps(flows.loop!, {}, P)).error!, /Too many workflows/);
  assert.equal(fillJson('{"a": "{n}", "b": ["x {n}"]}', () => 3), '{"a":3,"b":["x 3"]}');
  assert.equal(fillJson("not json {n}", () => 3), "not json 3");
});

/* ---------- the export, bundled + run like Vercel / Wren Hosting would ---------- */
let upstream: Server | undefined;
after(() => upstream?.close());

function flowProject(port: number): { p: Project; hook: string; call: string; cron: string } {
  let p = createProject("Hooks");
  const conn = addConnection(p, "rest"); p = conn.project;
  p = updateApi(p, conn.id, { baseUrl: `http://127.0.0.1:${port}`, auth: "header", keyName: "X-Api-Key" } as never);
  const ep = addEndpoint(p, conn.id, "Lookup"); p = ep.project;
  p = updateEndpoint(p, conn.id, ep.id, { method: "GET", path: "/lookup/{email}" } as never);
  const w = addFlow(p, "webhook", "Payments"); p = w.project;
  p = updateFlow(p, w.id, (f) => ({ ...f, steps: [
    { kind: "if", rules: [{ source: "event.type", op: "is", value: "paid" }], match: "all", then: [
      { kind: "apiRequest", method: "GET", url: "", connection: conn.id, endpoint: ep.id, inputs: [{ key: "email", value: "event.email" }], map: [{ path: "plan", key: "plan" }] },
      { kind: "flowSet", name: "total", value: "event.amount * 2" },
    ], else: [{ kind: "respond", status: "202", body: "ignored {event.type}" }] },
    { kind: "respond", status: "200", body: '{"plan": "{plan}", "total": "{total}", "q": "{request.query.source}"}', json: true },
  ] as Step[] }));
  const c = addFlow(p, "call", "Greet"); p = c.project;
  p = updateFlow(p, c.id, (f) => ({ ...f, steps: [{ kind: "respond", body: '{"hello": "{upper(event.name)}"}', json: true }] as Step[] }));
  const s = addFlow(p, "schedule", "Cleanup"); p = s.project;
  p = updateFlow(p, s.id, (f) => ({ ...f, trigger: { kind: "schedule", every: "1h" }, steps: [{ kind: "log", message: "tick" }, { kind: "respond", body: '{"ran": true}', json: true }] as Step[] }));
  const st = p.logic.state;
  p = { ...p, logic: { ...p.logic, state: [...st, { key: "greeting", type: "string", initial: "" } as never] } };
  const a = addAction(p, "Say hi", [{ kind: "runFlow", flow: c.id, input: "{ name: 'ada' }", map: [{ path: "hello", key: "greeting" }] }] as Step[]); p = a.project;
  return { p, hook: w.id, call: c.id, cron: s.id };
}

test("export: api/flows + api/cron functions, Netlify + Vercel schedules, env names, the Run workflow step", async () => {
  upstream = createServer((req, res) => {
    if (req.headers["x-api-key"] !== "secret-123") { res.writeHead(401); return res.end("{}"); }
    res.writeHead(200, { "Content-Type": "application/json" }); res.end(JSON.stringify({ plan: `pro:${decodeURIComponent(req.url!.split("/").pop()!)}` }));
  }).listen(0, "127.0.0.1");
  await new Promise((r) => upstream!.once("listening", r));
  const port = (upstream.address() as { port: number }).port;
  const { p, hook, call, cron } = flowProject(port);
  assert.deepEqual(flowIssues(p).filter((i) => i.level === "error"), []);
  const out = compileReact(p, undefined, { today: "2026-11-15" });
  const f = out.files;
  for (const k of ["api/flows/payments.ts", "api/flows/greet.ts", "api/cron/cleanup.ts", "api/_flows.ts", "api/_flow-run.ts", "src/runtime/flows.ts", "netlify/functions/flow-payments.ts", "netlify/functions/cron-cleanup.ts", "wren-crons.json"]) assert.ok(f[k], `${k} is exported`);
  assert.deepEqual(JSON.parse(f["vercel.json"]!).crons, [{ path: "/api/cron/cleanup", schedule: "0 * * * *" }]);
  assert.match(f["netlify/functions/cron-cleanup.ts"]!, /schedule: "0 \* \* \* \*"/);
  assert.match(f[".env.example"]!, /FLOW_PAYMENTS_KEY=/);
  assert.match(f[".env.example"]!, /CRON_SECRET=/);
  assert.ok(!f["api/_flows.ts"]!.includes("secret-123"), "no secrets in the export");
  const actions = Object.entries(f).find(([k, v]) => k.startsWith("src/") && v.includes("useActions"))![1];
  assert.match(actions, /await callFlow\("greet", formula\(/);
  assert.match(actions, /import \{ callFlow \} from "\.\.\/runtime\/flows"/);

  const dir = "/tmp/wren-flows-export";
  rmSync(dir, { recursive: true, force: true });
  for (const [k, v] of Object.entries(f)) { mkdirSync(dirname(join(dir, k)), { recursive: true }); writeFileSync(join(dir, k), v); }
  const esbuild = createRequire("/opt/sd-artifact/node_modules/")("esbuild");
  for (const e of ["api/flows/payments.ts", "api/flows/greet.ts", "api/cron/cleanup.ts", "netlify/functions/cron-cleanup.ts"]) await esbuild.build({ entryPoints: [join(dir, e)], bundle: true, platform: "node", format: "esm", outfile: join(dir, "out", e.replace(/\.ts$/, ".mjs")), logLevel: "error", nodePaths: ["/opt/sd-artifact/node_modules"], external: [] });
  const load = (e: string) => import(join(dir, "out", e.replace(/\.ts$/, ".mjs")));
  const pay = await load("api/flows/payments.ts");
  const env = process.env as Record<string, string | undefined>;
  const req = (url: string, body?: unknown, headers: Record<string, string> = {}) => new Request(url, { method: body === undefined ? "GET" : "POST", headers: { "Content-Type": "application/json", ...headers }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  delete env.FLOW_PAYMENTS_KEY;
  assert.equal((await pay.POST(req("https://s.test/api/flows/payments", { type: "paid" }))).status, 503, "no key set: refuses");
  env.FLOW_PAYMENTS_KEY = "k-very-long";
  for (const c of p.integrations) if (c.api) for (const e of envVarsOf(p, c)) env[e.key] = "secret-123";
  const prefix = Object.keys(JSON.parse(JSON.stringify({}))); void prefix;
  assert.equal((await pay.POST(req("https://s.test/api/flows/payments", { type: "paid" }, { "X-Wren-Key": "nope" }))).status, 401);
  // The API key's env name comes from the connection (API → API_API_KEY).
  const ok = await pay.POST(req("https://s.test/api/flows/payments?key=k-very-long&source=stripe", { type: "paid", email: "ada@x.io", amount: 21 }));
  const okBody = await ok.json();
  assert.equal(ok.status, 200, JSON.stringify(okBody));
  assert.deepEqual(okBody, { plan: "pro:ada@x.io", total: 42, q: "stripe" });
  const ign = await pay.POST(req("https://s.test/api/flows/payments", { type: "refund" }, { "X-Wren-Key": "k-very-long" }));
  assert.equal(ign.status, 202);
  assert.equal(await ign.text(), "ignored refund");
  // Called by the app: POST { input } only.
  const greet = await load("api/flows/greet.ts");
  const g = await greet.POST(req("https://s.test/api/flows/greet", { input: { name: "ada" } }));
  assert.deepEqual(await g.json(), { hello: "ADA" });
  assert.equal((await greet.POST(new Request("https://s.test/api/flows/greet"))).status, 405, "GET isn't allowed for app calls");
  // Schedules.
  const cronFn = await load("api/cron/cleanup.ts");
  delete env.CRON_SECRET;
  assert.equal((await cronFn.GET(req("https://s.test/api/cron/cleanup"))).status, 503);
  env.CRON_SECRET = "cron-s3cret";
  assert.equal((await cronFn.GET(req("https://s.test/api/cron/cleanup", undefined, { Authorization: "Bearer wrong" }))).status, 401);
  const tick = await cronFn.GET(req("https://s.test/api/cron/cleanup", undefined, { Authorization: "Bearer cron-s3cret" }));
  assert.deepEqual(await tick.json(), { ran: true });
  const net = await load("netlify/functions/cron-cleanup.ts");
  assert.equal((await net.default()).status, 200, "Netlify runs it directly");
  void hook; void call; void cron;
});
