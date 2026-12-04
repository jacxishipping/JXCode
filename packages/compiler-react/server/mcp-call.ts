/**
 * POST /api/mcp-call: runs a tool on one of the project's MCP servers, with its sign-in added on the server.
 * The browser sends { connection, tool, arguments }; only tools the app's actions use can run (no open proxy).
 * Secrets come from env vars: <PREFIX>_TOKEN, _API_KEY, or for OAuth _CLIENT_ID, _CLIENT_SECRET, _REFRESH_TOKEN
 * (+ optional _ACCESS_TOKEN). Speaks MCP Streamable HTTP (JSON or SSE replies): 2026-07-28 first (one stateless
 * request; if the tool asks a question mid-call it's declined, since nobody is there to answer), else one short
 * initialize session per call.
 */

export type Env = Record<string, string | undefined>;
type Fetch = (input: string, init?: { method?: string; headers?: Record<string, string>; body?: string; signal?: AbortSignal }) => Promise<Response>;

export interface McpServerSpec {
  id: string;
  env: string;
  url: string;
  auth: string;
  keyName?: string;
  headers?: { key: string; value: string }[];
  oauth?: { tokenUrl: string; clientId: string };
  /** Tools the app's actions call: nothing else runs. */
  tools: string[];
}

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
const MAX_REPLY = 4_000_000;
const PROTOCOL = "2025-06-18";
const MODERN = "2026-07-28";
/** Servers we learned speak only the old handshake (skip the modern try next time). */
const legacyOnly = new Set<string>();
const tokens = new Map<string, { token: string; until: number }>();
const fresh = (id: string) => { const t = tokens.get(id); return t && t.until > Date.now() ? t.token : undefined; };

async function refresh(s: McpServerSpec, env: Env, f: Fetch): Promise<string | undefined> {
  const rt = env[`${s.env}_REFRESH_TOKEN`];
  if (!s.oauth || !rt) return undefined;
  const form = new URLSearchParams({ grant_type: "refresh_token", refresh_token: rt, client_id: env[`${s.env}_CLIENT_ID`] || s.oauth.clientId });
  const secret = env[`${s.env}_CLIENT_SECRET`];
  if (secret) form.set("client_secret", secret);
  const res = await f(s.oauth.tokenUrl, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" }, body: form.toString() });
  const body = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number };
  if (!res.ok || !body.access_token) throw new Error(`OAuth refresh failed (${res.status})`);
  tokens.set(s.id, { token: body.access_token, until: Date.now() + Math.max(60, Number(body.expires_in ?? 3600) - 60) * 1000 });
  return body.access_token;
}

function authOf(s: McpServerSpec, env: Env): { headers: Record<string, string>; url: string } {
  const headers: Record<string, string> = Object.fromEntries((s.headers ?? []).map((h) => [h.key, h.value]));
  let url = s.url;
  const need = (field: string) => { const v = field === "ACCESS_TOKEN" ? fresh(s.id) ?? env[`${s.env}_ACCESS_TOKEN`] : env[`${s.env}_${field}`]; if (!v) throw new Error(`Missing ${s.env}_${field}`); return v; };
  if (s.auth === "bearer") headers.Authorization = `Bearer ${need("TOKEN")}`;
  else if (s.auth === "header") headers[s.keyName || "X-API-Key"] = need("API_KEY");
  else if (s.auth === "query") { const u = new URL(url); u.searchParams.set(s.keyName || "api_key", need("API_KEY")); url = u.toString(); }
  else if (s.auth === "basic") headers.Authorization = `Basic ${btoa(`${need("USERNAME")}:${need("PASSWORD")}`)}`;
  else if (s.auth === "oauth2") headers.Authorization = `Bearer ${need("ACCESS_TOKEN")}`;
  return { headers, url };
}

/** Read a JSON-RPC reply with this id from a JSON or SSE response. */
async function replyFor(res: Response, id: number): Promise<Record<string, unknown>> {
  const type = res.headers.get("content-type") ?? "";
  const text = await res.text();
  if (text.length > MAX_REPLY) throw new Error("The MCP server sent back more than 4 MB");
  const msgs: unknown[] = [];
  if (type.includes("text/event-stream")) {
    for (const chunk of text.split(/\r?\n\r?\n/)) {
      const data = chunk.split(/\r?\n/).filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trimStart()).join("\n");
      if (data) { try { msgs.push(JSON.parse(data)); } catch { /* skip */ } }
    }
  } else if (text.trim()) { const v = JSON.parse(text) as unknown; msgs.push(...(Array.isArray(v) ? v : [v])); }
  const hit = msgs.find((m) => m && typeof m === "object" && (m as { id?: unknown }).id === id) as Record<string, unknown> | undefined;
  if (!hit) throw new Error(`The MCP server didn't answer (${res.status})`);
  return hit;
}

/** Modern: tools/call with _meta. Returns undefined when the server is legacy-only. */
async function runModern(url: string, auth: Record<string, string>, tool: string, args: Record<string, unknown>, f: Fetch): Promise<unknown> {
  const meta = { "io.modelcontextprotocol/protocolVersion": MODERN, "io.modelcontextprotocol/clientInfo": { name: "wren-app", version: "1.0" }, "io.modelcontextprotocol/clientCapabilities": {} };
  let params: Record<string, unknown> = { name: tool, arguments: args, _meta: meta };
  for (let round = 0, id = 1; round < 10; round++, id++) {
    const res = await f(url, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", "MCP-Protocol-Version": MODERN, "Mcp-Method": "tools/call", "Mcp-Name": encodeURIComponent(tool), ...auth }, body: JSON.stringify({ jsonrpc: "2.0", id, method: "tools/call", params }), signal: AbortSignal.timeout(60_000) });
    if (res.status === 401 || res.status === 403) throw Object.assign(new Error(`The MCP server refused the sign-in (${res.status})`), { status: res.status });
    let r: Record<string, unknown>;
    try { r = await replyFor(res, id); } catch { return undefined; }
    const err = r.error as { code?: number; message?: string } | undefined;
    if (err) {
      if (err.code === -32602 || err.code === -32603 || err.code === -32020) throw new Error(String(err.message ?? "The tool failed"));
      return undefined; // -32601 / -32600 / -32022 / "initialize first": an older server
    }
    const out = r.result as Record<string, unknown> | undefined;
    if (out?.resultType !== "input_required") return out;
    // Nobody is here to answer: decline questions, offer no roots, refuse sampling.
    const answers: Record<string, unknown> = {};
    for (const [k, q] of Object.entries((out.inputRequests ?? {}) as Record<string, { method: string }>)) {
      if (q.method === "elicitation/create") answers[k] = { action: "decline" };
      else if (q.method === "roots/list") answers[k] = { roots: [] };
      else throw new Error(`The tool needs ${q.method}, which an app's server can't give`);
    }
    params = { name: tool, arguments: args, _meta: meta, inputResponses: answers, ...(out.requestState !== undefined ? { requestState: out.requestState } : {}) };
  }
  throw new Error("The MCP server kept asking for input");
}

export async function runTool(s: McpServerSpec, tool: string, args: Record<string, unknown>, env: Env, f: Fetch = fetch): Promise<unknown> {
  const { headers: auth, url } = authOf(s, env);
  if (!legacyOnly.has(url)) {
    const r = await runModern(url, auth, tool, args, f);
    if (r !== undefined) return r;
    legacyOnly.add(url);
  }
  let session: string | undefined;
  const post = (body: unknown) => f(url, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", "MCP-Protocol-Version": PROTOCOL, ...auth, ...(session ? { "Mcp-Session-Id": session } : {}) }, body: JSON.stringify(body), signal: AbortSignal.timeout(60_000) });
  const init = await post({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: PROTOCOL, capabilities: {}, clientInfo: { name: "wren-app", version: "1.0" } } });
  if (init.status === 401 || init.status === 403) throw Object.assign(new Error(`The MCP server refused the sign-in (${init.status})`), { status: init.status });
  if (!init.ok) throw new Error(`The MCP server answered ${init.status}`);
  session = init.headers.get("mcp-session-id") ?? undefined;
  const hello = await replyFor(init, 1);
  if (hello.error) throw new Error(String((hello.error as { message?: string }).message ?? "initialize failed"));
  await post({ jsonrpc: "2.0", method: "notifications/initialized" }).then((r) => r.body?.cancel()).catch(() => {});
  const call = await post({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: tool, arguments: args } });
  if (!call.ok) throw new Error(`The MCP server answered ${call.status}`);
  const r = await replyFor(call, 2);
  if (session) void f(url, { method: "DELETE", headers: { ...auth, "Mcp-Session-Id": session, "MCP-Protocol-Version": PROTOCOL } }).catch(() => {});
  if (r.error) throw new Error(String((r.error as { message?: string }).message ?? "The tool failed"));
  return r.result;
}

export async function handleMcpCall(req: Request, servers: Record<string, McpServerSpec>, env: Env, f: Fetch = fetch): Promise<Response> {
  if (req.method !== "POST") return json(405, { error: "Use POST" });
  const raw = await req.text();
  if (raw.length > 256_000) return json(413, { error: "Too big" });
  let body: { connection?: unknown; tool?: unknown; arguments?: unknown };
  try { body = JSON.parse(raw) as typeof body; } catch { return json(400, { error: "Send JSON" }); }
  const s = servers[String(body.connection ?? "")];
  const tool = String(body.tool ?? "");
  if (!s || !s.tools.includes(tool)) return json(404, { error: "No such MCP tool in this app" });
  const args = body.arguments && typeof body.arguments === "object" && !Array.isArray(body.arguments) ? (body.arguments as Record<string, unknown>) : {};
  try {
    if (s.auth === "oauth2" && !fresh(s.id) && !env[`${s.env}_ACCESS_TOKEN`]) await refresh(s, env, f);
    let result: unknown;
    try { result = await runTool(s, tool, args, env, f); }
    catch (e) {
      if ((e as { status?: number }).status === 401 && s.auth === "oauth2" && env[`${s.env}_REFRESH_TOKEN`]) { tokens.delete(s.id); await refresh(s, env, f); result = await runTool(s, tool, args, env, f); }
      else throw e;
    }
    return json(200, result ?? {});
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (msg.startsWith("Missing ")) return json(500, { error: `Server is missing ${msg.slice(8)}` });
    return json(502, { error: `The MCP call failed: ${msg}` });
  }
}
