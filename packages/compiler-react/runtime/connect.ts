/**
 * Saved API requests from Wren integrations. One request builder shared by the browser (connections without
 * secrets call the API directly) and the server function api/connect (everything with a key, token or OAuth).
 * Only requests saved in the project can be called, and only their declared {params} get filled in.
 */

export interface Param { key: string; type: "string" | "number" | "boolean"; required?: boolean; example?: string }
export interface KV { key: string; value: string }
export interface EndpointSpec { name: string; method: string; path: string; query?: KV[]; headers?: KV[]; body?: string; graphql?: string; params: Param[]; shape?: string }
export interface ConnSpec {
  id: string;
  /** Env var prefix on the server (WEATHER_API → WEATHER_API_KEY). */
  env: string;
  baseUrl: string;
  auth: string;
  keyName?: string;
  graphql?: boolean;
  headers?: KV[];
  oauth?: { tokenUrl: string; clientId: string };
  /** One-click: tokens come from Wren Connect's vault (url = the Connect server). */
  connect?: { provider: string; url: string };
  endpoints: Record<string, EndpointSpec>;
}
export type Inputs = Record<string, unknown>;
export interface BuiltRequest { url: string; method: string; headers: Record<string, string>; body?: string }

const PARAM = /\{([A-Za-z_]\w*)\}/g;
const oneLine = (s: string) => s.replace(/[\r\n]+/g, " ");

function typed(v: unknown, t?: Param["type"]): unknown {
  if (t === "number") { const n = Number(v); return Number.isFinite(n) ? n : 0; }
  if (t === "boolean") return v === true || v === "true" || v === 1 || v === "1";
  if (v == null) return "";
  return typeof v === "object" ? v : String(v);
}

/** "/users/{id}" → "/users/42" (every value URL-encoded). */
export const fillUrl = (t: string, inputs: Inputs) => t.replace(PARAM, (_m, k: string) => encodeURIComponent(String(inputs[k] ?? "")));
/** Headers + query parts: plain text (the URL builder encodes query values). */
export const fillText = (t: string, inputs: Inputs) => oneLine(t.replace(PARAM, (_m, k: string) => String(inputs[k] ?? "")));

/** JSON template: {param} standing alone → a JSON value of its type; inside a string → escaped text. */
export function fillJson(t: string, inputs: Inputs, params: Param[] = []): string {
  let out = "";
  let inStr = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i]!;
    const m = ch === "{" ? /^\{([A-Za-z_]\w*)\}/.exec(t.slice(i)) : null;
    const key = m?.[1];
    if (m && key !== undefined && (key in inputs || params.some((p) => p.key === key))) {
      const v = typed(inputs[key], params.find((p) => p.key === key)?.type);
      out += inStr ? JSON.stringify(typeof v === "object" ? JSON.stringify(v) : String(v)).slice(1, -1) : JSON.stringify(v);
      i += m[0].length - 1;
      continue;
    }
    out += ch;
    if (inStr) { if (ch === "\\") { out += t[i + 1] ?? ""; i++; } else if (ch === '"') inStr = false; }
    else if (ch === '"') inStr = true;
  }
  return out;
}

/** The full request for a saved endpoint. `secret` returns a connection secret by field (TOKEN, API_KEY, …). */
export function buildRequest(c: ConnSpec, endpoint: string, inputs: Inputs, secret: (field: string) => string | undefined): BuiltRequest {
  const ep = c.endpoints[endpoint];
  if (!ep) throw new Error(`Unknown request "${endpoint}"`);
  for (const p of ep.params) if (p.required && (inputs[p.key] === undefined || inputs[p.key] === "")) throw new Error(`${ep.name} needs a value for ${p.key}`);
  const need = (f: string) => { const v = secret(f); if (!v) throw new Error(`Missing ${c.env}_${f}`); return v; };
  let url = c.baseUrl + (c.graphql ? "" : fillUrl(ep.path, inputs));
  const qs = new URLSearchParams();
  for (const q of ep.query ?? []) if (q.key) qs.append(fillText(q.key, inputs), fillText(q.value, inputs));
  const headers: Record<string, string> = {};
  for (const h of [...(c.headers ?? []), ...(ep.headers ?? [])]) if (h.key) headers[oneLine(h.key)] = fillText(h.value, inputs);
  switch (c.auth) {
    case "bearer": headers.Authorization = `Bearer ${need("TOKEN")}`; break;
    case "header": headers[c.keyName || "X-API-Key"] = need("API_KEY"); break;
    case "query": qs.append(c.keyName || "api_key", need("API_KEY")); break;
    case "basic": headers.Authorization = `Basic ${btoa(`${need("USERNAME")}:${secret("PASSWORD") ?? ""}`)}`; break;
    case "oauth2": case "connect": headers.Authorization = `Bearer ${need("ACCESS_TOKEN")}`; break;
  }
  const q = qs.toString();
  if (q) url += (url.includes("?") ? "&" : "?") + q;
  if (c.graphql) {
    const variables = ep.body?.trim() ? (JSON.parse(fillJson(ep.body, inputs, ep.params)) as unknown) : {};
    return { url, method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify({ query: ep.graphql ?? "", variables }) };
  }
  const hasBody = !!ep.body?.trim() && ep.method !== "GET" && ep.method !== "HEAD";
  return { url, method: ep.method, headers: hasBody ? { "Content-Type": "application/json", ...headers } : headers, ...(hasBody ? { body: fillJson(ep.body!, inputs, ep.params) } : {}) };
}

/** JSON when it parses, text otherwise. */
export async function readReply(res: { text(): Promise<string> }): Promise<unknown> {
  const raw = await res.text();
  try { return JSON.parse(raw) as unknown; } catch { return raw; }
}

/** GraphQL answers 200 with { errors } when a query fails: treat that as a failure too. */
function failed(reply: unknown): string | null {
  const errs = reply && typeof reply === "object" ? (reply as { errors?: { message?: string }[] }).errors : undefined;
  return Array.isArray(errs) && errs.length ? String(errs[0]?.message ?? "GraphQL error") : null;
}

/**
 * Call a saved request from the browser. Connections without secrets (in `open`) go straight to the API;
 * everything else goes through the app's own server function, which adds the secret.
 */
export async function callWith(open: Record<string, ConnSpec>, connection: string, endpoint: string, inputs: Inputs = {}): Promise<unknown> {
  const spec = open[connection];
  let res: Response;
  if (spec) {
    const r = buildRequest(spec, endpoint, inputs, () => undefined);
    res = await fetch(r.url, { method: r.method, headers: r.headers, ...(r.body !== undefined ? { body: r.body } : {}) });
  } else {
    res = await fetch("/api/connect", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ connection, endpoint, inputs }) });
  }
  const reply = await readReply(res);
  if (!res.ok) throw new Error(typeof reply === "object" && reply && "error" in reply ? String((reply as { error: unknown }).error) : `${res.status} ${res.statusText}`);
  const gql = failed(reply);
  if (gql) throw new Error(gql);
  // Server-side calls come back shaped already; open ones are shaped here.
  return spec ? shapeReply(spec.endpoints[endpoint]?.shape, reply) : reply;
}

// ---------------- v1.0j: live data sources ----------------

/** A record field key from a column / property name ("Full name" → fullName), same rule as the builder's. */
export function fieldKey(label: string, fallback = "field"): string {
  const words = String(label).replace(/[^A-Za-z0-9]+/g, " ").trim().split(/\s+/).filter(Boolean);
  if (!words.length) return fallback;
  const k = words.map((w, i) => (i === 0 ? w.toLowerCase() : w[0]!.toUpperCase() + w.slice(1).toLowerCase())).join("");
  return /^[0-9]/.test(k) ? `${fallback}${k}` : k;
}
const rec = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const keys = (names: string[]) => { const seen = new Map<string, number>(); return names.map((n, i) => { let k = fieldKey(n || `Column ${i + 1}`); const c = seen.get(k) ?? 0; seen.set(k, c + 1); if (c) k = `${k}${c + 1}`; return k; }); };
const num = (s: unknown) => (typeof s === "string" && /^-?\d+(\.\d+)?$/.test(s.trim()) ? Number(s) : s);
/** A Sheets cell: numbers stay numbers, checkbox cells (TRUE / FALSE) become yes/no. */
const cell = (s: unknown) => (s === "TRUE" ? true : s === "FALSE" ? false : num(s));

/** A Notion property → a plain value. */
function notionValue(p: Record<string, unknown>): unknown {
  const t = String(p.type ?? "");
  const v = p[t] as any;
  const plain = (a: unknown) => (Array.isArray(a) ? a.map((x) => x?.plain_text ?? "").join("") : "");
  switch (t) {
    case "title": case "rich_text": return plain(v);
    case "number": case "checkbox": case "url": case "email": case "phone_number": case "created_time": case "last_edited_time": return v ?? null;
    case "select": case "status": return v?.name ?? "";
    case "multi_select": return Array.isArray(v) ? v.map((x: { name: string }) => x.name).join(", ") : "";
    case "date": return v?.start ?? "";
    case "people": return Array.isArray(v) ? v.map((x: { name?: string }) => x.name ?? "").join(", ") : "";
    case "files": { const f = Array.isArray(v) ? v[0] : null; return f?.file?.url ?? f?.external?.url ?? ""; }
    case "formula": return v ? v[v.type] ?? null : null;
    case "relation": return Array.isArray(v) ? v.length : 0;
    case "unique_id": return v ? `${v.prefix ? `${v.prefix}-` : ""}${v.number}` : "";
    default: return typeof v === "object" ? JSON.stringify(v) : v ?? null;
  }
}
/** A Firestore value → a plain value. */
function firestoreValue(v: Record<string, any>): unknown {
  if ("stringValue" in v) return v.stringValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return Number(v.doubleValue);
  if ("booleanValue" in v) return v.booleanValue;
  if ("timestampValue" in v) return v.timestampValue;
  if ("nullValue" in v) return null;
  if ("referenceValue" in v) return String(v.referenceValue).split("/").pop();
  if ("geoPointValue" in v) return `${v.geoPointValue.latitude},${v.geoPointValue.longitude}`;
  if ("arrayValue" in v) return (v.arrayValue.values ?? []).map(firestoreValue);
  if ("mapValue" in v) return Object.fromEntries(Object.entries(v.mapValue.fields ?? {}).map(([k, x]) => [fieldKey(k), firestoreValue(x as Record<string, any>)]));
  return null;
}

/** Plain records from a service's reply, at the same place in the reply (so itemsPath stays the same). */
export function shapeReply(shape: string | undefined, reply: unknown): unknown {
  if (!shape) return reply;
  const r = rec(reply);
  if (shape === "rows") {
    // Google Sheets: the first row names the columns.
    const rows = Array.isArray(r.values) ? (r.values as unknown[][]) : [];
    const head = keys((rows[0] ?? []).map(String));
    return { ...r, values: rows.slice(1).filter((x) => Array.isArray(x) && x.some((c) => String(c ?? "").trim())).map((row) => Object.fromEntries(head.map((k, i) => [k, cell(row[i] ?? "")]))) };
  }
  if (shape === "airtable") {
    return { ...r, records: (Array.isArray(r.records) ? r.records : []).map((x) => { const o = rec(x); const f = rec(o.fields); return { id: o.id, ...Object.fromEntries(Object.entries(f).map(([k, v]) => [fieldKey(k), Array.isArray(v) ? (v[0] && typeof v[0] === "object" && "url" in v[0] ? (v[0] as { url: string }).url : v.join(", ")) : v])) }; }) };
  }
  if (shape === "notion") {
    return { ...r, results: (Array.isArray(r.results) ? r.results : []).map((x) => { const o = rec(x); return { id: o.id, ...Object.fromEntries(Object.entries(rec(o.properties)).map(([k, v]) => [fieldKey(k), notionValue(rec(v))])) }; }) };
  }
  if (shape === "firestore") {
    return { ...r, documents: (Array.isArray(r.documents) ? r.documents : []).map((x) => { const o = rec(x); return { id: String(o.name ?? "").split("/").pop(), ...Object.fromEntries(Object.entries(rec(o.fields)).map(([k, v]) => [fieldKey(k), firestoreValue(rec(v) as Record<string, any>)])) }; }) };
  }
  return reply;
}
