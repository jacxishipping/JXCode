import { test } from "node:test";
import assert from "node:assert/strict";
import { applyMerge, makeBranch, mergeable, planMerge } from "../packages/core/src/branch.ts";
import type { Project } from "../packages/core/src/types.ts";

const main0 = () => ({ id: "p1", name: "Shop", schemaVersion: "1", targets: {}, theme: { primary: "#000" }, pages: [{ id: "pg1", name: "Home", root: { id: "r", type: "layout.stack", props: {}, children: [{ id: "a", type: "element.heading", props: { text: "Hi" } }, { id: "b", type: "element.text", props: { text: "Body" } }] } }] }) as never;

test("branch, change both sides, merge cleanly", () => {
  const main = main0() as any;
  const br = makeBranch(main, "redesign", "Dhyanam", "p2") as any;
  assert.equal(br.id, "p2"); assert.equal(br.branch.of, "p1"); assert.equal(br.pages[0].root.children[0].id, "a");
  br.theme.primary = "#C00";
  br.pages[0].root.children.push({ id: "c", type: "element.button", props: { text: "Buy" } });
  main.pages[0].root.children[1].props.text = "New body"; // main moved on meanwhile
  const plan = planMerge(br.branch.base, main, br);
  assert.equal(plan.conflicts.length, 0, JSON.stringify(plan.conflicts));
  const out = applyMerge(main, plan, {}) as any;
  assert.equal(out.id, "p1"); assert.equal(out.name, "Shop");
  assert.equal(out.theme.primary, "#C00");
  assert.deepEqual(out.pages[0].root.children.map((x: any) => x.id), ["a", "b", "c"]);
  assert.equal(out.pages[0].root.children[1].props.text, "New body", "main's own change stays");
});

test("conflicts: both changed the same thing; pick per conflict", () => {
  const main = main0() as any;
  const br = makeBranch(main, "copy", "Ed", "p3") as any;
  br.pages[0].root.children[0].props.text = "Branch hello";
  main.pages[0].root.children[0].props.text = "Main hello";
  br.theme.primary = "#111"; main.theme.primary = "#111"; // same change: no conflict
  const plan = planMerge(br.branch.base, main, br);
  assert.equal(plan.conflicts.length, 1);
  assert.match(plan.conflicts[0]!.label, /Hi|heading|text/);
  assert.equal((applyMerge(main, plan, {}) as any).pages[0].root.children[0].props.text, "Branch hello", "default: branch wins");
  assert.equal((applyMerge(main, plan, { [plan.conflicts[0]!.key]: "main" }) as any).pages[0].root.children[0].props.text, "Main hello");
  // A layer deleted on main but edited on the branch is a conflict too (keep main = stays deleted).
  const m2 = main0() as any; const b2 = makeBranch(m2, "x", "Ed", "p4") as any;
  m2.pages[0].root.children.splice(1, 1); b2.pages[0].root.children[1].props.text = "edited";
  const p2 = planMerge(b2.branch.base, m2, b2);
  const kept = applyMerge(m2, p2, Object.fromEntries(p2.conflicts.map((c) => [c.key, "main"]))) as any;
  assert.deepEqual(kept.pages[0].root.children.map((x: any) => x.id), ["a"]);
});

test("after a merge the branch's base is itself: update from main brings only main's side", () => {
  const t = (id: string, text: string) => ({ id, type: "element.text", props: { text } });
  const main0 = { id: "m", name: "M", schemaVersion: "1", theme: {}, data: { collections: [] }, logic: {}, integrations: [], targets: {}, pages: [{ id: "p1", name: "Home", route: "/", root: { id: "r", type: "layout.stack", props: {}, children: [t("a", "A0"), t("c", "C0")] } }] } as unknown as Project;
  const set = (p: Project, id: string, v: string) => ({ ...p, pages: p.pages.map((pg) => ({ ...pg, root: { ...pg.root, children: pg.root.children!.map((n) => (n.id === id ? { ...n, props: { text: v } } : n)) } })) }) as Project;
  const br = set(makeBranch(main0, "x", "me", "b"), "a", "BA");
  const main1 = set(main0, "c", "MC");
  const merged = applyMerge(main1, planMerge(br.branch!.base, main1, br), {});
  const br2 = { ...br, branch: { ...br.branch!, base: mergeable(br) } } as Project;
  const main2 = set(merged, "c", "MC2");
  const up = planMerge(br2.branch!.base, br2, main2);
  assert.equal(up.conflicts.length, 0);
  const out = applyMerge(br2, up, {});
  assert.deepEqual(out.pages[0]!.root.children!.map((n) => n.props.text), ["BA", "MC2"]);
});
