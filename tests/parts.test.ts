import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { LAYER_PARTS, SPLIT_TYPES, coreRegistry, createNode, createProject, insertNode, motionIssues, partRule, stylePart, type Node } from "../packages/core/src/index.ts";
import { compileReact } from "../packages/compiler-react/src/index.ts";

const dir = (d: string) => readdirSync(new URL(d, import.meta.url)).map((f) => readFileSync(new URL(d + f, import.meta.url), "utf8")).join("\n");
const exportCode = dir("../packages/compiler-react/src/") + dir("../packages/compiler-react/runtime/");
const studioCode = readFileSync(new URL("../apps/studio/src/runtime/Renderer.tsx", import.meta.url), "utf8") + dir("../packages/compiler-react/runtime/");

test("every layer part is a real layer type whose class both renderers emit", () => {
  for (const [type, parts] of Object.entries(LAYER_PARTS)) {
    assert.ok(coreRegistry.get(type), `${type} is a registered layer`);
    for (const pt of parts) {
      const cls = pt.selector.replace(/^& \./, "");
      assert.match(pt.selector, /^& \.[\w-]+$/, `${type}.${pt.id} selector`);
      assert.ok(exportCode.includes(cls), `export knows .${cls} (${type} › ${pt.label})`);
      assert.ok(studioCode.includes(cls), `studio knows .${cls} (${type} › ${pt.label})`);
    }
  }
});

test("part rules export as scoped CSS", () => {
  let p = createProject("Parts", "typescript");
  const bar = stylePart(createNode("element.progress", { props: { value: 40 } }), "fill", "background: #0E4A3F");
  p = insertNode(p, p.pages[0]!.root.id, bar);
  const out = compileReact(p) as unknown as { files: Record<string, string> | { path: string; contents: string }[] };
  const css = (Array.isArray(out.files) ? out.files.map((f) => f.contents) : Object.values(out.files)).join("\n");
  assert.ok(css.includes(".el-progress__bar") && css.includes("#0E4A3F"), "fill rule in the exported CSS");
  assert.equal(partRule("element.progress", "nope"), null);
  assert.throws(() => stylePart(createNode("element.text"), "fill", "x"));
});

test("word reveals: badge, quote and HTML tags split in the export too", () => {
  for (const type of ["element.badge", "element.quote", "html.element"]) assert.ok(SPLIT_TYPES.has(type), type);
  let p = createProject("Split", "typescript");
  const fx = { appear: { preset: "fade" as const, duration: 400, delay: 0, split: "words" as const, stagger: 30 } };
  const nodes: Node[] = [createNode("element.badge", { props: { text: "New in town" }, effects: fx }), createNode("element.quote", { props: { text: "Say it well" }, effects: fx }), createNode("html.element", { props: { tag: "h2", text: "Any tag at all", attrs: {} }, effects: fx })];
  for (const n of nodes) p = insertNode(p, p.pages[0]!.root.id, n);
  const out = compileReact(p) as unknown as { files: Record<string, string> | { path: string; contents: string }[] };
  const code = (Array.isArray(out.files) ? out.files.map((f) => f.contents) : Object.values(out.files)).join("\n");
  for (const t of ["New in town", "Say it well", "Any tag at all"]) assert.ok(code.includes(`<SplitText text={${JSON.stringify(t)}}`), `${t} splits`);
});

test("effects a layer can't play get a warning instead of silently doing nothing", () => {
  let p = createProject("Warn", "typescript");
  p = insertNode(p, p.pages[0]!.root.id, createNode("element.image", { effects: { appear: { preset: "fade", duration: 400, delay: 0, split: "words" } } }));
  p = insertNode(p, p.pages[0]!.root.id, createNode("element.button", { effects: { scene: { length: 1 } } }));
  const msgs = motionIssues(p).map((i) => i.message).join("\n");
  assert.match(msgs, /only text layers reveal word by word/);
  assert.match(msgs, /only layouts with layers inside can be scroll scenes/);
});
