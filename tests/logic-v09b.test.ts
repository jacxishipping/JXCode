import { test } from "node:test";
import assert from "node:assert/strict";
import { addStateVar, addVarField, addStartingItem, createNode, createProject, insertNode, itemSourceFor, removeVarField, setBinding, setListItemKind, updateStartingItem, updateVarField, validateProject, type Project, type Step } from "../packages/core/src/index.ts";
import { compileReact } from "../packages/compiler-react/src/index.ts";
import { createRequire } from "node:module";

// The runtime is TSX (it ships into apps): bundle it once for the tests.
const esbuild = createRequire("/opt/sd-artifact/node_modules/")("esbuild");
const out = "/tmp/wren-logic-runtime.test.mjs";
await esbuild.build({ entryPoints: [new URL("../packages/compiler-react/runtime/logic.tsx", import.meta.url).pathname], bundle: true, platform: "node", format: "esm", outfile: out, jsx: "automatic", nodePaths: ["/opt/sd-artifact/node_modules"], logLevel: "error" });
const { asType, dynStyle, formula } = await import(out);
import { parityProject } from "./fixtures/v09b.ts";

test("list + object variables: fields convert starting values, plain lists reset", () => {
  let p = addStateVar(createProject("V"), "Todos", "list").project;
  p = addVarField(p, "todos", "Title").project;
  p = addStartingItem(p, "todos"); p = updateStartingItem(p, "todos", 0, "42", "title");
  p = addVarField(p, "todos", "Done", "boolean").project;
  assert.deepEqual(p.logic.state[0]!.initial, [{ title: "42", done: false }], "new fields fill every starting item");
  p = updateVarField(p, "todos", "title", { type: "number" });
  assert.deepEqual(p.logic.state[0]!.initial, [{ title: 42, done: false }], "type change converts values");
  p = removeVarField(p, "todos", "done");
  assert.deepEqual(p.logic.state[0]!.initial, [{ title: 42 }]);
  p = setListItemKind(p, "todos", "string");
  assert.deepEqual(p.logic.state[0]!.initial, []);
  assert.equal(p.logic.state[0]!.item, "string");
});

test("formula runtime: list functions, style formulas with units, object coercion", () => {
  const todos = [{ t: "b", n: 2, done: true }, { t: "a", n: 1, done: false }];
  assert.deepEqual(formula("pluck(sortBy(todos, 'n'), 't')", { state: { todos } }), ["a", "b"]);
  assert.equal(formula("len(where(todos, 'done'))", { state: { todos } }), 1);
  assert.deepEqual(formula("split('a, b,,c')", {}), ["a", "b", "c"]);
  assert.equal(formula("get(first(slice(reverse(todos), 0, 1)), 't')", { state: { todos } }), "a");
  assert.equal(formula("indexOf(pluck(todos, 't'), 'a')", { state: { todos } }), 1, "camelCase names work");
  assert.deepEqual(dynStyle({ opacity: "item.done ? 0.4 : 1", rotate: "index * 10", translateX: "index * 8", color: "'red'", bogus: "1" }, { item: { done: true }, index: 2 }), { opacity: 0.4, rotate: "20deg", color: "red", translate: "16px 0px" });
  assert.deepEqual(dynStyle({ width: "broken(" }, {}), {}, "bad formulas are skipped");
  assert.deepEqual(asType([1], "object"), {});
});

test("export: repeater, list steps, formulas, style formulas, Run action, change trigger, remembered variable", () => {
  const { files } = compileReact(parityProject(), undefined, { today: "2026-11-06" });
  const page = files["src/pages/HomePage.tsx"]!;
  const actions = files["src/logic/actions.ts"]!;
  const store = files["src/runtime/store.tsx"]!;
  assert.match(page, /<Repeat items=\{state\.todos\}/);
  assert.match(page, /\{\(item, index\) => \(/);
  assert.match(page, /onClick=\{\(\) => void actions\.toggleTodo\(undefined, \{ item: item, index: index \}\)\}/);
  assert.match(page, /\{String\(item\.done\)\}/, "yes/no shows as text");
  assert.match(page, /\{String\(formula\("concat\('Count: ', count\)", \{ state \}\) \?\? ""\)\}/);
  assert.match(page, /style=\{dynStyle\(\{"textDecoration":"item\.done \? 'line-through' : 'none'","opacity":"item\.done \? 0\.45 : 1"\}, \{ state, item: item, index: index \}\)\}/);
  assert.match(page, /\{ kind: "change", value: formula\("count", \{ state \}\), run: \(\) => void actions\.sayCount\(\) \}/);
  assert.match(page, /data-mid="field"/, "layers a step controls are findable");
  assert.match(actions, /const actions: Record<string, ActionFn> = \{/);
  assert.match(actions, /await actions\.bump\(event, at\);/);
  assert.match(actions, /elementOp\("field", "focus"\);/);
  assert.match(actions, /const row = Number\(formula\("index", scope\(\)\)\);/);
  assert.match(store, /todos: Array<\{ title: string; done: boolean \}>;/);
  assert.match(store, /profile: \{ name: string \};/);
  assert.match(store, /tags: Array<string>;/);
  assert.match(store, /const REMEMBER: Partial<Record<keyof AppState, "local" \| "session">> = \{"count":"local"\};/);
  assert.match(store, /useRef<AppState>\(loadState\(\)\)/);
  assert.match(store, /saveState\(ref\.current\);/);
});

test("validation: repeaters need lists, item/index need a repeater, Run action + Control a layer need targets", () => {
  let p: Project = addStateVar(createProject("Bad"), "Name", "string").project;
  const root = p.pages[0]!.root.id;
  const rep = createNode("layout.repeat", { children: [createNode("element.text", { bind: { text: "item.title" } })] });
  p = insertNode(p, root, rep);
  p = setBinding(p, rep.id, "source", "state.name");
  p = insertNode(p, root, createNode("element.text", { bind: { text: "index" } }));
  const steps: Step[] = [{ kind: "runAction", action: "selfish" }, { kind: "element", target: "nope", op: "focus" }];
  p = { ...p, logic: { ...p.logic, actions: [{ id: "selfish", name: "Selfish", steps }] } };
  const msgs = validateProject(p).filter((i) => i.level === "error").map((i) => i.message).join(" | ");
  assert.match(msgs, /The repeater needs a list, but "name" is a string/);
  assert.match(msgs, /"index" only works inside a Repeater/);
  assert.match(msgs, /An action can't run itself/);
  assert.match(msgs, /Pick the layer this step controls/);
  const kid = rep.children![0]!.id;
  assert.equal(itemSourceFor(p, kid), undefined, "a repeater over a non-list gives no item source");
});
