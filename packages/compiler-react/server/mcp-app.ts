/**
 * /api/mcp: this app as an MCP server (Streamable HTTP, stateless JSON replies). Agents like Claude, Cursor or
 * ChatGPT can read the collections + pages you picked in Wren and run the saved requests you allowed (server-
 * side, with this app's secrets). Protected by MCP_TOKEN (Authorization: Bearer <MCP_TOKEN>) unless you turned
 * that off in Wren. Speaks both eras: 2026-07-28 (server/discover, _meta on every request, resultType + cache
 * hints) and the initialize handshake (2025-11-25 and older).
 */
import { handleConnect, type Env } from "./_connect";
import type { ConnSpec } from "../src/runtime/connect";
import { challenge, memberFromAccess, siteOf, type Member, type MemberAuth } from "./_mcp-auth";

type Fetch = (input: string, init?: { method?: string; headers?: Record<string, string>; body?: string; signal?: AbortSignal }) => Promise<Response>;

export interface AppTool {
  name: string;
  kind: "pages" | "list" | "get" | "call" | "form";
  label: string;
  /** list / get: collection id. call: "connectionId:endpointId". form: the form's name. */
  ref: string;
}
/** v2.6a a form agents can fill in (same fields + checks as on the site). */
export interface AppFormField { key: string; label: string; type: "string" | "number" | "integer" | "boolean"; required?: boolean; enum?: string[]; format?: string; min?: number; max?: number; multiline?: boolean }
export interface AppForm { name: string; fields: AppFormField[]; skipped: string[]; endpoint?: string; successText: string; emails?: boolean }
export interface AppMcpOptions {
  /** Sends the form's notification + auto-reply emails (api/mcp wires this up when the form has emails). */
  sendEmails?: (form: string, values: Record<string, unknown>) => Promise<number>;
}
export interface AppSite {
  name: string;
  version: string;
  requireToken: boolean;
  /** v2.6a who may connect: MCP_TOKEN, the app's own members (OAuth 2.1), both, or anyone. Unset = from requireToken. */
  access?: "token" | "members" | "both" | "open";
  /** members / both: how to check a member + which roles may connect. */
  members?: MemberAuth;
  forms?: Record<string, AppForm>;
  tools: AppTool[];
  pages: { name: string; path: string; title?: string; description?: string }[];
  collections: Record<string, { name: string; fields: { key: string; label: string; type: string }[]; items: Record<string, unknown>[] }>;
  connections: Record<string, ConnSpec>;
}

const PROTOCOLS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const MODERN = ["2026-07-28"];
const M_VERSION = "io.modelcontextprotocol/protocolVersion", M_SERVER = "io.modelcontextprotocol/serverInfo";
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Content-Type, Authorization, Mcp-Session-Id, MCP-Protocol-Version, Mcp-Method, Mcp-Name", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Expose-Headers": "Mcp-Session-Id" };
const out = (status: number, body?: unknown) => new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { ...CORS, ...(body === undefined ? {} : { "Content-Type": "application/json" }), "Cache-Control": "no-store" } });

function safeEq(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

function schemaFor(t: AppTool, site: AppSite): Record<string, unknown> {
  if (t.kind === "list") return { type: "object", properties: { search: { type: "string", description: "Only items containing this text" }, limit: { type: "integer", description: "At most this many (default 50, max 200)" }, offset: { type: "integer", description: "Skip this many" } } };
  if (t.kind === "get") return { type: "object", properties: { field: { type: "string", description: "Field to match on (slug, id, name…)" }, value: { type: "string", description: "Value it must have" }, index: { type: "integer", description: "Or: position in the list, from 0" } } };
  if (t.kind === "call") {
    const [cid, eid] = t.ref.split(":");
    const ep = site.connections[cid ?? ""]?.endpoints[eid ?? ""];
    const props = Object.fromEntries((ep?.params ?? []).map((p) => [p.key, { type: p.type, ...(p.example ? { description: `e.g. ${p.example}` } : {}) }]));
    const req = (ep?.params ?? []).filter((p) => p.required).map((p) => p.key);
    return { type: "object", properties: props, ...(req.length ? { required: req } : {}) };
  }
  if (t.kind === "form") {
    const fm = site.forms?.[t.ref];
    const props = Object.fromEntries((fm?.fields ?? []).map((x) => [x.key, { type: x.type, title: x.label, ...(x.enum?.length ? { enum: x.enum } : {}), ...(x.format ? { format: x.format } : {}), ...(x.min !== undefined ? { minimum: x.min } : {}), ...(x.max !== undefined ? { maximum: x.max } : {}) }]));
    const req = (fm?.fields ?? []).filter((x) => x.required).map((x) => x.key);
    return { type: "object", properties: props, ...(req.length ? { required: req } : {}), additionalProperties: false };
  }
  return { type: "object", properties: {} };
}

const EMAIL = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/;
/** The site's own checks, on the server: required, choices, numbers, emails. Unknown keys are dropped. */
export function checkForm(fm: AppForm, args: Record<string, unknown>): { values: Record<string, unknown>; problems: string[] } {
  const values: Record<string, unknown> = {}, problems: string[] = [];
  for (const f of fm.fields) {
    const v = args[f.key];
    const empty = v === undefined || v === null || v === "";
    if (empty) { if (f.required && f.type !== "boolean") problems.push(`${f.label} is required`); else if (f.required && f.type === "boolean") problems.push(`${f.label} must be checked`); continue; }
    if (f.type === "boolean") {
      const b = typeof v === "boolean" ? v : /^(true|yes|1|on)$/i.test(String(v));
      if (f.required && !b) problems.push(`${f.label} must be checked`);
      values[f.key] = b; continue;
    }
    if (f.type === "number" || f.type === "integer") {
      const n = Number(v);
      if (!Number.isFinite(n) || (f.type === "integer" && !Number.isInteger(n))) { problems.push(`${f.label} must be a ${f.type === "integer" ? "whole number" : "number"}`); continue; }
      if (f.min !== undefined && n < f.min) problems.push(`${f.label} must be at least ${f.min}`);
      if (f.max !== undefined && n > f.max) problems.push(`${f.label} must be at most ${f.max}`);
      values[f.key] = n; continue;
    }
    const t = (typeof v === "string" ? v : typeof v === "object" ? JSON.stringify(v) : String(v)).slice(0, f.multiline ? 20_000 : 2_000);
    if (f.enum?.length && !f.enum.includes(t)) { problems.push(`${f.label} must be one of: ${f.enum.join(", ")}`); continue; }
    if (f.format === "email" && !EMAIL.test(t.trim())) { problems.push(`${f.label} must be an email address`); continue; }
    values[f.key] = f.format === "email" ? t.trim() : t;
  }
  return { values, problems };
}

const text = (v: unknown, structured = true) => ({ content: [{ type: "text", text: typeof v === "string" ? v : JSON.stringify(v, null, 2) }], ...(structured && v && typeof v === "object" && !Array.isArray(v) ? { structuredContent: v } : {}) });

async function callTool(site: AppSite, name: string, args: Record<string, unknown>, env: Env, f: Fetch, who: Member | null, opt: AppMcpOptions): Promise<unknown> {
  const t = site.tools.find((x) => x.name === name);
  if (!t) throw Object.assign(new Error(`Unknown tool ${name}`), { code: -32602 });
  if (t.kind === "form") {
    const fm = site.forms?.[t.ref];
    if (!fm) throw Object.assign(new Error(`Tool ${name} isn't available`), { code: -32602 });
    const { values, problems } = checkForm(fm, args);
    if (problems.length) return { ...text(`Not sent. Fix these and try again:\n- ${problems.join("\n- ")}`, false), isError: true };
    if (!fm.endpoint && !(fm.emails && opt.sendEmails)) return { ...text(`The ${fm.name} form doesn't send anywhere from the server (no webhook or emails set up in Wren)`, false), isError: true };
    let webhook = false, emails = 0;
    if (fm.endpoint) {
      const r = await f(fm.endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ form: fm.name, values, at: new Date().toISOString(), source: "mcp", ...(who ? { member: { id: who.id, email: who.email, name: who.name } } : {}) }) });
      if (!r.ok) return { ...text(`The ${fm.name} form's webhook answered ${r.status}: not sent`, false), isError: true };
      webhook = true;
    }
    if (fm.emails && opt.sendEmails) {
      try { emails = await opt.sendEmails(fm.name, values); } catch { return { ...text(webhook ? "Sent, but the emails couldn't go out" : "Couldn't send the emails", false), isError: !webhook }; }
    }
    return text({ ok: true, message: fm.successText, sent: { webhook, emails } });
  }
  if (t.kind === "pages") return text({ pages: site.pages });
  const col = site.collections[t.ref];
  if (t.kind === "list" && col) {
    const q = String(args.search ?? "").toLowerCase().trim();
    const rows = q ? col.items.filter((r) => Object.values(r).some((v) => String(v ?? "").toLowerCase().includes(q))) : col.items;
    const limit = Math.min(200, Math.max(1, Math.trunc(Number(args.limit ?? 50)) || 50)), offset = Math.max(0, Math.trunc(Number(args.offset ?? 0)) || 0);
    return text({ total: rows.length, items: rows.slice(offset, offset + limit) });
  }
  if (t.kind === "get" && col) {
    let row: Record<string, unknown> | undefined;
    if (args.field !== undefined) row = col.items.find((r) => String(r[String(args.field)] ?? "") === String(args.value ?? ""));
    else if (args.index !== undefined) row = col.items[Math.trunc(Number(args.index))];
    if (!row) return { ...text(`No ${col.name} item matches`), isError: true };
    return text(row);
  }
  if (t.kind === "call") {
    const [connection, endpoint] = t.ref.split(":");
    const res = await handleConnect(new Request("https://app.local/api/connect", { method: "POST", body: JSON.stringify({ connection, endpoint, inputs: args }) }), site.connections, env, f);
    const body = await res.text();
    let v: unknown = body;
    try { v = JSON.parse(body) as unknown; } catch { /* text */ }
    return res.ok ? text(v) : { ...text(v, false), isError: true };
  }
  throw Object.assign(new Error(`Tool ${name} isn't available`), { code: -32602 });
}

const rpcErr = (code: number, message: string, data?: unknown) => Object.assign(new Error(message), { code, ...(data !== undefined ? { data } : {}) });

/** A 2026-07-28 request: no initialize, everything rides in _meta; results say resultType and how long to cache. */
async function answerModern(site: AppSite, m: { id?: unknown; method?: unknown; params?: Record<string, unknown> }, version: string, env: Env, f: Fetch, who: Member | null, opt: AppMcpOptions): Promise<unknown> {
  if (!MODERN.includes(version)) throw rpcErr(-32022, "Unsupported protocol version", { supported: [...MODERN, ...PROTOCOLS], requested: version });
  const info = { name: site.name, version: site.version };
  const priv = accessOf(site) !== "open";
  const stamp = (r: unknown, cache: boolean) => ({ resultType: "complete", ...(r as object), ...(cache ? { ttlMs: 60_000, cacheScope: priv ? "private" : "shared" } : {}), _meta: { [M_SERVER]: info } });
  switch (m.method) {
    case "server/discover": return { resultType: "complete", supportedVersions: [...MODERN, ...PROTOCOLS], capabilities: { tools: {}, resources: {} }, instructions: `The published ${site.name} app. Read its content with the list_/get_ tools and resources.`, ttlMs: 300_000, cacheScope: priv ? "private" : "shared", _meta: { [M_SERVER]: info } };
    case "initialize": case "ping": case "logging/setLevel": case "resources/subscribe": case "subscriptions/listen":
      throw rpcErr(-32601, `${String(m.method)} isn't offered here`);
    case "tools/list": case "resources/list": case "resources/templates/list": return stamp(await answer(site, m, env, f, who, opt), true);
    case "resources/read":
      try { return stamp(await answer(site, m, env, f, who, opt), true); }
      catch (e) { if ((e as { code?: number }).code === -32002) throw rpcErr(-32602, (e as Error).message, { uri: m.params?.uri }); throw e; }
    default: return stamp(await answer(site, m, env, f, who, opt), false);
  }
}

async function answer(site: AppSite, m: { id?: unknown; method?: unknown; params?: Record<string, unknown> }, env: Env, f: Fetch, who: Member | null, opt: AppMcpOptions): Promise<unknown> {
  const p = m.params ?? {};
  switch (m.method) {
    case "initialize": {
      const asked = String(p.protocolVersion ?? "");
      return { protocolVersion: PROTOCOLS.includes(asked) ? asked : PROTOCOLS[0], capabilities: { tools: {}, resources: {} }, serverInfo: { name: site.name, version: site.version }, instructions: `The published ${site.name} app. Read its content with the list_/get_ tools and resources.` };
    }
    case "ping": return {};
    case "tools/list": return { tools: site.tools.map((t) => ({ name: t.name, title: t.label, description: t.kind === "call" ? `${t.label} (runs on the app's server)` : t.kind === "form" ? `${t.label}: fills in and sends it, same checks as on the site${site.forms?.[t.ref]?.skipped.length ? ` (file + signature fields can't be sent here: ${site.forms[t.ref]!.skipped.join(", ")})` : ""}` : t.label, inputSchema: schemaFor(t, site), annotations: { readOnlyHint: t.kind !== "call" && t.kind !== "form", ...(t.kind === "form" ? { destructiveHint: false, idempotentHint: false, openWorldHint: true } : {}) } })) };
    case "tools/call": {
      const args = p.arguments && typeof p.arguments === "object" ? (p.arguments as Record<string, unknown>) : {};
      try { return await callTool(site, String(p.name ?? ""), args, env, f, who, opt); }
      catch (e) { if ((e as { code?: number }).code) throw e; return { ...text(`Failed: ${(e as Error).message}`, false), isError: true }; }
    }
    case "resources/list": return { resources: [
      ...(site.tools.some((t) => t.kind === "pages") ? [{ uri: "app://pages", name: "Pages", mimeType: "application/json" }] : []),
      ...Object.entries(site.collections).map(([id, c]) => ({ uri: `app://collections/${id}`, name: c.name, mimeType: "application/json" })),
    ] };
    case "resources/templates/list": return { resourceTemplates: [] };
    case "resources/read": {
      const uri = String(p.uri ?? "");
      if (uri === "app://pages" && site.tools.some((t) => t.kind === "pages")) return { contents: [{ uri, mimeType: "application/json", text: JSON.stringify(site.pages, null, 2) }] };
      const c = uri.startsWith("app://collections/") ? site.collections[uri.slice(18)] : undefined;
      if (c) return { contents: [{ uri, mimeType: "application/json", text: JSON.stringify({ name: c.name, fields: c.fields, items: c.items }, null, 2) }] };
      throw Object.assign(new Error(`No resource ${uri}`), { code: -32002 });
    }
    default: throw Object.assign(new Error(`Method not found: ${String(m.method)}`), { code: -32601 });
  }
}

const accessOf = (site: AppSite) => site.access ?? (site.requireToken ? "token" : "open");

export async function handleAppMcp(req: Request, site: AppSite, env: Env, f: Fetch = fetch, opt: AppMcpOptions = {}): Promise<Response> {
  if (req.method === "OPTIONS") return out(204);
  if (req.method !== "POST") return new Response(null, { status: 405, headers: { ...CORS, Allow: "POST, OPTIONS" } });
  const access = accessOf(site);
  let who: Member | null = null;
  if (access !== "open") {
    const got = /^Bearer\s+(.+)$/i.exec(req.headers.get("authorization") ?? "")?.[1] ?? "";
    const want = env.MCP_TOKEN ?? "";
    const byToken = (access === "token" || access === "both") && !!want && safeEq(got, want);
    const members = (access === "members" || access === "both") && !!site.members;
    if (!byToken) {
      if (members) who = await memberFromAccess(got, siteOf(req, env), site.members!, env);
      if (!who) {
        if (access === "token" && !want) return out(503, { jsonrpc: "2.0", id: null, error: { code: -32000, message: "Set MCP_TOKEN in this app's server env vars to turn its MCP server on" } });
        return new Response(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32001, message: members ? "Sign in as a member of this app" : "Unauthorized" } }), { status: 401, headers: { ...CORS, "Content-Type": "application/json", "WWW-Authenticate": members ? challenge(siteOf(req, env)) : 'Bearer realm="mcp"', "Access-Control-Expose-Headers": "WWW-Authenticate, Mcp-Session-Id" } });
      }
    }
  }
  const raw = await req.text();
  if (raw.length > 512_000) return out(413, { jsonrpc: "2.0", id: null, error: { code: -32600, message: "Too big" } });
  let msg: unknown;
  try { msg = JSON.parse(raw); } catch { return out(400, { jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }); }
  const list = (Array.isArray(msg) ? msg : [msg]) as { id?: unknown; method?: unknown; params?: Record<string, unknown> }[];
  const replies: unknown[] = [];
  for (const m of list) {
    if (!m || typeof m !== "object" || typeof m.method !== "string") continue;
    if (m.id === undefined || m.id === null) continue; // notification
    const meta = (m.params?._meta ?? {}) as Record<string, unknown>;
    const modern = typeof meta[M_VERSION] === "string" ? String(meta[M_VERSION]) : null;
    if (modern && !Array.isArray(msg)) {
      const hv = req.headers.get("mcp-protocol-version"), hm = req.headers.get("mcp-method");
      if ((hv && hv !== modern) || (hm && hm !== m.method)) return out(400, { jsonrpc: "2.0", id: m.id, error: { code: -32020, message: "MCP headers don't match the request" } });
    }
    try { replies.push({ jsonrpc: "2.0", id: m.id, result: modern ? await answerModern(site, m, modern, env, f, who, opt) : await answer(site, m, env, f, who, opt) }); }
    catch (e) { const d = (e as { data?: unknown }).data; replies.push({ jsonrpc: "2.0", id: m.id, error: { code: (e as { code?: number }).code ?? -32603, message: (e as Error).message, ...(d !== undefined ? { data: d } : {}) } }); }
  }
  if (!replies.length) return out(202);
  return out(200, Array.isArray(msg) ? replies : replies[0]);
}
