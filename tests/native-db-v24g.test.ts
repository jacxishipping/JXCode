import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { WREN_LOGIC_JS } from "../packages/native-logic/src/bundle.ts";
import { createProject, setCollectionStorage, setDatabase, liveListsOf, dbTarget } from "../packages/core/src/index.ts";

test("v2.4g: the shipped iOS/Android/HTML engine bundle has the newest steps (rebuild with gen-native-logic)", () => {
  for (const s of ["dbLoad", "dbAdd", "liveLists"]) assert.ok(WREN_LOGIC_JS.includes(s), `bundle is stale: no ${s}`);
});

test("v2.4g: phones load live collection lists, keep each list's query, reload after a write", async () => {
  let p = createProject("Board", "swift");
  p = { ...p, data: { collections: [{ id: "posts", name: "Posts", fields: [{ key: "title", label: "Title", type: "text" }], seed: [{ id: "a", title: "Seed" }] } as never] } };
  p = setDatabase(setCollectionStorage(p, "posts", true), { id: "db1", base: "https://wren.example" });
  p.pages[0]!.root.children = [{ id: "cl1", type: "layout.collectionList", props: { collection: "posts", sortBy: "title", dir: "asc", limit: 2 }, children: [] } as never];
  const lists = liveListsOf(p)!;
  assert.deepEqual(Object.keys(lists), ["list_cl1"]);
  let rows = [{ id: "1", title: "Zed" }, { id: "2", title: "Alpha" }, { id: "3", title: "Mid" }];
  const calls: string[] = []; let changed = 0; const timers: (() => void)[] = [];
  const host = {
    go() {}, back() {}, toast() {}, openUrl() {}, copy() {}, save() {}, load: () => null, modal() {}, log() {}, sha256: () => "", checkout() {}, random: () => "00",
    changed() { changed++; }, timer(_ms: number, done: () => void) { timers.push(done); },
    fetch(method: string, url: string, _h: string, body: string | null, done: (s: number, t: string) => void) {
      calls.push(`${method} ${url}`);
      if (method === "GET") done(200, JSON.stringify({ items: rows, total: rows.length }));
      else { rows = [...rows, { id: "4", title: "Beta", ...(body ? {} : {}) }]; done(201, JSON.stringify({ id: "4", title: "Beta" })); }
    },
  };
  const b = { state: [], actions: [{ id: "add", name: "Add", steps: [{ kind: "dbAdd", collection: "posts", fields: [{ key: "title", value: "'Beta'" }] }] }], data: { list_cl1: [{ id: "a", title: "Seed" }] }, apiUrl: "", persistKey: "t", db: dbTarget(p)!, liveLists: lists };
  // The exact file the iOS + Android apps (and the HTML export) run.
  const g: Record<string, unknown> = { __host: host, setTimeout, clearTimeout, console, TextEncoder, TextDecoder, URL, encodeURIComponent, decodeURIComponent };
  vm.runInNewContext(WREN_LOGIC_JS, g);
  const e = (g.Wren as { start: (j: string) => { formula: (s: string) => string; run: (id: string) => void } }).start(JSON.stringify(b));
  timers.splice(0).forEach((f) => f()); await new Promise((r) => setTimeout(r, 20));
  assert.equal(calls[0], "GET https://wren.example/db/db1/posts?limit=500");
  assert.deepEqual(JSON.parse(e.formula("data.list_cl1")).map((r: { title: string }) => r.title), ["Alpha", "Mid"], "sorted by title, limit 2");
  assert.ok(changed >= 1);
  e.run("add"); await new Promise((r) => setTimeout(r, 30));
  assert.ok(calls.some((c) => c.startsWith("POST https://wren.example/db/db1/posts")), calls.join(" | "));
  assert.equal(calls.filter((c) => c.startsWith("GET")).length, 2, "reloaded after the write");
  assert.deepEqual(JSON.parse(e.formula("data.list_cl1")).map((r: { title: string }) => r.title), ["Alpha", "Beta"]);
});
