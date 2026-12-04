import type { AppMcpServer, IntegrationRef, McpParam, McpTool, Project } from "./types.ts";
import { connectionById, connectionName, providerOf, updateApi } from "./integrations.ts";
import { formNodes } from "./email.ts";
import { isFieldType } from "./forms.ts";
import type { Node } from "./types.ts";

/**
 * v1.0b-2: MCP both ways.
 *  - Wren as an MCP client: an "MCP server" connection (URL + sign-in, reusing the API connection's auth) and the
 *    "Use MCP tool" step. The studio calls it live; exported apps call it through their server function.
 *  - Exported apps as MCP servers: project.appMcp picks what agents can read (collections, pages) and do (saved
 *    requests, run server-side with the app's secrets) at /api/mcp.
 */

export const isMcp = (c: IntegrationRef | undefined) => !!c && providerOf(c) === "mcp";
export const mcpConnections = (p: Project) => p.integrations.filter(isMcp);
export const toolOf = (c: IntegrationRef | undefined, name: unknown) => c?.mcp?.tools.find((t) => t.name === name);
export const toolLabel = (t: McpTool) => t.title || t.name.replace(/[_-]+/g, " ").replace(/^\w/, (x) => x.toUpperCase());

const TYPES = new Set(["string", "number", "integer", "boolean", "object", "array"]);
/** A tool's parameters from its JSON Schema (top-level properties; nested objects are filled as JSON). */
export function paramsFromSchema(schema: unknown): McpParam[] {
  const s = (schema && typeof schema === "object" ? schema : {}) as { properties?: Record<string, Record<string, unknown>>; required?: unknown };
  const req = Array.isArray(s.required) ? s.required.map(String) : [];
  return Object.entries(s.properties ?? {}).slice(0, 60).map(([key, d]) => {
    let t = d?.type;
    if (Array.isArray(t)) t = t.find((x) => x !== "null");
    const type = (typeof t === "string" && TYPES.has(t) ? t : Array.isArray(d?.enum) ? "string" : "string") as McpParam["type"];
    const desc = typeof d?.description === "string" ? d.description.slice(0, 300) : undefined;
    const en = Array.isArray(d?.enum) ? d.enum.slice(0, 50).map(String) : undefined;
    return { key, type, ...(req.includes(key) ? { required: true } : {}), ...(desc ? { description: desc } : {}), ...(en ? { enum: en } : {}) };
  });
}

/** tools/list result → what the project stores (no schemas beyond the params, no server text beyond descriptions). */
export function toolsFromList(list: { name: string; title?: string; description?: string; inputSchema?: unknown; annotations?: Record<string, unknown> }[]): McpTool[] {
  return list.filter((t) => typeof t?.name === "string" && t.name).slice(0, 300).map((t) => ({
    name: t.name,
    ...(t.title || t.annotations?.title ? { title: String(t.title ?? t.annotations?.title).slice(0, 120) } : {}),
    ...(t.description ? { description: String(t.description).slice(0, 600) } : {}),
    params: paramsFromSchema(t.inputSchema),
    ...(t.annotations?.readOnlyHint === true ? { readOnly: true } : {}),
    ...(t.annotations?.destructiveHint === true ? { destructive: true } : {}),
  }));
}

const bump = (p: Project): Project => ({ ...p, version: p.version + 1 });

export function setMcpUrl(p: Project, connId: string, url: string): Project {
  return updateApi(p, connId, { baseUrl: url.trim() });
}

/** Save the tools a server offers (after Connect / Reload). Steps keep working: unknown tools show up in Issues. */
export function setMcpTools(p: Project, connId: string, tools: McpTool[], server?: { name: string; version?: string }): Project {
  return bump({
    ...p,
    integrations: p.integrations.map((c) => c.id === connId ? { ...c, mcp: { tools, ...(server?.name ? { server: { name: String(server.name).slice(0, 80), ...(server.version ? { version: String(server.version).slice(0, 40) } : {}) } } : {}), loadedAt: new Date().toISOString() } } : c),
  });
}

/** Turn a formula result into what the tool's schema wants. */
export function argValue(v: unknown, type: McpParam["type"]): unknown {
  if (v === undefined || v === null || v === "") return undefined;
  switch (type) {
    case "number": { const n = Number(v); return Number.isFinite(n) ? n : undefined; }
    case "integer": { const n = Math.trunc(Number(v)); return Number.isFinite(n) ? n : undefined; }
    case "boolean": return typeof v === "boolean" ? v : String(v).toLowerCase() === "true" || v === 1 || v === "1";
    case "object": case "array":
      if (typeof v === "string") { try { return JSON.parse(v); } catch { return type === "array" ? v.split(",").map((x) => x.trim()).filter(Boolean) : undefined; } }
      return v;
    default: return typeof v === "string" ? v : typeof v === "object" ? JSON.stringify(v) : String(v);
  }
}

/** A tools/call result → one value to pick from: structured content, else the text parsed as JSON, else the text. */
export function toolResultValue(r: { content?: { type: string; text?: string }[]; structuredContent?: unknown }): unknown {
  if (r.structuredContent !== undefined && r.structuredContent !== null) return r.structuredContent;
  const text = (r.content ?? []).filter((c) => c.type === "text").map((c) => c.text ?? "").join("\n");
  const t = text.trim();
  if (t.startsWith("{") || t.startsWith("[")) { try { return JSON.parse(t); } catch { /* plain text */ } }
  return text;
}

// ---------------- The exported app's own MCP server ----------------

export const defaultAppMcp = (): AppMcpServer => ({ enabled: false, collections: [], endpoints: [], pages: true, requireToken: true });
export const appMcpOf = (p: Project): AppMcpServer => ({ ...defaultAppMcp(), ...(p.appMcp ?? {}) });
export function setAppMcp(p: Project, patch: Partial<AppMcpServer>): Project {
  return bump({ ...p, appMcp: { ...appMcpOf(p), ...patch } });
}

/** Tool names agents see for the app (stable, snake_case, unique). */
export const slugTool = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40) || "item";
export type AppMcpAccess = "token" | "members" | "both" | "open";
/** Who may connect (older projects only had requireToken). */
export const appMcpAccess = (a: AppMcpServer): AppMcpAccess => a.access ?? (a.requireToken ? "token" : "open");
/** Members can only sign in when the app has sign-in switched on. */
export const membersPossible = (p: Project) => !!p.auth?.enabled;
export const usesMembers = (p: Project) => { const x = appMcpAccess(appMcpOf(p)); return (x === "members" || x === "both") && membersPossible(p); };
export const usesToken = (p: Project) => { const x = appMcpAccess(appMcpOf(p)); return x === "token" || x === "both" || ((x === "members") && !membersPossible(p)); };

/** v2.6a one form field as an MCP tool input. Files + signatures can't come through MCP, so they're left out. */
export interface AppFormField { key: string; label: string; type: "string" | "number" | "integer" | "boolean"; required?: boolean; enum?: string[]; format?: "email" | "uri" | "date" | "date-time" | "time"; min?: number; max?: number; multiline?: boolean }
export interface AppFormSpec { name: string; fields: AppFormField[]; skipped: string[]; endpoint?: string; successText: string; multiStep?: boolean }
const lines = (v: unknown) => String(v ?? "").split("\n").map((x) => x.trim()).filter(Boolean);
const FORMAT: Record<string, AppFormField["format"]> = { email: "email", url: "uri", date: "date", "datetime-local": "date-time", time: "time" };
/** A form as a tool: its fields (in order), what it sends to. */
export function appFormSpec(form: Node): AppFormSpec {
  const fields: AppFormField[] = [], skipped: string[] = [];
  const walk = (x: Node) => {
    if (isFieldType(x.type)) {
      const pr = x.props, key = String(pr.name ?? "");
      if (key && !fields.some((f) => f.key === key) && !skipped.includes(key)) {
        const label = String(pr.label ?? key) || key, required = pr.required === true;
        const base = { key, label, ...(required ? { required } : {}) };
        switch (x.type) {
          case "element.fileUpload": case "element.signature": skipped.push(key); break;
          case "element.select": case "element.radioGroup": fields.push({ ...base, type: "string", enum: lines(pr.options) }); break;
          case "element.checkbox": case "element.toggle": fields.push({ ...base, type: "boolean" }); break;
          case "element.slider": fields.push({ ...base, type: "number", ...(typeof pr.min === "number" ? { min: pr.min } : { min: 0 }), ...(typeof pr.max === "number" ? { max: pr.max } : { max: 100 }) }); break;
          case "element.ratingInput": fields.push({ ...base, type: "integer", min: 1, max: typeof pr.max === "number" ? pr.max : 5 }); break;
          case "element.textarea": fields.push({ ...base, type: "string", multiline: true }); break;
          default: {
            const t = String(pr.inputType ?? "text");
            if (t === "number") fields.push({ ...base, type: "number" });
            else fields.push({ ...base, type: "string", ...(FORMAT[t] ? { format: FORMAT[t] } : {}) });
          }
        }
      }
    }
    if (x === form || x.type !== "layout.form") x.children?.forEach(walk);
  };
  walk(form);
  const endpoint = String(form.props.endpoint ?? "").trim();
  return { name: String(form.props.name ?? "Form") || "Form", fields, skipped, ...(endpoint ? { endpoint } : {}), successText: String(form.props.successText ?? "") || "Thanks! We got your message.", ...(form.props.multiStep === true ? { multiStep: true } : {}) };
}
/** Every form by name (first one wins when two share a name, same as form emails). */
export function appForms(p: Project): AppFormSpec[] {
  const out: AppFormSpec[] = [];
  for (const n of formNodes(p)) { const s = appFormSpec(n); if (!out.some((x) => x.name === s.name)) out.push(s); }
  return out;
}

export function appMcpToolNames(p: Project): { name: string; kind: "list" | "get" | "call" | "pages" | "form"; ref: string; label: string }[] {
  const a = appMcpOf(p);
  if (!a.enabled) return [];
  const out: { name: string; kind: "list" | "get" | "call" | "pages" | "form"; ref: string; label: string }[] = [];
  const taken = new Set<string>();
  const add = (base: string, kind: (typeof out)[number]["kind"], ref: string, label: string) => { let n = base, i = 2; while (taken.has(n)) n = `${base}_${i++}`; taken.add(n); out.push({ name: n, kind, ref, label }); };
  if (a.pages) add("list_pages", "pages", "", "Pages of the app");
  for (const id of a.collections) {
    const c = p.data.collections.find((x) => x.id === id);
    if (!c) continue;
    add(`list_${slugTool(c.name)}`, "list", c.id, `List ${c.name}`);
    add(`get_${slugTool(c.name)}`, "get", c.id, `One item of ${c.name}`);
  }
  for (const ref of a.endpoints) {
    const [cid, eid] = ref.split(":");
    const c = connectionById(p, cid);
    const ep = c?.api?.endpoints.find((e) => e.id === eid);
    if (!c || !ep) continue;
    add(slugTool(`${connectionName(c)} ${ep.name}`), "call", ref, `${connectionName(c)} › ${ep.name}`);
  }
  const forms = appForms(p);
  for (const name of a.forms ?? []) if (forms.some((f) => f.name === name)) add(`submit_${slugTool(name)}`, "form", name, `Send the ${name} form`);
  return out;
}
