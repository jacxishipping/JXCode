import { test } from "node:test";
import assert from "node:assert/strict";
import * as core from "../packages/core/src/index.ts";
import { createProject, type Project } from "../packages/core/src/index.ts";
import { McpSession } from "../packages/mcp/src/protocol.ts";
import { wrenServer, type ProjectHost } from "../packages/mcp/src/wren.ts";
import { CORE_OPS, CORE_VALUES } from "../packages/mcp/src/core-ops.ts";
import { opKind, parsePath, splitParams, writePath } from "../packages/mcp/src/power.ts";

function setup(ui?: ProjectHost["ui"]) {
  let project: Project = createProject("Shop");
  const labels: string[] = [];
  const host: ProjectHost = { project: () => project, edit: (l, fn) => { project = fn(project); labels.push(l); return project; }, allowed: () => true, ...(ui ? { ui } : {}) };
  const def = wrenServer(host);
  const session = new McpSession(def, () => {});
  const tools = def.tools(session);
  const ctx = { session, progress() {}, log() {}, canElicit: false, canSample: false } as never;
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const t = tools.find((x) => x.name === name)!; assert.ok(t, `tool ${name}`);
    const r = await t.run(args, ctx);
    return { ...r, data: r.structuredContent as Record<string, any>, text: r.content.map((c: any) => c.text ?? "").join("\n") };
  };
  return { call, labels, tools, get project() { return project; } };
}

test("manifest: every listed operation and catalog really exists in core", () => {
  const lib = core as Record<string, unknown>;
  const missing = CORE_OPS.filter((o) => typeof lib[o.name] !== "function").map((o) => o.name);
  assert.deepEqual(missing, [], `listed but not exported: ${missing.join(", ")}`);
  const missingV = CORE_VALUES.filter((v) => !(v.name in lib)).map((v) => v.name);
  assert.deepEqual(missingV, []);
  assert.ok(CORE_OPS.length > 500, String(CORE_OPS.length));
  for (const n of ["addFlow", "enableStore", "addProduct", "addCollection", "addLocale", "setSeo"].filter((n) => CORE_OPS.some((o) => o.name === n))) assert.equal(opKind(CORE_OPS.find((o) => o.name === n)!), "edit", n);
  assert.deepEqual(splitParams('p: Project, name = "New product", price = 99900').map((x) => x.name), ["p", "name", "price"]);
  assert.deepEqual(splitParams("p: Project, o: { a: 1, b: 2 }, ...rest: string[]").map((x) => x.name), ["p", "o", "rest"]);
  assert.deepEqual(parsePath('pages[/pricing].root.children[0]'), ["pages", "/pricing", "root", "children", 0]);
  assert.deepEqual(parsePath("/theme/colors"), ["theme", "colors"]);
});

test("run_operation: workflows, store and products through Wren's own operations", async () => {
  const t = setup();
  const names = t.tools.map((x) => x.name);
  for (const n of ["list_operations", "run_operation", "get_json", "set_json", "get_schema"]) assert.ok(names.includes(n), n);
  assert.ok(!names.includes("studio_view"), "no studio_view without a ui host");
  const found = await t.call("list_operations", { search: "flow" });
  assert.ok(found.data.operations.some((o: any) => o.name === "addFlow" && o.kind === "edit"), found.text);
  const flow = await t.call("run_operation", { name: "addFlow", args: { kind: "webhook", name: "Order paid" } });
  assert.ok(!flow.isError, flow.text);
  assert.ok(flow.data.id);
  assert.equal(t.project.backend?.flows?.[0]?.name, "Order paid");
  const store = await t.call("run_operation", { name: "enableStore" });
  assert.ok(!store.isError, store.text);
  const prod = await t.call("run_operation", { name: "addProduct", args: ["Mug", 45000] });
  assert.ok(!prod.isError, prod.text);
  assert.equal(t.labels.length, 3);
  // Reads don't make undo steps, catalogs are readable, bad names / params explain themselves.
  const read = await t.call("run_operation", { name: "flowsOf" });
  assert.equal(read.data.result[0].name, "Order paid");
  assert.equal(t.labels.length, 3);
  const cat = await t.call("run_operation", { name: "FLOW_EVERY" });
  assert.ok(Array.isArray(cat.data.value));
  const bad = await t.call("run_operation", { name: "addFlo" });
  assert.ok(bad.isError && /addFlow/.test(bad.text), bad.text);
  const badArg = await t.call("run_operation", { name: "addFlow", args: { nope: 1 } });
  assert.ok(badArg.isError && /kind/.test(badArg.text), badArg.text);
});

test("get_json / set_json / get_schema: any part of the project", async () => {
  const t = setup();
  const top = await t.call("get_json");
  assert.ok(top.data.keys.pages);
  const home = t.project.pages[0]!;
  const viaRoute = await t.call("get_json", { path: `pages[${home.route}].name` });
  assert.equal(viaRoute.data.value, home.name);
  const found = await t.call("get_json", { find: home.root.id });
  assert.match(found.data.path, /pages\[0\]\.root/);
  const s = await t.call("set_json", { path: "theme.colors.primary", op: "set", value: "#E4714A", label: "Brand color" });
  assert.ok(!s.isError, s.text);
  assert.equal(t.project.theme.colors.primary, "#E4714A");
  assert.equal(t.labels.at(-1), "Brand color");
  await t.call("set_json", { path: "theme.colors", op: "merge", value: { primary: "#111111" } });
  assert.equal(t.project.theme.colors.primary, "#111111");
  const ins = await t.call("set_json", { path: "data.collections", op: "insert", value: { id: "c_x", name: "Notes", fields: [] } });
  assert.ok(!ins.isError, ins.text);
  assert.equal(t.project.data.collections.at(-1)!.name, "Notes");
  const rm = await t.call("set_json", { path: "data.collections[Notes]", op: "remove" });
  assert.ok(!rm.isError);
  assert.ok(!t.project.data.collections.some((c) => c.name === "Notes"));
  const guard = await t.call("set_json", { path: "pages", op: "set", value: [] });
  assert.ok(guard.isError, "can't wipe every page");
  assert.ok((await t.call("set_json", { path: "id", op: "set", value: "x" })).isError);
  const big = await t.call("get_json", { path: "pages" });
  assert.ok(big.data.value);
  const sch = await t.call("get_schema", { type: "BackendFlow" });
  assert.match(sch.data.definition, /BackendFlow/);
  const list = await t.call("get_schema");
  assert.ok(list.data.types.includes("Project"));
  // writePath is pure: the old project is untouched.
  const before = t.project; const after = writePath(before, ["name"], "set", "New");
  assert.equal(before.name, "Shop"); assert.equal(after.name, "New");
});

test("studio_view: drives the host's view when it has one", async () => {
  const seen: Record<string, unknown>[] = [];
  const t = setup({ state: () => ({ workspace: "design" }), set: (o) => { seen.push(o); return ["Opened logic"]; } });
  const r = await t.call("studio_view", { workspace: "logic" });
  assert.ok(!r.isError);
  assert.deepEqual(seen, [{ workspace: "logic" }]);
  const s = await t.call("studio_view");
  assert.equal(s.data.workspace, "design");
});
