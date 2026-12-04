import { test } from "node:test";
import assert from "node:assert/strict";
import { createProject, customCodeIn, flagCustomCode } from "../packages/core/src/index.ts";

const base = () => {
  const p = createProject("Flags");
  p.pages[0]!.root = { id: "r", type: "layout.stack", props: {}, children: [
    { id: "cc", type: "code.component", props: { component: "c1" } },
    { id: "h", type: "element.html", props: { code: "<b>x</b>\n<i>y</i>" }, name: "Widget" },
    { id: "a", type: "element.text", props: { text: "A" }, style: { css: "color: red;" } },
    { id: "b", type: "element.text", props: { text: "B" }, rules: [{ id: "x", selector: "&:hover", css: "opacity: .5" }] },
  ] };
  p.codeComponents = [{ id: "c1", name: "Ticker", source: "export default () => null;\n", props: [] }];
  p.site = { ...(p.site ?? {}), headCode: "<meta name=x>" } as typeof p.site;
  return p;
};

test("finds every piece of custom code, layer CSS grouped per page", () => {
  const pieces = customCodeIn(base());
  assert.deepEqual(pieces.map((x) => x.kind), ["code-component", "html-embed", "layer-css", "head-code"]);
  assert.equal(pieces[0]!.nodeId, "cc");
  assert.equal(pieces[1]!.lines, 2);
  assert.match(pieces[2]!.name, /CSS on 2 layers/);
});

test("fates per language family", () => {
  const p = base();
  const fate = (lang: Parameters<typeof flagCustomCode>[1]) => flagCustomCode(p, lang).map((f) => f.fate).join(",");
  assert.equal(fate("typescript"), "kept,kept,kept,kept");
  assert.equal(fate("swift"), "web-view,web-view,web-only,web-only");
  assert.equal(fate("markdown"), "static,left-out,left-out,left-out");
  assert.equal(fate("python"), "static,kept,kept,kept");
  assert.equal(flagCustomCode({ ...p, targets: { ...p.targets, framework: "vue" } }, "typescript")[0]!.fate, "static");
  assert.match(flagCustomCode(p, "javascript")[0]!.note, /\.jsx/);
});

test("hand-written code in another language needs a rewrite", () => {
  const p = { ...base(), customCode: [{ id: "k", name: "Pricing", language: "swift" as const, source: "let x = 1" }] };
  assert.equal(flagCustomCode(p, "swift").at(-1)!.fate, "kept");
  assert.equal(flagCustomCode(p, "kotlin").at(-1)!.fate, "rewrite");
});
