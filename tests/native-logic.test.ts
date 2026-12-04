import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { WREN_LOGIC_JS } from "../packages/native-logic/src/bundle.ts";

/* The native apps' logic engine runs in a bare JavaScript context (like JavaScriptCore / QuickJS: no DOM, no fetch,
   no timers); the host supplies everything through __host. */
function boot(bundle: object, net: (m: string, u: string, h: string, b: string | null) => [number, string] = () => [404, ""]) {
  const log: string[] = [], went: string[] = [], toasts: string[] = [], saved: Record<string, string> = {}, calls: unknown[] = [];
  let changes = 0;
  const host = {
    go: (r: string) => went.push(r), back: () => {}, toast: (m: string) => toasts.push(m), openUrl: (u: string) => went.push(`url:${u}`), copy: () => {},
    fetch: (m: string, u: string, h: string, b: string | null, done: (s: number, t: string) => void) => { calls.push({ m, u, h: JSON.parse(h), b }); const [s, t] = net(m, u, h, b); Promise.resolve().then(() => done(s, t)); },
    timer: (_ms: number, done: () => void) => Promise.resolve().then(done), save: (k: string, j: string) => { saved[k] = j; }, load: (k: string) => saved[k] ?? null,
    changed: () => { changes++; }, modal: () => {}, log: (m: string) => log.push(m),
  };
  const ctx = vm.createContext({ __host: host });
  vm.runInContext(WREN_LOGIC_JS, ctx);
  const engine = vm.runInContext(`Wren.start(${JSON.stringify(JSON.stringify(bundle))})`, ctx) as { stateJson(): string; run(id: string, e?: string, at?: string): Promise<void>; formula(s: string, at?: string): string; text(t: string, at?: string): string; rules(r: string, m: string, at?: string): boolean; input(k: string, v: string): void };
  return { engine, log, went, toasts, saved, calls, changes: () => changes };
}
const B = {
  state: [{ key: "count", type: "number", initial: 2, persist: "local" }, { key: "name", type: "string", initial: "Ada" }, { key: "temp", type: "number", initial: 0 }, { key: "todos", type: "list", initial: [], item: "object", fields: [{ key: "title", type: "string" }] }],
  actions: [
    { id: "a1", name: "Bump", steps: [{ kind: "increment", key: "count", by: 3 }, { kind: "if", rules: [{ source: "state.count", op: "gt", value: "4" }], then: [{ kind: "showToast", message: "Big: {count}" }], else: [] }, { kind: "navigate", to: "/done" }] },
    { id: "a2", name: "Weather", steps: [{ kind: "apiRequest", method: "GET", url: "", connection: "w", endpoint: "f", inputs: [{ key: "city", value: "'Pune'" }], map: [{ path: "temp", key: "temp" }] }] },
    { id: "a3", name: "Add", steps: [{ kind: "addItem", key: "todos", fields: [{ key: "title", value: "concat('Hi ', event.who)" }] }, { kind: "wait", ms: 10 }, { kind: "openUrl", url: "https://x.test/{name}" }] },
  ],
  data: { posts: [{ title: "One" }, { title: "Two" }] }, apiUrl: "https://site.test", open: {}, persistKey: "app:state",
};

test("state, formulas, rules, actions run with no browser at all", async () => {
  const w = boot(B, (_m, u) => (u === "https://site.test/api/connect" ? [200, '{"temp":31}'] : [404, ""]));
  assert.equal(JSON.parse(w.engine.formula("count * 10")), 20);
  assert.equal(w.engine.text("Hi {name}, {count} left"), "Hi Ada, 2 left");
  assert.equal(w.engine.rules(JSON.stringify([{ source: "item.title", op: "is", value: "Two" }]), "all", JSON.stringify({ item: { title: "Two" } })), true);
  await w.engine.run("a1");
  assert.equal(JSON.parse(w.engine.stateJson()).count, 5);
  assert.deepEqual(w.toasts, ["Big: 5"]);
  assert.deepEqual(w.went, ["/done"]);
  assert.equal(JSON.parse(w.saved["app:state"]!).count, 5, "remembered variables persist through the host");
  await w.engine.run("a2");
  assert.equal(JSON.parse(w.engine.stateJson()).temp, 31);
  assert.deepEqual((w.calls[0] as { b: string }).b && JSON.parse((w.calls[0] as { b: string }).b), { connection: "w", endpoint: "f", inputs: { city: "Pune" } }, "secret requests go through the website's api/connect");
  await w.engine.run("a3", JSON.stringify({ who: "Bo" }));
  assert.deepEqual(JSON.parse(w.engine.stateJson()).todos, [{ title: "Hi Bo" }]);
  assert.ok(w.went.includes("url:https://x.test/Ada"));
  w.engine.input("name", '"Cy"');
  assert.equal(w.engine.text("{name}"), "Cy");
  assert.ok(w.changes() >= 4);
  assert.deepEqual(w.log, []);
  // A fresh start reads remembered variables back.
  const again = boot(B); again.saved["app:state"] = w.saved["app:state"]!;
});

test("v2.1b Run workflow on iOS + Android: POST { input } to the site's server, map the reply, On error", async () => {
  const bundle = { ...B, state: [...B.state, { key: "total", type: "number", initial: 0 }], flows: { f1: "order-total" },
    actions: [
      { id: "r1", name: "Price", steps: [{ kind: "runFlow", flow: "f1", input: "count * 5", map: [{ path: "total", key: "total" }] }] },
      { id: "r2", name: "Broken", steps: [{ kind: "runFlow", flow: "f1", onError: [{ kind: "showToast", message: "Workflow down" }] }] },
      { id: "r3", name: "Locked", steps: [{ kind: "runFlow", flow: "secret-hook" }] },
    ] };
  let fail = false;
  const w = boot(bundle, (m, u, _h, b) => fail ? [500, '{"message":"nope"}'] : (m === "POST" && u === "https://site.test/api/flows/order-total" ? [200, JSON.stringify({ total: JSON.parse(b!).input + 1 })] : [404, ""]));
  await w.engine.run("r1");
  assert.equal(JSON.parse(w.engine.stateJson()).total, 11);
  assert.deepEqual(JSON.parse((w.calls[0] as { b: string }).b), { input: 10 });
  fail = true; await w.engine.run("r2");
  assert.deepEqual(w.toasts, ["Workflow down"]);
  assert.ok(w.log.some((l) => l.includes("Run workflow failed: nope")), w.log.join("|"));
  await w.engine.run("r3");
  assert.ok(w.log.some((l) => l.includes("isn't a workflow this app can call")));
});
