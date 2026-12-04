import { addConnection, addEndpoint, connectionById, updateApi, updateEndpoint, useAsDataSource } from "./integrations.ts";
import { updateStateVar } from "./model.ts";
import type { HttpMethod, Project, ReplyShape, VarField } from "./types.ts";

/**
 * v1.0j One-click data sources. Pick a Google Sheet tab, an Airtable table, a Notion database, a Supabase table or a
 * Firestore collection and its records fill a list in the app (bind it to any repeater), loaded when the page opens.
 * Sheets / Airtable / Notion read through their one-click connection (signed by Wren Connect, no keys). Supabase and
 * Firestore read with the project's public key, so their own access rules decide what visitors see.
 */

export type DataService = "google-sheets" | "airtable" | "notion" | "supabase" | "firebase";
export interface DataServiceInfo { id: DataService; name: string; what: string; color: string; glyph: string; needs: "oneclick" | "backend" }
export const DATA_SERVICES: DataServiceInfo[] = [
  { id: "google-sheets", name: "Google Sheets", what: "A tab of a spreadsheet: the first row names the columns.", color: "#1E8E3E", glyph: "▦", needs: "oneclick" },
  { id: "airtable", name: "Airtable", what: "A table from one of your bases.", color: "#2D7FF9", glyph: "A", needs: "oneclick" },
  { id: "notion", name: "Notion", what: "A database from your workspace.", color: "#2F3437", glyph: "N", needs: "oneclick" },
  { id: "supabase", name: "Supabase", what: "A table from your Supabase project.", color: "#3ECF8E", glyph: "⚡", needs: "backend" },
  { id: "firebase", name: "Firestore", what: "A collection from your Firebase project.", color: "#FFA000", glyph: "🔥", needs: "backend" },
];

export interface DataSourcePick {
  service: DataService;
  /** "Orders" (the list's name) + where it's from ("Kiln sheet"). */
  name: string;
  from: string;
  /** One-click connection that signs the reads (Sheets, Airtable, Notion). */
  connection?: string;
  /** Or a public connection (Supabase anon key / Firebase web key). */
  open?: { name: string; baseUrl: string; headers?: { key: string; value: string }[] };
  request: { method: HttpMethod; path: string; query?: { key: string; value: string }[]; headers?: { key: string; value: string }[]; body?: string; itemsPath: string; shape?: ReplyShape };
  fields: VarField[];
  /** Loaded when this page opens. */
  pageId: string;
}

/** Make it real: the saved request, a list shaped like the records, and a load-on-open action. */
export function addDataSource(p: Project, d: DataSourcePick): { project: Project; key: string; connection: string; endpoint: string } | null {
  let q = p;
  let conn = d.connection ?? "";
  if (!conn && d.open) {
    const base = d.open.baseUrl.replace(/\/+$/, "");
    const have = q.integrations.find((c) => c.api && c.api.auth === "none" && c.api.baseUrl.replace(/\/+$/, "") === base);
    if (have) conn = have.id;
    else {
      const r = addConnection(q, "rest", d.open.name);
      conn = r.id;
      q = updateApi(r.project, conn, { baseUrl: base, auth: "none", ...(d.open.headers?.length ? { headers: d.open.headers } : {}) });
    }
  }
  if (!conn || !connectionById(q, conn)) return null;
  const e = addEndpoint(q, conn, d.name);
  q = updateEndpoint(e.project, conn, e.id, {
    method: d.request.method, path: d.request.path, params: [], itemsPath: d.request.itemsPath, fields: d.fields,
    ...(d.request.query?.length ? { query: d.request.query } : {}), ...(d.request.headers?.length ? { headers: d.request.headers } : {}),
    ...(d.request.body ? { body: d.request.body } : {}), ...(d.request.shape ? { shape: d.request.shape } : {}),
  });
  const r = useAsDataSource(q, conn, e.id, d.pageId);
  if (!r) return null;
  q = updateStateVar(r.project, r.key, { source: { service: d.service, label: d.from, connection: conn, endpoint: e.id } });
  return { project: q, key: r.key, connection: conn, endpoint: e.id };
}

/** Field types from sample records ("12" stays text: only real numbers / yes-no count). */
export function inferFields(rows: Record<string, unknown>[]): VarField[] {
  const order: string[] = [];
  const types = new Map<string, Set<string>>();
  for (const r of rows.slice(0, 50)) for (const [k, v] of Object.entries(r)) {
    if (!types.has(k)) { types.set(k, new Set()); order.push(k); }
    if (v !== null && v !== undefined && v !== "") types.get(k)!.add(typeof v === "number" ? "number" : typeof v === "boolean" ? "boolean" : "string");
  }
  return order.map((key) => { const t = types.get(key)!; return { key, type: t.size === 1 && (t.has("number") || t.has("boolean")) ? ([...t][0] as VarField["type"]) : "string" }; });
}
