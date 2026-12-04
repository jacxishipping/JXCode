import { test } from "node:test";
import assert from "node:assert/strict";
import { powerTools, strayFields } from "../packages/mcp/src/power.ts";
import { coerceArgs } from "../packages/mcp/src/protocol.ts";
import * as core from "../packages/core/src/index.ts";

/* v2.3e: JSON + motion through the agent, the way real models call tools (JSON text, loose args, guessed fields). */
function rig() {
  let p = core.createProject("Probe");
  const node = core.createNode("element.heading"); p = core.insertNode(p, p.pages[0]!.root.id, node, 0);
  const tools = powerTools(() => p, (_s, _l, fn) => (p = fn(p)));
  const T = Object.fromEntries(tools.map((t) => [t.name, t]));
  const run = async (name: string, a: unknown) => { const r = await T[name]!.run(coerceArgs(T[name]!.inputSchema, a), { session: {} } as never); return { ok: !r.isError, text: r.content.map((c: { text?: string }) => c.text ?? "").join(" "), data: (r.structuredContent ?? {}) as Record<string, unknown> }; };
  return { run, get: () => p, node };
}

test("arguments as JSON text, loose or flat all work", async () => {
  const { run, get, node } = rig();
  const a = await run("run_operation", JSON.stringify({ name: "addAnimation", args: { name: "Wiggle" } }));
  assert.ok(a.ok, a.text);
  const id = String(a.data.id);
  assert.ok((await run("run_operation", { name: "addKeyframe", args: { id, at: "50" } })).ok, "number as text");
  assert.ok((await run("run_operation", { name: "updateAnimation", args: `{"id":"${id}","patch":{"duration":900}}` })).ok, "args as JSON text");
  assert.ok((await run("run_operation", { name: "setEffects", id: node.id, patch: { appear: { preset: "fade", duration: 500, delay: 0 } } })).ok, "args next to name");
  assert.ok((await run("run_operation", { name: "setEffects", args: { id: node.id, patch: '{"hover":{"scale":1.05}}' } })).ok, "an object arg as JSON text");
  assert.ok((await run("run_operation", { name: "setPageTransition", preset: "fade", duration: 300 })).ok, "flat fields of the one object parameter");
  const p = get();
  assert.equal(p.motion?.animations.find((x) => x.id === id)?.duration, 900);
  assert.equal(p.motion?.pageTransition?.preset, "fade");
  const n = p.pages[0]!.root.children![0]!;
  assert.equal(n.effects?.hover?.scale, 1.05);
  assert.equal(n.effects?.appear?.preset, "fade");
  const miss = await run("run_operation", { name: "updateAnimation", args: { patch: { duration: 1 } } });
  assert.ok(!miss.ok && /needs id/.test(miss.text), miss.text);
});

test("guessed fields are caught with the real ones listed", async () => {
  const { run, get } = rig();
  const id = String((await run("run_operation", { name: "addAnimation", args: { name: "X" } })).data.id);
  const k = await run("run_operation", { name: "updateKeyframe", args: { id, index: 0, patch: { style: { rotate: 10 } } } });
  assert.ok(!k.ok && /Keyframe has no "style"/.test(k.text) && /rotate/.test(k.text), k.text);
  const t = await run("run_operation", { name: "setPageTransition", args: { t: { kind: "fade" } } });
  assert.ok(!t.ok && /PageTransition has no "kind".*preset/.test(t.text), t.text);
  const j = await run("set_json", { path: "motion.pageTransition", op: "set", value: { type: "slide" } });
  assert.ok(!j.ok && /no "type"/.test(j.text), j.text);
  assert.equal(get().motion?.pageTransition, undefined, "nothing was written");
  assert.equal(strayFields("Partial<Omit<MotionAnimation, \"id\">>", { duration: 3, iterations: 2 }, "from"), null);
});

test("JSON paths: unset sections read as empty, JSON text values are parsed, missing parents are made", async () => {
  const { run, get, node } = rig();
  const m = await run("get_json", { path: "motion.animations" });
  assert.ok(m.ok && /isn't set yet/.test(m.text) && Array.isArray(m.data.value), m.text);
  const s = await run("set_json", { path: `pages[0].root.children[${node.id}].effects`, op: "set", value: '{"appear":{"preset":"fade","duration":600,"delay":0}}' });
  assert.ok(s.ok, s.text);
  assert.equal(typeof get().pages[0]!.root.children![0]!.effects, "object", "stored as an object, not text");
  assert.ok((await run("set_json", { path: `pages[0].root.children[${node.id}].style`, op: "merge", value: '{"color":"#111111"}' })).ok);
  assert.equal(get().pages[0]!.root.children![0]!.style?.color, "#111111");
  const ins = await run("set_json", { path: "motion.animations", op: "insert", value: { id: "a1", name: "Fade", duration: 400, keyframes: [{ at: 0, opacity: 0 }, { at: 100, opacity: 1 }] } });
  assert.ok(ins.ok && !ins.data.newErrors, ins.text);
  assert.equal(get().motion?.animations.length, 1);
});

test("coerceArgs follows the schema", () => {
  const schema = { properties: { style: { type: "object" }, n: { type: "integer" }, on: { type: "boolean" }, text: { type: "string" }, any: {} } };
  assert.deepEqual(coerceArgs(schema, { style: '{"a":1}', n: "3", on: "true", text: '{"keep":"me"}', any: "[1,2]" }), { style: { a: 1 }, n: 3, on: true, text: '{"keep":"me"}', any: [1, 2] });
  assert.deepEqual(coerceArgs(schema, '{"n":"4"}'), { n: 4 });
  assert.deepEqual(coerceArgs(schema, "not json"), {});
});
