import { test } from "node:test";
import assert from "node:assert/strict";
import { apply, diff } from "../packages/core/src/patch.ts";

const doc = () => ({ name: "Shop", pages: [{ id: "p1", name: "Home", root: { id: "r", type: "box", props: { gap: 8 }, children: [{ id: "a", type: "text", props: { text: "Hi" } }, { id: "b", type: "image", props: { src: "x" } }] } }], theme: { colors: ["#000", "#fff"] } });

test("diff + apply round-trips", () => {
  const a = doc(), b = doc();
  b.name = "Kiln"; b.pages[0]!.root.children[0]!.props.text = "Hello"; b.theme.colors[1] = "#eee";
  b.pages[0]!.root.children.push({ id: "c", type: "text", props: { text: "New" } });
  delete (b.pages[0]!.root.props as Record<string, unknown>).gap;
  const ops = diff(a, b);
  assert.deepEqual(apply(a, ops), b);
  assert.ok(ops.length <= 6, JSON.stringify(ops));
  assert.ok(ops.some((o) => JSON.stringify(o.p) === JSON.stringify(["pages", { id: "p1" }, "root", "children", { id: "a" }, "props", "text"])), "text edit targets the layer by id");
  assert.deepEqual(a, doc(), "apply doesn't touch its input");
});

test("two people editing different layers both win", () => {
  const base = doc();
  const mine = doc(); mine.pages[0]!.root.children[0]!.props.text = "Mine";
  const theirs = doc(); theirs.pages[0]!.root.children[1]!.props.src = "y";
  const merged = apply(mine, diff(base, theirs));
  assert.equal(merged.pages[0]!.root.children[0]!.props.text, "Mine");
  assert.equal((merged.pages[0]!.root.children[1]!.props as { src: string }).src, "y");
});

test("concurrent adds to the same list keep both; deletes + edits to deleted layers are safe", () => {
  const base = doc();
  const mine = doc(); mine.pages[0]!.root.children.push({ id: "m", type: "text", props: { text: "mine" } });
  const theirs = doc(); theirs.pages[0]!.root.children.splice(0, 0, { id: "t", type: "text", props: { text: "theirs" } });
  const merged = apply(mine, diff(base, theirs));
  assert.deepEqual(merged.pages[0]!.root.children.map((x) => x.id), ["t", "a", "b", "m"]);
  // They delete b; I edited b meanwhile: their delete wins, my later edit to b is skipped (no crash).
  const del = doc(); del.pages[0]!.root.children.splice(1, 1);
  const afterDel = apply(base, diff(base, del));
  const edit = doc(); edit.pages[0]!.root.children[1]!.props.src = "z";
  const again = apply(afterDel, diff(base, edit));
  assert.deepEqual(again.pages[0]!.root.children.map((x) => x.id), ["a"]);
  // Moves (reorders) apply.
  const moved = doc(); moved.pages[0]!.root.children.reverse();
  assert.deepEqual(apply(base, diff(base, moved)).pages[0]!.root.children.map((x) => x.id), ["b", "a"]);
});
