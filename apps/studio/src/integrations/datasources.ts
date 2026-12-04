import { inferFields, oneClickConn, type DataSourcePick, type IntegrationRef, type Project, type VarField } from "../../../../packages/core/src/index.ts";
import { fieldKey, shapeReply } from "../../../../packages/compiler-react/runtime/connect.ts";
import { connectBase, vaultCall } from "./oneclick.ts";
import { vaultGet } from "./vault.ts";

/**
 * v1.0j pickers for one-click data sources. Each lists what's there (bases, databases, tables, tabs, collections)
 * through the service's one-click connection, reads a few records to learn the fields, and returns a pick that
 * core's addDataSource turns into a list + load-on-open action. Nothing to copy from a dashboard.
 */

export interface Choice { id: string; name: string; hint?: string }
export interface Preview { pick: Omit<DataSourcePick, "pageId">; rows: Record<string, unknown>[]; warning?: string; fix?: { label: string; run: () => Promise<void> } }

async function call(project: Project, c: IntegrationRef, url: string, method = "GET", body?: unknown, headers: Record<string, string> = {}): Promise<any> {
  const key = (await vaultGet(project.id, c.id)).WREN_KEY;
  if (!key) throw new Error(`Connect ${c.name ?? "it"} first`);
  const extra = Object.fromEntries((c.api?.headers ?? []).map((h) => [h.key, h.value]));
  const r = await vaultCall(c.config.connectUrl || connectBase(), key, { url, method, headers: { Accept: "application/json", ...extra, ...(body !== undefined ? { "Content-Type": "application/json" } : {}), ...headers }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
  if (r.vaultError) throw new Error(r.vaultError);
  const t = await r.text();
  let j: any = {};
  try { j = t ? JSON.parse(t) : {}; } catch { j = { message: t }; }
  if (!r.ok) throw Object.assign(new Error(j.error?.message || (typeof j.error === "string" ? j.error : "") || j.message || `${new URL(url).host} answered ${r.status}`), { status: r.status });
  return j;
}
const conn = (project: Project, id: string) => { const c = oneClickConn(project, id); if (!c) throw new Error("Connect it first"); return c; };
const rowsAt = (v: unknown, path: string): Record<string, unknown>[] => { const x = path ? (v as Record<string, unknown>)?.[path] : v; return Array.isArray(x) ? (x as Record<string, unknown>[]) : []; };

// ---------------------------------------------------------------- Google Sheets

/** The id from a sheet's link (or the id itself). */
export const sheetIdOf = (link: string) => /\/spreadsheets\/d\/([A-Za-z0-9_-]{20,})/.exec(link)?.[1] ?? (/^[A-Za-z0-9_-]{20,}$/.test(link.trim()) ? link.trim() : "");

/** Google only lets apps list your sheets with a much wider Drive permission, so you paste the link once. */
export async function sheetTabs(project: Project, link: string): Promise<{ id: string; title: string; tabs: Choice[] }> {
  const id = sheetIdOf(link);
  if (!id) throw new Error("Paste the sheet's link (it has /spreadsheets/d/ in it)");
  const m = await call(project, conn(project, "google-sheets"), `https://sheets.googleapis.com/v4/spreadsheets/${id}?fields=properties.title,sheets.properties(title,gridProperties.rowCount)`);
  return { id, title: m.properties?.title ?? "Sheet", tabs: (m.sheets ?? []).map((s: any) => ({ id: s.properties.title, name: s.properties.title, hint: `${Math.max(0, (s.properties.gridProperties?.rowCount ?? 1) - 1)} rows` })) };
}
export async function sheetPreview(project: Project, sheet: { id: string; title: string }, tab: string): Promise<Preview> {
  const c = conn(project, "google-sheets");
  const range = `'${tab.replace(/'/g, "''")}'!A1:Z1000`;
  const path = `/spreadsheets/${sheet.id}/values/${encodeURIComponent(range)}`;
  const raw = await call(project, c, `https://sheets.googleapis.com/v4${path}`);
  const rows = rowsAt(shapeReply("rows", raw), "values");
  if (!rows.length) throw new Error(`“${tab}” is empty: put column names in row 1, then your rows under them`);
  return { rows, pick: { service: "google-sheets", name: tab, from: sheet.title, connection: c.id, request: { method: "GET", path, itemsPath: "values", shape: "rows" }, fields: inferFields(rows) } };
}

// ---------------------------------------------------------------- Airtable

export async function airtableBases(project: Project): Promise<Choice[]> {
  const r = await call(project, conn(project, "airtable"), "https://api.airtable.com/v0/meta/bases");
  return (r.bases ?? []).map((b: any) => ({ id: b.id, name: b.name }));
}
export async function airtableTables(project: Project, base: string): Promise<(Choice & { fields: { name: string; type: string }[] })[]> {
  const r = await call(project, conn(project, "airtable"), `https://api.airtable.com/v0/meta/bases/${base}/tables`);
  return (r.tables ?? []).map((t: any) => ({ id: t.id, name: t.name, hint: `${(t.fields ?? []).length} fields`, fields: (t.fields ?? []).map((f: any) => ({ name: f.name, type: f.type })) }));
}
const AT_NUMBER = new Set(["number", "currency", "percent", "rating", "count", "autoNumber", "duration"]);
export async function airtablePreview(project: Project, base: { id: string; name: string }, table: { id: string; name: string; fields: { name: string; type: string }[] }): Promise<Preview> {
  const c = conn(project, "airtable");
  const path = `/${base.id}/${table.id}`;
  const raw = await call(project, c, `https://api.airtable.com/v0${path}?pageSize=5`);
  const rows = rowsAt(shapeReply("airtable", raw), "records");
  const fields: VarField[] = [{ key: "id", type: "string" }, ...table.fields.map((f) => ({ key: fieldKey(f.name), type: (AT_NUMBER.has(f.type) ? "number" : f.type === "checkbox" ? "boolean" : "string") as VarField["type"] }))];
  return { rows, pick: { service: "airtable", name: table.name, from: base.name, connection: c.id, request: { method: "GET", path, query: [{ key: "pageSize", value: "100" }], itemsPath: "records", shape: "airtable" }, fields } };
}

// ---------------------------------------------------------------- Notion

const plain = (a: unknown) => (Array.isArray(a) ? a.map((x) => x?.plain_text ?? "").join("") : "");
export async function notionDatabases(project: Project): Promise<Choice[]> {
  const r = await call(project, conn(project, "notion"), "https://api.notion.com/v1/search", "POST", { filter: { property: "object", value: "database" }, page_size: 50 });
  return (r.results ?? []).map((d: any) => ({ id: d.id, name: plain(d.title) || "Untitled database" }));
}
const NO_NUMBER = new Set(["number", "relation"]);
export async function notionPreview(project: Project, db: Choice): Promise<Preview> {
  const c = conn(project, "notion");
  const meta = await call(project, c, `https://api.notion.com/v1/databases/${db.id}`);
  const path = `/databases/${db.id}/query`;
  const raw = await call(project, c, `https://api.notion.com/v1${path}`, "POST", { page_size: 5 });
  const rows = rowsAt(shapeReply("notion", raw), "results");
  const fields: VarField[] = [{ key: "id", type: "string" }, ...Object.entries(meta.properties ?? {}).map(([name, p]: [string, any]) => ({ key: fieldKey(name), type: (NO_NUMBER.has(p.type) ? "number" : p.type === "checkbox" ? "boolean" : "string") as VarField["type"] }))];
  return { rows, pick: { service: "notion", name: db.name, from: "Notion", connection: c.id, request: { method: "POST", path, body: '{"page_size": 100}', itemsPath: "results", shape: "notion" }, fields } };
}

// ---------------------------------------------------------------- Supabase

const SB = "https://api.supabase.com/v1";
const sbConn = (project: Project) => { const c = oneClickConn(project, "supabase"); if (!c?.config.projectRef) throw new Error("Connect Supabase and pick a project first (Users or Store)"); return c; };
const sql = (project: Project, c: IntegrationRef, query: string) => call(project, c, `${SB}/projects/${c.config.projectRef}/database/query`, "POST", { query });
const SB_NUMBER = /^(smallint|integer|bigint|numeric|real|double precision|decimal)$/;

export async function supabaseTables(project: Project): Promise<(Choice & { columns: { name: string; type: string }[]; open: boolean })[]> {
  const c = sbConn(project);
  const rows = (await sql(project, c, `select c.table_name as t, c.column_name as col, c.data_type as type,
    (select relrowsecurity from pg_class k join pg_namespace n on n.oid = k.relnamespace where n.nspname = 'public' and k.relname = c.table_name) as rls,
    exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = c.table_name and p.cmd in ('SELECT', 'ALL') and p.roles && array['anon', 'public']::name[]) as readable
    from information_schema.columns c where c.table_schema = 'public' and c.table_name not like 'wren\\_%' order by c.table_name, c.ordinal_position`)) as { t: string; col: string; type: string; rls: boolean; readable: boolean }[];
  const by = new Map<string, { columns: { name: string; type: string }[]; open: boolean }>();
  for (const r of Array.isArray(rows) ? rows : []) {
    const x = by.get(r.t) ?? { columns: [], open: !r.rls || !!r.readable };
    x.columns.push({ name: r.col, type: r.type });
    by.set(r.t, x);
  }
  return [...by.entries()].map(([t, x]) => ({ id: t, name: t, hint: `${x.columns.length} columns${x.open ? "" : " · private"}`, ...x }));
}
async function anonKey(project: Project, c: IntegrationRef): Promise<string> {
  if (project.auth?.backend === "supabase" && project.auth.config.anonKey) return project.auth.config.anonKey;
  const keys = (await call(project, c, `${SB}/projects/${c.config.projectRef}/api-keys`)) as { name?: string; type?: string; api_key?: string }[];
  const k = keys.find((x) => x.name === "anon" || x.type === "publishable")?.api_key;
  if (!k) throw new Error("That project has no public (anon) key yet");
  return k;
}
export async function supabasePreview(project: Project, table: { id: string; columns: { name: string; type: string }[]; open: boolean }): Promise<Preview> {
  const c = sbConn(project);
  const ref = c.config.projectRef!;
  const anon = await anonKey(project, c);
  const safe = table.id.replace(/"/g, '""');
  const rows = (await sql(project, c, `select * from public."${safe}" limit 5`)) as Record<string, unknown>[];
  const fields: VarField[] = table.columns.map((x) => ({ key: x.name, type: (SB_NUMBER.test(x.type) ? "number" : x.type === "boolean" ? "boolean" : "string") as VarField["type"] }));
  const pv: Preview = {
    rows: Array.isArray(rows) ? rows : [],
    pick: { service: "supabase", name: table.id, from: c.config.projectName ?? "Supabase", open: { name: `${c.config.projectName ?? "Supabase"} data`, baseUrl: `https://${ref}.supabase.co/rest/v1`, headers: [{ key: "apikey", value: anon }, { key: "Authorization", value: `Bearer ${anon}` }] }, request: { method: "GET", path: `/${encodeURIComponent(table.id)}`, query: [{ key: "select", value: "*" }, { key: "limit", value: "100" }], itemsPath: "" }, fields },
  };
  if (!table.open) {
    pv.warning = `“${table.id}” is private (row level security, no read rule), so visitors would see an empty list.`;
    pv.fix = { label: "Let everyone read it", run: async () => { await sql(project, c, `create policy "Wren: anyone can read" on public."${safe}" for select to anon, authenticated using (true);`); } };
  }
  return pv;
}

// ---------------------------------------------------------------- Firestore

const fbConn = (project: Project) => { const c = oneClickConn(project, "firebase"); if (!c?.config.projectRef) throw new Error("Connect Firebase and pick a project first (Users)"); return c; };
const FS = (pid: string) => `https://firestore.googleapis.com/v1/projects/${pid}/databases/(default)/documents`;
export async function firestoreCollections(project: Project): Promise<Choice[]> {
  const c = fbConn(project);
  try {
    const r = await call(project, c, `${FS(c.config.projectRef!)}:listCollectionIds`, "POST", { pageSize: 100 });
    return (r.collectionIds ?? []).map((id: string) => ({ id, name: id }));
  } catch { return []; }
}
async function webKey(project: Project, c: IntegrationRef): Promise<string> {
  if (project.auth?.backend === "firebase" && project.auth.config.apiKey) return project.auth.config.apiKey;
  const pid = c.config.projectRef!;
  const apps = ((await call(project, c, `https://firebase.googleapis.com/v1beta1/projects/${pid}/webApps`)).apps ?? []) as { appId: string }[];
  if (!apps.length) throw new Error("This Firebase project has no web app yet: pick it once under Users → Firebase");
  const cfg = await call(project, c, `https://firebase.googleapis.com/v1beta1/projects/${pid}/webApps/${apps[0]!.appId}/config`);
  return String(cfg.apiKey ?? "");
}
export async function firestorePreview(project: Project, collection: string): Promise<Preview> {
  const c = fbConn(project);
  const pid = c.config.projectRef!;
  const id = collection.trim().replace(/^\/+|\/+$/g, "");
  if (!/^[^/\s]+$/.test(id)) throw new Error("Type a top-level collection name, like posts");
  const key = await webKey(project, c);
  // What visitors will get: the public key, so the project's Firestore rules decide.
  const res = await fetch(`${FS(pid)}/${encodeURIComponent(id)}?pageSize=5&key=${encodeURIComponent(key)}`);
  let warning: string | undefined;
  let raw: unknown = {};
  if (res.ok) raw = await res.json();
  else {
    warning = res.status === 403 ? `Your Firestore rules don't let visitors read “${id}” yet, so the list will be empty until you allow reads (Firebase → Firestore → Rules).` : `Firestore answered ${res.status}.`;
    try { raw = await call(project, c, `${FS(pid)}/${encodeURIComponent(id)}?pageSize=5`); } catch { /* preview from the rules-checked read only */ }
  }
  const rows = rowsAt(shapeReply("firestore", raw), "documents");
  return { rows, ...(warning ? { warning } : {}), pick: { service: "firebase", name: id, from: pid, open: { name: `${pid} Firestore`, baseUrl: FS(pid) }, request: { method: "GET", path: `/${encodeURIComponent(id)}`, query: [{ key: "pageSize", value: "100" }, { key: "key", value: key }], itemsPath: "documents", shape: "firestore" }, fields: rows.length ? inferFields(rows) : [{ key: "id", type: "string" }] } };
}
