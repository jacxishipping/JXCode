import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  addAction, addCollection, addField, addRecord, addStateVar, createNode, createProject, findUsages, importCsv, insertNode,
  moveField, newStep, removeAction, removeCollection, removeField, removeRecord, removeStateVar, toKey, updateAction,
  updateRecord, updateStateVar, validateProject, type Project,
} from "../packages/core/src/index.ts";
import { compileReact } from "../packages/compiler-react/src/index.ts";

const bakery = (): Project => JSON.parse(readFileSync(new URL("../examples/bakery.project.json", import.meta.url), "utf8"));
const errors = (p: Project) => validateProject(p).filter((i) => i.level === "error");

test("keys are camelCase and unique", () => {
  assert.equal(toKey("Blog posts!"), "blogPosts");
  assert.equal(toKey("2024 sales"), "item2024Sales");
  let p = createProject("x");
  p = addCollection(p, "Posts").project;
  const second = addCollection(p, "Posts");
  assert.equal(second.id, "posts2");
});

test("collections: fields, records, csv import", () => {
  let p = createProject("x");
  const { project, id } = addCollection(p, "Team members");
  p = project;
  assert.equal(id, "teamMembers");
  p = addField(p, id, "Photo", "image").project;
  p = addField(p, id, "Salary", "currency").project;
  p = addRecord(p, id, { name: "Asha" });
  p = addRecord(p, id);
  p = updateRecord(p, id, 1, { name: "Ravi", salary: 1200 });
  let col = p.data.collections[0]!;
  assert.deepEqual(col.fields.map((f) => f.key), ["name", "photo", "salary"]);
  assert.equal(col.seed!.length, 2);
  assert.equal(col.seed![1]!.salary, 1200);
  assert.equal(col.seed![0]!.salary, 0, "new rows get typed empty values");
  p = moveField(p, id, "salary", -1);
  assert.deepEqual(p.data.collections[0]!.fields.map((f) => f.key), ["name", "salary", "photo"]);
  p = removeField(p, id, "photo");
  assert.equal("photo" in p.data.collections[0]!.seed![0]!, false, "removing a field strips it from rows");
  p = removeRecord(p, id, 0);
  assert.equal(p.data.collections[0]!.seed![0]!.name, "Ravi");
  const csv = 'name,role,age\n"Mehta, Kiran",Designer,31\nLeo,"Dev ""ninja""",28\n';
  const res = importCsv(p, id, csv);
  col = res.project.data.collections[0]!;
  assert.equal(res.added, 2);
  assert.equal(col.fields.find((f) => f.key === "age")?.type, "number");
  assert.equal(col.seed!.at(-1)!.role, 'Dev "ninja"');
  assert.equal(col.seed!.at(-2)!.name, "Mehta, Kiran");
  assert.deepEqual(errors(res.project), []);
});

test("removing a collection drops bindings to it (no broken project)", () => {
  const p = bakery();
  assert.ok(findUsages(p, { kind: "collection", id: "products" }).length >= 2);
  const next = removeCollection(p, "products");
  assert.equal(findUsages(next, { kind: "collection", id: "products" }).length, 0);
  assert.deepEqual(errors(next).filter((e) => /products/.test(e.message)), []);
});

test("state vars: add, retype, remove cleans bindings + steps", () => {
  let p = bakery();
  const { project, key } = addStateVar(p, "Is logged in", "boolean");
  p = project;
  assert.equal(key, "isLoggedIn");
  p = updateStateVar(p, key, { type: "number" });
  assert.equal(p.logic.state.find((s) => s.key === key)!.initial, 0, "changing type resets the initial value");
  assert.ok(findUsages(p, { kind: "state", id: "cartCount" }).length >= 3);
  p = removeStateVar(p, "cartCount");
  assert.equal(findUsages(p, { kind: "state", id: "cartCount" }).length, 0);
  assert.ok(p.logic.actions.every((a) => a.steps.every((s) => !("key" in s) || s.key !== "cartCount")));
  assert.deepEqual(errors(p), []);
  compileReact(p);
});

test("actions: build steps, remove unlinks buttons", () => {
  let p = createProject("x");
  p = addStateVar(p, "Likes", "number").project;
  const { project, id } = addAction(p, "Like it");
  p = updateAction(project, id, { steps: [newStep("increment", project), newStep("showToast", project)] });
  const btn = createNode("element.button", { id: "b1", props: { label: "Like", onClick: id } });
  p = insertNode(p, p.pages[0]!.root.id, btn);
  assert.equal(findUsages(p, { kind: "action", id }).length, 1);
  assert.deepEqual(errors(p), []);
  const page = compileReact(p).files["src/pages/HomePage.tsx"]!;
  assert.match(page, /actions\.likeIt\(\)/);
  const acts = compileReact(p).files["src/logic/actions.ts"]!;
  assert.match(acts, /likes: s\.likes \+ 1/);
  p = removeAction(p, id);
  assert.equal(findUsages(p, { kind: "action", id }).length, 0);
  assert.deepEqual(errors(p), []);
});
