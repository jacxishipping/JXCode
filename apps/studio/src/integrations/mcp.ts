import { McpClient, httpTransport } from "../../../../packages/mcp/src/client.ts";
import { argValue, connectionById, toolOf, toolResultValue, toolsFromList, type IntegrationRef, type McpTool, type Project } from "../../../../packages/core/src/index.ts";
import { loadServer } from "../agents/agents.ts";
import { native, refreshOAuth, type OAuthApp } from "./oauth.ts";
import { vaultGet, vaultSet } from "./vault.ts";
import { askHandler } from "./mcpAsk.ts";

/**
 * v1.0b-2: Wren as an MCP client. Calls go, in order of preference, through the desktop app (no CORS), through
 * your Connect server's /proxy (web studio, needs the relay key) or straight from the browser (servers that allow
 * it). Secrets come from the on-device vault; OAuth uses the server's own sign-in (discovery + registration).
 */

type Init = { method?: string; headers?: Record<string, string>; body?: string; signal?: AbortSignal };
export type Route = "desktop" | "connect" | "direct";

export function routeFor(): Route {
  if (native()?.fetch) return "desktop";
  return loadServer().url && loadServer().relayKey ? "connect" : "direct";
}

/** fetch that gets around CORS when it can. Streams only on the Connect + direct routes. */
export async function wrenFetch(url: string, init: Init = {}): Promise<Response> {
  const route = routeFor();
  if (route === "desktop") {
    const r = await native()!.fetch!(url, { method: init.method ?? "GET", headers: init.headers ?? {}, ...(init.body !== undefined ? { body: init.body } : {}) });
    return new Response(r.status === 204 || r.status === 202 ? null : r.text, { status: r.status, statusText: r.statusText, headers: r.headers });
  }
  if (route === "connect") {
    const s = loadServer();
    const { Authorization, ...rest } = init.headers ?? {};
    const headers: Record<string, string> = { ...pick(rest, ["Content-Type", "Accept", "Mcp-Session-Id", "MCP-Protocol-Version", "Mcp-Method", "Mcp-Name", "Last-Event-ID"]), "X-Wren-Key": s.relayKey, "X-Wren-Target": url };
    const extra = { ...omit(rest, ["Content-Type", "Accept", "Mcp-Session-Id", "MCP-Protocol-Version", "Mcp-Method", "Mcp-Name", "Last-Event-ID"]), ...(Authorization ? { Authorization } : {}) };
    if (Object.keys(extra).length) headers["X-Wren-Headers"] = JSON.stringify(extra);
    return fetch(`${s.url.replace(/\/+$/, "")}/proxy`, { method: init.method ?? "GET", headers, ...(init.body !== undefined ? { body: init.body } : {}), ...(init.signal ? { signal: init.signal } : {}) });
  }
  try { return await fetch(url, init); }
  catch { throw new Error("The MCP server didn't answer, or it blocks calls from browsers. Add your Connect server (Agents → Connect server) or use the Wren desktop app."); }
}
const pick = (o: Record<string, string>, keys: string[]) => Object.fromEntries(Object.entries(o).filter(([k]) => keys.includes(k)));
const omit = (o: Record<string, string>, keys: string[]) => Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));

// ---------------- Sign-in for a connection ----------------

export function mcpOAuthApp(c: IntegrationRef, secrets: Record<string, string>): OAuthApp | null {
  const o = c.api?.oauth;
  return o ? { ...o, ...(secrets.CLIENT_SECRET ? { clientSecret: secrets.CLIENT_SECRET } : {}) } : null;
}

function signed(c: IntegrationRef, secrets: Record<string, string>): { url: string; headers: Record<string, string> } {
  const api = c.api!;
  const headers: Record<string, string> = Object.fromEntries((api.headers ?? []).filter((h) => h.key.trim()).map((h) => [h.key, h.value]));
  let url = api.baseUrl;
  const need = (f: string) => { const v = secrets[f]; if (!v) throw new Error(api.auth === "oauth2" ? "Connect (sign in) first" : `Add the ${f === "TOKEN" ? "token" : "key"} first`); return v; };
  if (api.auth === "bearer") headers.Authorization = `Bearer ${need("TOKEN")}`;
  else if (api.auth === "header") headers[api.keyName || "X-API-Key"] = need("API_KEY");
  else if (api.auth === "query") { const u = new URL(url); u.searchParams.set(api.keyName || "api_key", need("API_KEY")); url = u.toString(); }
  else if (api.auth === "basic") headers.Authorization = `Basic ${btoa(`${need("USERNAME")}:${need("PASSWORD")}`)}`;
  else if (api.auth === "oauth2") headers.Authorization = `Bearer ${need("ACCESS_TOKEN")}`;
  return { url, headers };
}

// ---------------- Sessions ----------------

interface Live { client: McpClient; close(): Promise<void>; key: string }
const live = new Map<string, Live>();
const sessionKey = (c: IntegrationRef, secrets: Record<string, string>) => JSON.stringify([c.api?.baseUrl, c.api?.auth, c.api?.keyName, c.api?.headers, secrets.TOKEN, secrets.API_KEY, secrets.ACCESS_TOKEN, secrets.USERNAME]);

async function open(project: Project, c: IntegrationRef): Promise<Live> {
  let secrets = await vaultGet(project.id, c.id);
  const app = c.api?.auth === "oauth2" ? mcpOAuthApp(c, secrets) : null;
  if (app && secrets.REFRESH_TOKEN && secrets.EXPIRES_AT && Number(secrets.EXPIRES_AT) < Date.now() + 30_000) {
    const t = await refreshOAuth(app, secrets.REFRESH_TOKEN).catch(() => null);
    if (t) { await vaultSet(project.id, c.id, { ...t }); secrets = { ...secrets, ...t }; }
  }
  const key = sessionKey(c, secrets);
  const have = live.get(c.id);
  if (have && have.key === key) return have;
  if (have) { live.delete(c.id); void have.close(); }
  const { url, headers } = signed(c, secrets);
  const f = (u: string, init?: Init) => wrenFetch(u, { ...init, headers: { ...(init?.headers ?? {}), ...headers } });
  const tr = httpTransport(url, { fetch: f as unknown as typeof fetch });
  // 2026-07-28 first (server/discover), the initialize handshake for older servers. Questions a tool asks mid-call
  // (forms, a model reply) open a dialog; Wren shares no folders (roots: none).
  const client = new McpClient((m, o) => tr.send(m, o), { name: "wren-studio", version: "1.0", capabilities: { elicitation: { form: {} }, sampling: {}, roots: {} }, onRequest: askHandler(c.name || "The MCP server") });
  tr.onMessage((m) => void client.receive(m));
  try { await client.connect(); }
  catch (e) {
    const msg = (e as Error).message;
    if (/MCP HTTP 401/.test(msg) || (e as { status?: number }).status === 401) throw Object.assign(new Error(c.api?.auth === "oauth2" ? "The server wants you to sign in again (Connect)." : "The server refused the sign-in (401). It may use OAuth: pick OAuth and press Find sign-in."), { status: 401 });
    throw e;
  }
  const l: Live = { client, key, close: () => tr.close() };
  live.set(c.id, l);
  return l;
}

export function forgetSession(connId: string) { const l = live.get(connId); live.delete(connId); void l?.close(); }

/** Connect + list tools (the Integrations "Load tools" button). */
export async function loadTools(project: Project, connId: string): Promise<{ tools: McpTool[]; server?: { name: string; version?: string } }> {
  const c = connectionById(project, connId);
  if (!c?.api) throw new Error("That connection was removed");
  forgetSession(connId);
  const l = await open(project, c);
  const tools = toolsFromList(await l.client.listTools());
  const info = l.client.server.serverInfo;
  return { tools, ...(info ? { server: { name: info.name, version: info.version } } : {}) };
}

export interface ToolRun { ok: boolean; ms: number; value: unknown; raw: unknown }
/** Run a tool (Test button + Preview). `inputs` are already-evaluated values, converted to the schema's types. */
export async function runMcpTool(project: Project, connId: string, tool: string, inputs: Record<string, unknown>): Promise<ToolRun> {
  const c = connectionById(project, connId);
  if (!c?.api) throw new Error("That MCP server was removed");
  const t = toolOf(c, tool);
  const args = Object.fromEntries(Object.entries(inputs).map(([k, v]) => [k, argValue(v, t?.params.find((p) => p.key === k)?.type ?? "string")]).filter(([, v]) => v !== undefined));
  const t0 = performance.now();
  let l = await open(project, c);
  let r: Awaited<ReturnType<McpClient["callTool"]>>;
  try { r = await l.client.callTool(tool, args); }
  catch (e) {
    // Expired session (server restarted): open a fresh one once.
    if (!/404|session/i.test((e as Error).message)) throw e;
    forgetSession(connId); l = await open(project, c); r = await l.client.callTool(tool, args);
  }
  return { ok: !r.isError, ms: Math.round(performance.now() - t0), value: toolResultValue(r), raw: r };
}

// ---------------- OAuth discovery (MCP authorization spec) ----------------

export interface Discovered { authorizeUrl: string; tokenUrl: string; clientId: string; scopes: string; pkce: true }

const getJson = async (url: string) => { const r = await wrenFetch(url, { headers: { Accept: "application/json" } }); if (!r.ok) throw new Error(String(r.status)); return (await r.json()) as Record<string, unknown>; };

/** Find the server's sign-in: protected-resource metadata → authorization server metadata → dynamic client registration. */
export async function discoverOAuth(mcpUrl: string, redirectUris: string[]): Promise<Discovered> {
  const u = new URL(mcpUrl);
  let issuer = `${u.origin}`;
  let scopes = "";
  // 1. Who signs in for this server? (401 WWW-Authenticate resource_metadata, else the well-known path)
  const probe = await wrenFetch(mcpUrl, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "server/discover", params: { _meta: { "io.modelcontextprotocol/protocolVersion": "2026-07-28", "io.modelcontextprotocol/clientInfo": { name: "wren-studio", version: "1.0" }, "io.modelcontextprotocol/clientCapabilities": {} } } }) }).catch(() => null);
  const www = probe?.headers.get("www-authenticate") ?? "";
  const metaUrl = /resource_metadata="([^"]+)"/.exec(www)?.[1];
  for (const m of [metaUrl, `${u.origin}/.well-known/oauth-protected-resource${u.pathname === "/" ? "" : u.pathname}`, `${u.origin}/.well-known/oauth-protected-resource`].filter(Boolean) as string[]) {
    try { const prm = await getJson(m); const as = (prm.authorization_servers as string[] | undefined)?.[0]; if (as) issuer = as.replace(/\/+$/, ""); if (Array.isArray(prm.scopes_supported)) scopes = (prm.scopes_supported as string[]).join(" "); break; } catch { /* next */ }
  }
  // 2. The authorization server's endpoints.
  const iu = new URL(issuer);
  const path = iu.pathname === "/" ? "" : iu.pathname;
  let asm: Record<string, unknown> | null = null;
  for (const m of [`${iu.origin}/.well-known/oauth-authorization-server${path}`, `${iu.origin}/.well-known/openid-configuration${path}`, `${issuer}/.well-known/openid-configuration`]) {
    try { asm = await getJson(m); break; } catch { /* next */ }
  }
  if (!asm?.authorization_endpoint || !asm.token_endpoint) throw new Error("This server doesn't publish an OAuth sign-in. Use a token or key instead, or fill in your own OAuth app.");
  // 3. Register Wren as a client (public, PKCE).
  if (!asm.registration_endpoint) throw new Error("The server has OAuth but no self-registration: create an OAuth app with it and paste the client ID.");
  const reg = await wrenFetch(String(asm.registration_endpoint), { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ client_name: "Wren", redirect_uris: redirectUris, grant_types: ["authorization_code", "refresh_token"], response_types: ["code"], token_endpoint_auth_method: "none" }) });
  const body = (await reg.json().catch(() => ({}))) as Record<string, unknown>;
  if (!reg.ok || !body.client_id) throw new Error(String(body.error_description ?? body.error ?? `Registration failed (${reg.status})`));
  if (!scopes && Array.isArray(asm.scopes_supported)) scopes = (asm.scopes_supported as string[]).filter((s) => !/^(openid|profile|email|offline_access)$/.test(s)).join(" ");
  return { authorizeUrl: String(asm.authorization_endpoint), tokenUrl: String(asm.token_endpoint), clientId: String(body.client_id), scopes, pkce: true };
}
