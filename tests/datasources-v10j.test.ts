import { test } from "node:test";
import assert from "node:assert/strict";
import { addConnection, addDataSource, createProject, inferFields, updateConnection, validateProject, type Project } from "../packages/core/src/index.ts";
import { fieldKey, shapeReply } from "../packages/compiler-react/runtime/connect.ts";
import { compileReact } from "../packages/compiler-react/src/index.ts";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createRequire } from "node:module";

/* v1.0j one-click data sources: Sheets / Airtable / Notion / Supabase / Firestore records become plain records in
   a list that loads when its page opens; in the studio, in exported apps' browser code and in their server function. */

test("field keys match the builder's rule", () => {
  assert.equal(fieldKey("Full name"), "fullName");
  assert.equal(fieldKey("Price (₹)"), "price");
  assert.equal(fieldKey("2024 sales"), "field2024Sales");
  assert.equal(fieldKey(""), "field");
});

test("sheet rows: first row names the columns, numbers become numbers, blank rows go", () => {
  const out = shapeReply("rows", { range: "A1:C4", values: [["Name", "Price", "In stock"], ["Latte", "180", "yes"], [], ["Mocha", "220.5"]] }) as { values: Record<string, unknown>[] };
  assert.deepEqual(out.values, [{ name: "Latte", price: 180, inStock: "yes" }, { name: "Mocha", price: 220.5, inStock: "" }]);
  const dup = shapeReply("rows", { values: [["Name", "name", ""], ["a", "b", "c"]] }) as { values: Record<string, unknown>[] };
  assert.deepEqual(Object.keys(dup.values[0]!), ["name", "name2", "column3"], "duplicate + empty headers still get keys");
});

test("Airtable, Notion + Firestore records flatten to plain fields", () => {
  const at = shapeReply("airtable", { records: [{ id: "rec1", fields: { "Full Name": "Ada", Tags: ["a", "b"], Photo: [{ url: "https://x/p.jpg" }], Age: 36 } }] }) as { records: unknown[] };
  assert.deepEqual(at.records, [{ id: "rec1", fullName: "Ada", tags: "a, b", photo: "https://x/p.jpg", age: 36 }]);
  const no = shapeReply("notion", { results: [{ id: "pg1", properties: {
    Name: { type: "title", title: [{ plain_text: "Launch" }] }, Status: { type: "status", status: { name: "Done" } }, Due: { type: "date", date: { start: "2026-11-10" } },
    Tags: { type: "multi_select", multi_select: [{ name: "web" }, { name: "app" }] }, Points: { type: "number", number: 5 }, Ok: { type: "checkbox", checkbox: true },
  } }] }) as { results: unknown[] };
  assert.deepEqual(no.results, [{ id: "pg1", name: "Launch", status: "Done", due: "2026-11-10", tags: "web, app", points: 5, ok: true }]);
  const fs = shapeReply("firestore", { documents: [{ name: "projects/p/databases/(default)/documents/posts/abc", fields: {
    title: { stringValue: "Hi" }, likes: { integerValue: "12" }, live: { booleanValue: true }, tags: { arrayValue: { values: [{ stringValue: "x" }] } }, author: { mapValue: { fields: { name: { stringValue: "Bo" } } } },
  } }] }) as { documents: unknown[] };
  assert.deepEqual(fs.documents, [{ id: "abc", title: "Hi", likes: 12, live: true, tags: ["x"], author: { name: "Bo" } }]);
  assert.deepEqual(shapeReply(undefined, { a: 1 }), { a: 1 }, "no shape: untouched");
});

test("inferred field types", () => {
  assert.deepEqual(inferFields([{ name: "a", price: 1, ok: true, mixed: 1 }, { name: "b", price: 2, ok: false, mixed: "x" }]), [
    { key: "name", type: "string" }, { key: "price", type: "number" }, { key: "ok", type: "boolean" }, { key: "mixed", type: "string" },
  ]);
});

function withSheets(): { p: Project; conn: string } {
  const r = addConnection(createProject("Kiln Cafe"), "google-sheets");
  return { p: updateConnection(r.project, r.id, { config: { connectUrl: "https://wren.osian.tech" } }), conn: r.id };
}

test("adding a sheet: saved request, list shaped like the records, loads on the page", () => {
  const { p, conn } = withSheets();
  const page = p.pages[0]!.id;
  const r = addDataSource(p, { service: "google-sheets", name: "Menu", from: "Kiln sheet", connection: conn, request: { method: "GET", path: "/spreadsheets/abc123abc123abc123abc1/values/'Menu'!A1:Z1000", itemsPath: "values", shape: "rows" }, fields: [{ key: "name", type: "string" }, { key: "price", type: "number" }], pageId: page })!;
  assert.ok(r);
  const v = r.project.logic.state.find((s) => s.key === r.key)!;
  assert.equal(v.type, "list");
  assert.deepEqual(v.fields, [{ key: "name", type: "string" }, { key: "price", type: "number" }]);
  assert.deepEqual(v.source, { service: "google-sheets", label: "Kiln sheet", connection: conn, endpoint: r.endpoint });
  const ep = r.project.integrations.find((c) => c.id === conn)!.api!.endpoints.find((e) => e.id === r.endpoint)!;
  assert.equal(ep.shape, "rows");
  const pg = r.project.pages.find((x) => x.id === page)!;
  assert.ok(JSON.stringify(pg).includes('"kind":"load"') || JSON.stringify(r.project.logic).includes('"kind":"load"'), "loads when the page opens");
  assert.ok(!validateProject(r.project).some((i) => i.level === "error"), JSON.stringify(validateProject(r.project).filter((i) => i.level === "error")));
  // Exported: the server function knows to shape this request's reply.
  const f = compileReact(r.project, undefined, { today: "2026-11-09" }).files;
  assert.match(f["api/_connections.ts"]!, /"shape": "rows"/);
});

test("Supabase / Firestore: one public connection per project, reused", () => {
  const p = createProject("Kiln Cafe");
  const open = { name: "Kiln data", baseUrl: "https://kilnabcdefghijkl.supabase.co/rest/v1", headers: [{ key: "apikey", value: "eyJ.anon" }, { key: "Authorization", value: "Bearer eyJ.anon" }] };
  const req = (t: string) => ({ method: "GET" as const, path: `/${t}`, query: [{ key: "select", value: "*" }], itemsPath: "" });
  const a = addDataSource(p, { service: "supabase", name: "menu", from: "Kiln", open, request: req("menu"), fields: [{ key: "name", type: "string" }], pageId: p.pages[0]!.id })!;
  const b = addDataSource(a.project, { service: "supabase", name: "staff", from: "Kiln", open, request: req("staff"), fields: [{ key: "name", type: "string" }], pageId: p.pages[0]!.id })!;
  assert.equal(a.connection, b.connection, "same project → same connection");
  assert.equal(b.project.integrations.filter((c) => c.api?.baseUrl.includes("supabase.co")).length, 1);
  const f = compileReact(b.project, undefined, { today: "2026-11-09" }).files;
  const conns = Object.entries(f).find(([k]) => k === "src/connections.ts")?.[1] ?? "";
  assert.match(conns, /supabase\.co\/rest\/v1/, "public key reads run straight from the browser");
});

test("exported server function returns shaped records", async () => {
  const { p, conn } = withSheets();
  const r = addDataSource(p, { service: "google-sheets", name: "Menu", from: "Kiln sheet", connection: conn, request: { method: "GET", path: "/spreadsheets/x/values/A1:Z9", itemsPath: "values", shape: "rows" }, fields: [], pageId: p.pages[0]!.id })!;
  const { files } = compileReact(r.project, undefined, { today: "2026-11-09" });
  const dir = `/tmp/wren-v10j-${process.pid}`;
  rmSync(dir, { recursive: true, force: true });
  for (const [f, src] of Object.entries(files)) { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), src); }
  const esbuild = createRequire("/opt/sd-artifact/node_modules/")("esbuild");
  await esbuild.build({ entryPoints: [join(dir, "api/_connect.ts")], bundle: true, platform: "node", format: "esm", outfile: join(dir, "connect.mjs"), logLevel: "error" });
  const { handleConnect } = await import(join(dir, "connect.mjs"));
  const { CONNECTIONS } = await (async () => { await esbuild.build({ entryPoints: [join(dir, "api/_connections.ts")], bundle: true, platform: "node", format: "esm", outfile: join(dir, "conns.mjs"), logLevel: "error" }); return import(join(dir, "conns.mjs")); })();
  const spec = CONNECTIONS[conn];
  const f = async (url: string) => {
    if (url.endsWith("/vault/token")) return new Response(JSON.stringify({ access_token: "ya29.x", expires_in: 3600 }), { status: 200 });
    return new Response(JSON.stringify({ values: [["Name", "Price"], ["Latte", "180"]] }), { status: 200, headers: { "content-type": "application/json" } });
  };
  const res = await handleConnect(new Request("https://kiln.cafe/api/connect", { method: "POST", body: JSON.stringify({ connection: conn, endpoint: r.endpoint, inputs: {} }) }), CONNECTIONS, { [`${spec.env}_WREN_KEY`]: "wk_1" }, f);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { values: [{ name: "Latte", price: 180 }] });
});
