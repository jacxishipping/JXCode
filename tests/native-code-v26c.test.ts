// v2.6c imported code components native in the React Native app: which ones can, and what the export writes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { compileReactNative } from "../packages/compiler-rn/src/index.ts";
import { classStyles, planNativeCode } from "../packages/compiler-rn/src/native-code.ts";
import { nativeCodeProject } from "./fixtures/native-code.ts";

test("plan: React-only code goes native, browser APIs + npm packages keep the web view", () => {
  const plan = planNativeCode(nativeCodeProject());
  assert.deepEqual([...plan.native.values()].map((c) => c.name), ["Counter"]);
  assert.deepEqual(plan.web, [{ name: "Clock", why: "uses window, which only exists in a browser" }, { name: "Chart", why: "uses recharts" }]);
  const files = plan.native.get("cc-counter")!.files;
  assert.match(files["src/imported/src/components/Counter.tsx"]!, /^\/\*\* @jsxImportSource \.\.\/\.\.\/\.\.\/dom \*\//, "pragma points at src/dom from where the file lands");
  assert.ok(files["src/imported/src/components/Badge.tsx"], "its local imports come along");
  assert.equal(files["src/code/Counter.tsx"], `// Code component "Counter" (imported from src/components/Counter.tsx), native: its HTML draws as native views.\nexport { Counter as default } from "../imported/src/components/Counter";\n`);
});

test("class rules for the adapter: desktop base + phone overrides, single classes only", () => {
  const c = classStyles(nativeCodeProject());
  assert.equal(c.btn!.wide["background-color"], "#7a2e0e");
  assert.equal(c.card!.wide["border-radius"], "16px");
  assert.equal(c.card!.phone["border-radius"], "8px");
});

test("export: native component on the screen, web view only for the others", () => {
  const { files } = compileReactNative(nativeCodeProject());
  const screen = files["app/index.tsx"]!;
  assert.match(screen, /import CodeCounter from "\.\.\/src\/code\/Counter";/);
  assert.match(screen, /<CodeCounter \{\.\.\.\{ "label": "Cups" \}\} \/>/);
  assert.equal((screen.match(/<CodeView /g) ?? []).length, 2);
  for (const f of ["src/dom/dom.tsx", "src/dom/jsx-runtime.ts", "src/dom/jsx-dev-runtime.ts", "src/dom/classes.ts"]) assert.ok(files[f], f);
});
