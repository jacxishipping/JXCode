import type { ApiConnection, ApiEndpoint, ApiParam, IntegrationRef, Project, Step, VarField } from "./types.ts";
import type { Issue } from "./validate.ts";
import { newId } from "./walk.ts";
import { addAction, addStateVar, addTrigger, updateStateVar, walkSteps } from "./model.ts";
import { ONE_CLICK, addOneClick, oneClickById } from "./oneclick.ts";

/**
 * v1.0 integration platform. Every integration is a manifest (data, not code): what it is, how it signs in
 * (OAuth first; API keys only when a service has no OAuth) and what it adds. Connections live in
 * project.integrations with non-secret settings only: secrets stay in the studio's on-device vault and in
 * env vars of exported apps, whose server function is the only thing that ever sees them.
 */

export type IntegrationCategory = "api" | "automation" | "analytics" | "payments" | "email" | "sms" | "crm" | "data" | "storage" | "maps" | "scheduling" | "chat" | "social" | "video" | "ai" | "commerce" | "backend" | "design" | "finance";
export const CATEGORY_LABEL: Record<IntegrationCategory, string> = {
  api: "APIs", automation: "Automation", analytics: "Analytics", payments: "Payments", email: "Email", sms: "SMS", crm: "CRM", data: "Data", storage: "Storage",
  maps: "Maps", scheduling: "Scheduling", chat: "Chat", social: "Social", video: "Video", ai: "AI", commerce: "Commerce", backend: "Backends", design: "Design", finance: "Finance",
};

export interface IntegrationSetting { key: string; label: string; placeholder?: string; required?: boolean; pattern?: string; help?: string }
export interface IntegrationManifest {
  id: string;
  name: string;
  category: IntegrationCategory;
  description: string;
  /** Matte brand color + a short glyph for the tile. */
  color: string;
  glyph: string;
  /** "custom": the connection picks (generic API connectors). */
  auth: "oauth" | "apiKey" | "none" | "custom";
  /** Required for apiKey integrations: why OAuth isn't possible. */
  whyNoOAuth?: string;
  /** One-click OAuth through Wren Connect (no setup for the user). */
  oneClick?: boolean;
  /** Kept so older projects still open; not offered in the catalog. */
  legacy?: boolean;
  kind: "api" | "graphql" | "webhook" | "snippet" | "mcp";
  /** Can be added more than once (one connection per API). */
  multiple?: boolean;
  settings?: IntegrationSetting[];
  docs?: string;
}

export const INTEGRATIONS: IntegrationManifest[] = [
  ...ONE_CLICK.map((t): IntegrationManifest => ({ id: t.id, name: t.name, category: t.category, kind: "api", auth: "oauth", oneClick: true, color: t.color, glyph: t.glyph, description: t.description })),
  { id: "rest", name: "Custom API", category: "api", kind: "api", auth: "custom", multiple: true, color: "#3B6E8F", glyph: "{}",
    description: "Any other HTTP API, for developers: your own OAuth 2 app, or a key when the API has no OAuth. Services in this catalog connect in one click instead." },
  { id: "graphql", name: "GraphQL API", category: "api", kind: "graphql", auth: "custom", multiple: true, color: "#9B3D7A", glyph: "◇",
    description: "Any GraphQL endpoint: saved queries + mutations with variables, used like any other request." },
  { id: "webhook", name: "Webhook", category: "automation", kind: "webhook", auth: "none", color: "#5E6A7D", glyph: "↯",
    description: "Send form entries to Zapier, Make, n8n or your own server.",
    settings: [{ key: "url", label: "Webhook URL", placeholder: "https://hooks.zapier.com/…", required: true }] },
  { id: "mcp", name: "MCP server", category: "ai", kind: "mcp", auth: "custom", multiple: true, color: "#6B5B95", glyph: "⌘",
    description: "Any MCP server (Linear, Notion, Stripe, GitHub, your own…): use its tools from actions in the studio and in exported apps. Signs in with the server's own OAuth when it has it." },
  { id: "google-analytics", name: "Google Analytics 4 (ID only)", category: "analytics", kind: "snippet", auth: "none", legacy: true, color: "#C77C2E", glyph: "GA",
    description: "Page views + events in GA4. Only a public measurement ID: nothing to sign in to.",
    settings: [{ key: "measurementId", label: "Measurement ID", placeholder: "G-XXXXXXXXXX", required: true, pattern: "^G-[A-Z0-9]{4,}$" }] },
];

export const manifestOf = (id: string | undefined) => INTEGRATIONS.find((m) => m.id === id);
export const providerOf = (c: IntegrationRef) => c.provider ?? c.id;
export const connectionById = (p: Project, id: unknown) => p.integrations.find((c) => c.id === id);
export const connectionName = (c: IntegrationRef) => c.name || manifestOf(providerOf(c))?.name || c.id;
/** Connections that hold saved requests (REST + GraphQL). */
export const apiConnections = (p: Project) => p.integrations.filter((c) => !!c.api && providerOf(c) !== "mcp");
export const endpointById = (c: IntegrationRef | undefined, id: unknown) => c?.api?.endpoints.find((e) => e.id === id);
export const isGraphql = (c: IntegrationRef) => providerOf(c) === "graphql";

const bump = (p: Project): Project => ({ ...p, version: p.version + 1 });
const uniqueName = (taken: string[], base: string) => { let n = base, i = 2; while (taken.includes(n)) n = `${base} ${i++}`; return n; };

export function addConnection(p: Project, provider: string, name?: string): { project: Project; id: string } {
  if (oneClickById(provider)) return addOneClick(p, provider);
  const m = manifestOf(provider);
  if (!m) return { project: p, id: "" };
  if (!m.multiple) {
    const have = p.integrations.find((c) => providerOf(c) === provider);
    if (have) return { project: p, id: have.id };
    return { project: bump({ ...p, integrations: [...p.integrations, { id: provider, config: {} }] }), id: provider };
  }
  const id = newId("conn");
  const label = uniqueName(p.integrations.map(connectionName), name || (m.kind === "graphql" ? "GraphQL API" : m.kind === "mcp" ? "MCP server" : "API"));
  const api: ApiConnection = { baseUrl: "https://", auth: "none", endpoints: [] };
  return { project: bump({ ...p, integrations: [...p.integrations, { id, provider, name: label, config: {}, api, ...(m.kind === "mcp" ? { mcp: { tools: [] } } : {}) }] }), id };
}

export const updateConnection = (p: Project, id: string, patch: Partial<Omit<IntegrationRef, "id" | "api">>): Project =>
  bump({ ...p, integrations: p.integrations.map((c) => (c.id === id ? { ...c, ...patch, ...(patch.name !== undefined ? { name: uniqueName(p.integrations.filter((x) => x.id !== id).map(connectionName), patch.name.trim() || "API") } : {}) } : c)) });

export const updateApi = (p: Project, id: string, patch: Partial<ApiConnection>): Project =>
  bump({ ...p, integrations: p.integrations.map((c) => (c.id === id && c.api ? { ...c, api: { ...c.api, ...patch } } : c)) });

/** Steps pointing at a removed connection / request fall back to their plain URL (and show up in Issues). */
function unhook(p: Project, match: (s: Step & { kind: "apiRequest" }) => boolean, mcpGone?: (s: Step & { kind: "mcpTool" }) => boolean): Project {
  const fix = (steps: Step[]): Step[] => steps.map((s) => {
    if (s.kind === "if") return { ...s, then: fix(s.then), else: fix(s.else) };
    if (s.kind === "repeat") return { ...s, steps: fix(s.steps) };
    if (s.kind === "apiRequest") { const o = s.onError ? { ...s, onError: fix(s.onError) } : s; return match(o) ? { ...o, connection: undefined, endpoint: undefined, inputs: undefined } : o; }
    if (s.kind === "mcpTool") { const o = s.onError ? { ...s, onError: fix(s.onError) } : s; return mcpGone?.(o) ? { ...o, connection: "", tool: "" } : o; }
    return s;
  });
  return { ...p, logic: { ...p.logic, actions: p.logic.actions.map((a) => ({ ...a, steps: fix(a.steps) })) } };
}

export function removeConnection(p: Project, id: string): Project {
  const appMcp = p.appMcp ? { ...p.appMcp, endpoints: p.appMcp.endpoints.filter((e) => !e.startsWith(`${id}:`)) } : undefined;
  return bump(unhook({ ...p, integrations: p.integrations.filter((c) => c.id !== id), ...(appMcp ? { appMcp } : {}) }, (s) => s.connection === id, (s) => s.connection === id));
}

// ---------------- Saved requests ----------------

const PARAM_RE = /\{([A-Za-z_][\w]*)\}/g;
/** {params} used anywhere in a request, keeping the types + examples already set. */
export function detectParams(ep: Pick<ApiEndpoint, "path" | "query" | "headers" | "body" | "graphql" | "params">): ApiParam[] {
  const seen: string[] = [];
  const scan = (t?: string) => { for (const m of (t ?? "").matchAll(PARAM_RE)) if (!seen.includes(m[1]!)) seen.push(m[1]!); };
  scan(ep.path); for (const q of ep.query ?? []) { scan(q.key); scan(q.value); } for (const h of ep.headers ?? []) scan(h.value); scan(ep.body);
  return seen.map((key) => ep.params.find((x) => x.key === key) ?? { key, type: "string" as const });
}

export function addEndpoint(p: Project, connId: string, name = "Get items"): { project: Project; id: string } {
  const c = connectionById(p, connId);
  if (!c?.api) return { project: p, id: "" };
  const id = newId("ep");
  const gql = isGraphql(c);
  const ep: ApiEndpoint = gql
    ? { id, name: uniqueName(c.api.endpoints.map((e) => e.name), name), method: "POST", path: "", graphql: "query Items {\n  items {\n    id\n    name\n  }\n}", body: "{}", params: [], itemsPath: "data.items" }
    : { id, name: uniqueName(c.api.endpoints.map((e) => e.name), name), method: "GET", path: "/items", params: [], itemsPath: "" };
  return { project: updateApi(p, connId, { endpoints: [...c.api.endpoints, ep] }), id };
}

export function updateEndpoint(p: Project, connId: string, epId: string, patch: Partial<Omit<ApiEndpoint, "id">>): Project {
  const c = connectionById(p, connId);
  if (!c?.api) return p;
  return updateApi(p, connId, { endpoints: c.api.endpoints.map((e) => {
    if (e.id !== epId) return e;
    const next = { ...e, ...patch, ...(patch.name !== undefined ? { name: uniqueName(c.api!.endpoints.filter((x) => x.id !== epId).map((x) => x.name), patch.name.trim() || "Request") } : {}) };
    return patch.params ? next : { ...next, params: detectParams(next) };
  }) });
}

export function removeEndpoint(p: Project, connId: string, epId: string): Project {
  const c = connectionById(p, connId);
  if (!c?.api) return p;
  return unhook(updateApi(p, connId, { endpoints: c.api.endpoints.filter((e) => e.id !== epId) }), (s) => s.connection === connId && s.endpoint === epId);
}

/** a.b.0.c paths into a reply ("" = the whole reply). */
export function getPath(v: unknown, path: string): unknown {
  if (!path) return v;
  let cur: unknown = v;
  for (const k of path.split(".")) { if (cur == null || typeof cur !== "object") return undefined; cur = (cur as Record<string, unknown>)[k]; }
  return cur;
}

/** Where the list is in a reply + the fields of its items (top-level text, number and yes/no values). */
export function fieldsFromSample(sample: unknown, itemsPath?: string): { itemsPath: string; fields: VarField[] } {
  let path = itemsPath ?? "";
  if (itemsPath === undefined || !Array.isArray(getPath(sample, path))) {
    const find = (v: unknown, at: string, depth: number): string | null => {
      if (Array.isArray(v)) return at;
      if (!v || typeof v !== "object" || depth > 3) return null;
      for (const [k, x] of Object.entries(v as Record<string, unknown>)) { const r = find(x, at ? `${at}.${k}` : k, depth + 1); if (r !== null) return r; }
      return null;
    };
    path = find(sample, "", 0) ?? "";
  }
  const list = getPath(sample, path);
  const first = Array.isArray(list) ? list.find((x) => x && typeof x === "object" && !Array.isArray(x)) : undefined;
  const fields: VarField[] = [];
  for (const [k, x] of Object.entries((first ?? {}) as Record<string, unknown>)) {
    const type = typeof x === "number" ? "number" : typeof x === "boolean" ? "boolean" : typeof x === "string" ? "string" : null;
    if (type && fields.length < 40) fields.push({ key: k, type });
  }
  return { itemsPath: path, fields };
}

// ---------------- Secrets + env vars ----------------

/** "Weather API" → WEATHER_API. Unique per project, so two connections never share env vars. */
export function envPrefix(p: Project, c: IntegrationRef): string {
  const base = (connectionName(c).toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_+|_+$/g, "") || "API").replace(/^(\d)/, "API_$1");
  const clash = p.integrations.filter((x) => x.id !== c.id && x.api && (connectionName(x).toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_+|_+$/g, "") || "API").replace(/^(\d)/, "API_$1") === base);
  return clash.length && p.integrations.indexOf(c) > p.integrations.indexOf(clash[0]!) ? `${base}_${p.integrations.indexOf(c) + 1}` : base;
}

export interface SecretField { field: string; label: string; help?: string; optional?: boolean }
/** Secrets a connection needs (the studio keeps them in its vault; exports read `${prefix}_${field}` env vars). */
export function secretFields(c: IntegrationRef): SecretField[] {
  switch (c.api?.auth) {
    case "connect": return [];
    case "bearer": return [{ field: "TOKEN", label: "Token" }];
    case "header": case "query": return [{ field: "API_KEY", label: "API key" }];
    case "basic": return [{ field: "USERNAME", label: "Username" }, { field: "PASSWORD", label: "Password" }];
    case "oauth2": return [{ field: "CLIENT_SECRET", label: "Client secret", help: "Only if your OAuth app has one (PKCE apps don't)", optional: true }];
    default: return [];
  }
}
/** Env vars an exported app needs for a connection (with what each is). */
export function envVarsOf(p: Project, c: IntegrationRef): { key: string; label: string }[] {
  const pre = envPrefix(p, c);
  if (c.api?.auth === "connect") return [{ key: `${pre}_WREN_KEY`, label: "Filled in by JXCode when you export (gets fresh tokens from Connect)" }];
  if (c.api?.auth === "oauth2") return [
    { key: `${pre}_CLIENT_ID`, label: "OAuth client ID" }, { key: `${pre}_CLIENT_SECRET`, label: "OAuth client secret (blank for PKCE apps)" },
    { key: `${pre}_REFRESH_TOKEN`, label: `Refresh token (npm run connect -- ${pre.toLowerCase()})` }, { key: `${pre}_ACCESS_TOKEN`, label: "Access token (optional, refreshed for you)" },
  ];
  return secretFields(c).map((f) => ({ key: `${pre}_${f.field}`, label: f.label }));
}

/** What the runtime + server need to call a connection's saved requests (no secrets in here, ever). */
export interface ConnSpec {
  id: string; env: string; baseUrl: string; auth: string; keyName?: string; graphql?: boolean;
  headers?: { key: string; value: string }[];
  oauth?: { tokenUrl: string; clientId: string };
  connect?: { provider: string; url: string };
  endpoints: Record<string, { name: string; method: string; path: string; query?: { key: string; value: string }[]; headers?: { key: string; value: string }[]; body?: string; graphql?: string; params: ApiParam[] }>;
}
export function connSpec(p: Project, c: IntegrationRef): ConnSpec | null {
  if (!c.api) return null;
  const a = c.api;
  return {
    id: c.id, env: envPrefix(p, c), baseUrl: a.baseUrl.replace(/\/+$/, ""), auth: a.auth,
    ...(a.keyName ? { keyName: a.keyName } : {}), ...(isGraphql(c) ? { graphql: true } : {}),
    ...(a.headers?.some((h) => h.key.trim()) ? { headers: a.headers.filter((h) => h.key.trim()) } : {}),
    ...(a.auth === "oauth2" && a.oauth ? { oauth: { tokenUrl: a.oauth.tokenUrl, clientId: a.oauth.clientId } } : {}),
    ...(a.auth === "connect" && a.connect ? { connect: { provider: a.connect.provider, url: c.config.connectUrl ?? "" } } : {}),
    endpoints: Object.fromEntries(a.endpoints.map((e) => [e.id, {
      name: e.name, method: e.method, path: e.path, params: e.params,
      ...(e.query?.some((q) => q.key.trim()) ? { query: e.query.filter((q) => q.key.trim()) } : {}),
      ...(e.headers?.some((h) => h.key.trim()) ? { headers: e.headers.filter((h) => h.key.trim()) } : {}),
      ...(e.body?.trim() ? { body: e.body } : {}), ...(e.graphql?.trim() ? { graphql: e.graphql } : {}),
      ...(e.shape ? { shape: e.shape } : {}),
    }])),
  };
}

// ---------------- Data sources ----------------

const lit = (v: string | undefined, t: ApiParam["type"]) => (t === "number" ? String(Number(v) || 0) : t === "boolean" ? (v === "true" ? "true" : "false") : `'${(v ?? "").replace(/['\\]/g, "")}'`);

/** "Use as data source": a list variable shaped like the reply + an action that fills it when the page opens. */
export function useAsDataSource(p: Project, connId: string, epId: string, pageId: string): { project: Project; key: string; actionId: string } | null {
  const c = connectionById(p, connId), ep = endpointById(c, epId);
  if (!c || !ep) return null;
  const v = addStateVar(p, ep.name, "list");
  let q = updateStateVar(v.project, v.key, { fields: ep.fields ?? [], item: "object" });
  const step: Step = { kind: "apiRequest", method: ep.method, url: "", connection: connId, endpoint: epId, inputs: ep.params.map((x) => ({ key: x.key, value: lit(x.example, x.type) })), map: [{ path: ep.itemsPath ?? "", key: v.key }] };
  const a = addAction(q, `Load ${ep.name}`, [step]);
  q = addTrigger(a.project, pageId, { kind: "load", action: a.id }).project;
  return { project: bump(q), key: v.key, actionId: a.id };
}

// ---------------- Checks ----------------

export const urlOk = (u: string) => /^https:\/\/[^\s/]+/i.test(u) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(u);

export function integrationIssues(p: Project): Issue[] {
  const out: Issue[] = [];
  p.integrations.forEach((c, i) => {
    const path = `integrations[${i}]`;
    const m = manifestOf(providerOf(c));
    if (!m) { out.push({ level: "warning", path, message: `Unknown integration "${providerOf(c)}"` }); return; }
    for (const s of m.settings ?? []) {
      const v = (c.config[s.key] ?? "").trim();
      if (s.required && !v) out.push({ level: "warning", path: `${path}.config.${s.key}`, message: `${m.name}: add the ${s.label}` });
      else if (v && s.pattern && !new RegExp(s.pattern).test(v)) out.push({ level: "error", path: `${path}.config.${s.key}`, message: `${m.name}: "${v}" doesn't look like a ${s.label}` });
      else if (v && s.key === "url" && !urlOk(v)) out.push({ level: "error", path: `${path}.config.${s.key}`, message: `${m.name}: the URL must start with https://` });
    }
    const a = c.api;
    if (!a) return;
    const name = connectionName(c);
    if (!urlOk(a.baseUrl)) out.push({ level: "error", path: `${path}.api.baseUrl`, message: `${name}: the base URL must start with https:// (http only for localhost)` });
    if ((a.auth === "header" || a.auth === "query") && !a.keyName?.trim()) out.push({ level: "error", path: `${path}.api.keyName`, message: `${name}: name the ${a.auth === "header" ? "header" : "query parameter"} that carries the key` });
    if (a.auth === "oauth2") {
      const o = a.oauth;
      if (!o || !urlOk(o.authorizeUrl) || !urlOk(o.tokenUrl)) out.push({ level: "error", path: `${path}.api.oauth`, message: `${name}: OAuth needs an authorize URL + token URL (https)` });
      else if (!o.clientId.trim()) out.push({ level: "error", path: `${path}.api.oauth.clientId`, message: `${name}: add your OAuth app's client ID` });
    }
    const names = new Set<string>();
    a.endpoints.forEach((e, j) => {
      const ep = `${path}.api.endpoints[${j}]`;
      if (names.has(e.name)) out.push({ level: "error", path: ep, message: `${name}: two requests are called "${e.name}"` });
      names.add(e.name);
      if (!isGraphql(c) && !/^\/|^$/.test(e.path)) out.push({ level: "error", path: `${ep}.path`, message: `${name} › ${e.name}: the path starts with / (it goes after ${a.baseUrl})` });
      if (isGraphql(c) && !e.graphql?.trim()) out.push({ level: "error", path: `${ep}.graphql`, message: `${name} › ${e.name}: write the GraphQL query` });
      if (e.body?.trim() && !jsonTemplateOk(e.body)) out.push({ level: "error", path: `${ep}.body`, message: `${name} › ${e.name}: the body isn't valid JSON (with {params} as values)` });
    });
  });
  // Steps that call saved requests
  const steps = p.logic.actions.flatMap((act) => [...walkSteps(act.steps)].map((s) => ({ s, act })));
  for (const { s, act } of steps) {
    if (s.kind !== "apiRequest" || !s.connection) continue;
    const c = connectionById(p, s.connection), ep = endpointById(c, s.endpoint);
    const path = `logic.actions.${act.id}`;
    if (!c) { out.push({ level: "error", path, message: `${act.name}: the API connection was removed` }); continue; }
    if (!ep) { out.push({ level: "error", path, message: `${act.name}: pick a saved request from ${connectionName(c)}` }); continue; }
    for (const prm of ep.params) if (prm.required && !s.inputs?.find((x) => x.key === prm.key)?.value.trim()) out.push({ level: "error", path, message: `${act.name}: ${ep.name} needs a value for {${prm.key}}` });
  }
  return out;
}

/** A JSON body template is valid when it parses with every {param} standing in for a value. */
export function jsonTemplateOk(t: string): boolean {
  let out = "", inStr = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i]!;
    if (inStr) { out += ch; if (ch === "\\") { out += t[++i] ?? ""; } else if (ch === '"') inStr = false; continue; }
    if (ch === '"') { inStr = true; out += ch; continue; }
    const m = /^\{([A-Za-z_]\w*)\}/.exec(t.slice(i));
    if (m) { out += "0"; i += m[0].length - 1; continue; }
    out += ch;
  }
  try { JSON.parse(out); return true; } catch { return false; }
}
