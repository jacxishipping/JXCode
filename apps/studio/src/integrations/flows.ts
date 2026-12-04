/**
 * v2.1a backend workflows inside the studio: test runs on the Logic page and the Run workflow step in Preview use
 * the very runner the exported server function uses. Saved requests go through this device's vault, MCP tools through
 * the usual route; emails and pushes are never sent from a test, they're logged as "would send".
 */
import type { BackendFlow, Project } from "../../../../packages/core/src/index.ts";
import { flowById } from "../../../../packages/core/src/index.ts";
import { checkRules, fill, pick, tryFormula, type Rule } from "../../../../packages/compiler-react/runtime/logic.tsx";
import { runFlowSteps, type FlowPorts, type FlowResult, type FlowSpec } from "../../../../packages/compiler-react/runtime/flows.ts";
import { callSaved } from "./call.ts";
import { runMcpTool, wrenFetch } from "./mcp.ts";

export const specOf = (f: BackendFlow): FlowSpec => ({ id: f.id, name: f.name, trigger: f.trigger.kind, steps: f.steps as FlowSpec["steps"] });

function studioPorts(project: Project): FlowPorts {
  const ports: FlowPorts = {
    formula: (src, scope) => tryFormula(src, scope),
    fill: (t, scope) => fill(t, scope),
    rules: (rules, scope, match) => checkRules(rules as Rule[], scope, match),
    pick: (data, path) => pick(data, path),
    async http(method, url, headers, body) {
      const r = await wrenFetch(url, { method, headers: { Accept: "application/json", ...headers }, ...(body !== undefined ? { body } : {}) });
      return { status: r.status, text: await r.text() };
    },
    async call(connection, endpoint, inputs) {
      const out = await callSaved(project, connection, endpoint, inputs);
      if (!out.ok) throw new Error(`The saved request answered ${out.status}`);
      return out.reply;
    },
    async mcp(connection, tool, args) {
      const out = await runMcpTool(project, connection, tool, args);
      if (!out.ok) throw new Error("The MCP tool reported an error");
      return out.value;
    },
    async mail(m) { ports.log?.(`Would email ${m.to}: "${m.subject}" (test runs never send; the published app does)`); },
    async push(m) { ports.log?.(`Would push "${m.title}"${m.topic ? ` to ${m.topic}` : m.email ? ` to ${m.email}` : " to everyone"} (test runs never send)`); return { sent: 0 }; },
    flow: (id, input, depth) => {
      const f = flowById(project, id);
      return f ? runFlowSteps(specOf(f), input, ports, undefined, depth) : Promise.resolve({ ok: false, status: 404, body: { error: "No such workflow" }, text: "", type: "application/json", vars: {}, logs: [], error: "No such workflow", steps: 0, ms: 0 });
    },
  };
  return ports;
}

/** Run a workflow here with this input (the sample event, or what a Preview button sent). */
export async function testFlow(project: Project, flowId: string, input: unknown, extraLog?: (l: string) => void): Promise<FlowResult> {
  const f = flowById(project, flowId);
  if (!f) throw new Error("That workflow was removed");
  const ports = studioPorts(project);
  const logs: string[] = [];
  ports.log = (l) => { logs.push(l); extraLog?.(l); };
  const r = await runFlowSteps(specOf(f), input, ports, { method: f.trigger.kind === "schedule" ? "CRON" : "POST", query: {}, headers: { "content-type": "application/json" } });
  // "Would email / push" lines only reach the port's log: put them in the result too.
  for (const l of logs) if (/^\[.*\] /.test(l) === false && !r.logs.includes(l)) r.logs.push(l);
  return r;
}
