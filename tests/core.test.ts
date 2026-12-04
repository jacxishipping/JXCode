import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  History, LANGUAGES, addPage, convertLanguage, convertToReactNative, coreRegistry, createNode, createProject,
  findNode, hasErrors, insertNode, mobileGate, moveNode, removeNode, updateProps, validateProject, type Project,
} from "../packages/core/src/index.ts";
import { CompileError, compileReact } from "../packages/compiler-react/src/index.ts";

const bakery = (): Project => JSON.parse(readFileSync(new URL("../examples/bakery.project.json", import.meta.url), "utf8"));

test("new projects default to React (TypeScript) with no mobile target", () => {
  const p = createProject("Test");
  assert.equal(p.targets.language, "typescript");
  assert.equal(p.targets.framework, "react");
  assert.equal(p.targets.mobile, null);
  assert.deepEqual(validateProject(p).filter((i) => i.level === "error"), []);
});

test("every registered block declares support for every platform", () => {
  for (const d of coreRegistry.all()) for (const pf of ["web", "react-native", "swift", "kotlin"] as const) assert.ok(d.platforms[pf], `${d.type} missing ${pf}`);
});

test("language table covers all 16 languages; only RN, Swift, Kotlin can do mobile", () => {
  assert.equal(Object.keys(LANGUAGES).length, 16);
  const mobile = Object.values(LANGUAGES).filter((l) => l.mobile.length).map((l) => l.id).sort();
  assert.deepEqual(mobile, ["kotlin", "react-native", "swift"]);
});

test("mobile is locked for web-only languages and offers React Native conversion", () => {
  for (const lang of ["typescript", "python", "php", "go", "html", "markdown"] as const) {
    const g = mobileGate(createProject("x", lang));
    assert.equal(g.allowed, false, lang);
    assert.equal(g.offer, "convert-to-react-native");
  }
  assert.deepEqual(mobileGate(createProject("x", "react-native")).platforms, ["ios", "android"]);
  assert.deepEqual(mobileGate(createProject("x", "swift")).platforms, ["ios"]);
  assert.deepEqual(mobileGate(createProject("x", "kotlin")).platforms, ["android"]);
});

test("converting to React Native keeps everything visual and unlocks mobile", () => {
  const p = bakery();
  const { project, report } = convertToReactNative(p);
  assert.equal(project.targets.language, "react-native");
  assert.equal(project.targets.mobile, "react-native");
  assert.deepEqual(project.pages, p.pages);
  assert.deepEqual(project.logic, p.logic);
  assert.equal(report.publishBlocked, false);
  assert.equal(mobileGate(project).allowed, true);
});

test("conversion flags hand-written code in another language and blocks publishing", () => {
  const p = createProject("Py app", "python");
  p.customCode.push({ id: "c1", name: "Discount calculator", language: "python", source: "def discount(x): return x * 0.9" });
  const { project, report } = convertToReactNative(p);
  assert.equal(report.publishBlocked, true);
  assert.deepEqual(report.needsRewrite.map((c) => c.name), ["Discount calculator"]);
  assert.ok(hasErrors(validateProject(project)));
  // converting back to python clears the flag
  assert.equal(convertLanguage(project, "python").report.publishBlocked, false);
});

test("validator catches broken references", () => {
  const p = bakery();
  const bad = structuredClone(p);
  const nav = bad.pages[0]!.root.children![0]!;
  nav.bind = { cartCount: "state.doesNotExist" };
  bad.pages[0]!.root.children!.push({ id: "x1", type: "block.nope", props: {} });
  bad.pages[0]!.root.children!.push({ id: "x2", type: "element.button", props: { label: "Hi", onClick: "missingAction" } });
  bad.pages[0]!.root.children!.push({ id: "x3", type: "element.text", props: { text: "Hi" }, style: { color: "color.neon" } });
  bad.pages[1]!.route = "/";
  const msgs = validateProject(bad).filter((i) => i.level === "error").map((i) => i.message).join("\n");
  for (const want of ["state.doesNotExist", "Unknown block type block.nope", 'Action "missingAction"', 'Unknown design token "color.neon"', "Duplicate route /"]) assert.match(msgs, new RegExp(want.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.throws(() => compileReact(bad), CompileError);
});

test("tree ops are immutable and undoable", () => {
  let p = createProject("Ops");
  const root = p.pages[0]!.root.id;
  const card = createNode("layout.card", { id: "card1" });
  const text = createNode("element.text", { id: "t1", props: { text: "hello" } });
  const h = new History(p);
  h.apply((x) => insertNode(x, root, card));
  h.apply((x) => insertNode(x, "card1", text));
  assert.equal(findNode(h.current, "t1")?.parent?.id, "card1");
  h.apply((x) => moveNode(x, "t1", root, 0));
  assert.equal(findNode(h.current, "t1")?.parent?.id, root);
  h.apply((x) => updateProps(x, "t1", { text: "changed" }));
  assert.equal(findNode(h.current, "t1")?.node.props.text, "changed");
  h.undo();
  assert.equal(findNode(h.current, "t1")?.node.props.text, "hello");
  h.redo();
  assert.equal(findNode(h.current, "t1")?.node.props.text, "changed");
  h.apply((x) => removeNode(x, "t1"));
  assert.equal(findNode(h.current, "t1"), undefined);
  assert.equal(findNode(p, "t1"), undefined, "original untouched");
  assert.throws(() => moveNode(h.current, "card1", "card1"));
  assert.throws(() => insertNode(h.current, "card1", createNode("element.text", { id: "card1" })));
  assert.throws(() => addPage(h.current, "Dup", "/"));
});

test("text nodes cannot hold children", () => {
  let p = createProject("x");
  p = insertNode(p, p.pages[0]!.root.id, createNode("element.text", { id: "t" }));
  assert.throws(() => insertNode(p, "t", createNode("element.badge")));
});

test("React compiler emits only used blocks and a runnable app skeleton", () => {
  const { files } = compileReact(bakery());
  for (const f of ["package.json", "index.html", "src/main.tsx", "src/App.tsx", "src/runtime/router.tsx", "src/runtime/store.tsx", "src/logic/actions.ts", "src/data/products.ts", "builder.project.json", "README.md"]) assert.ok(files[f], f);
  assert.ok(files["src/components/Hero.tsx"]);
  assert.equal(files["src/components/Navbar.tsx"]?.includes("Generated by"), true);
  const p = createProject("Tiny");
  const { files: tiny } = compileReact(p);
  assert.equal(Object.keys(tiny).some((f) => f.startsWith("src/components/")), false);
});

test("compiled JSX escapes user text safely", () => {
  let p = createProject("Esc");
  p = insertNode(p, p.pages[0]!.root.id, createNode("element.text", { id: "t", props: { text: 'a {b} <script>alert("x")</script>' } }));
  const page = compileReact(p).files["src/pages/HomePage.tsx"]!;
  assert.ok(page.includes(JSON.stringify('a {b} <script>alert("x")</script>')));
});
