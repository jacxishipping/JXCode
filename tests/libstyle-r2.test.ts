// v2.5h round-two data: component-library styles, whole pages and whole files.
import { test } from "node:test";
import assert from "node:assert/strict";
import { generateR2 } from "../packages/ai/src/dataset.ts";
import { parseNodes } from "../packages/ai/src/wrenml.ts";
import { parseJsx, printJsx } from "../packages/ai/src/jsxtree.ts";

const rows = [...generateR2({ perSection: 2, random: 40, pages: 40, seed: 5 })];
const code = (r: (typeof rows)[number]) => /```tsx\n([\s\S]*?)\n```/.exec(r.messages[1].content)![1]!;

test("every style shows up, answers parse as one layer tree", () => {
  const styles = new Set(rows.map((r) => r.style));
  for (const s of ["styled", "mui", "chakra", "shadcn"]) assert.ok(styles.has(s as never), s);
  for (const r of rows) assert.equal(parseNodes(r.messages[2].content).length, 1, r.id);
});
test("library code looks like the library", () => {
  const by = (s: string) => rows.filter((r) => r.style === s).map(code).join("\n");
  assert.match(by("styled"), /const \w+ = styled(\.\w+|\(\w+\))`/);
  assert.match(by("mui"), /<(Box|Typography|Stack)[^>]* sx=\{\{/);
  assert.match(by("chakra"), /<(Box|Flex|Heading|Text)\b/);
  assert.match(by("shadcn"), /<Button\b/);
  assert.doesNotMatch(by("mui") + by("chakra"), /className="[^"]*\bn-\w+_/, "Wren's generated class names don't leak");
});
test("whole files and pages", () => {
  const files = rows.filter((r) => /export (default )?function \w+\(\)/.test(code(r)));
  assert.ok(files.length > 10);
  assert.ok(rows.some((r) => r.source === "page:held") && rows.some((r) => r.source === "page"));
  const page = rows.find((r) => r.source === "page")!;
  assert.ok(parseNodes(page.messages[2].content)[0]!.children!.length >= 2, "a page holds 2+ sections");
});
test("held-out pages only use held-out sections", () => {
  for (const r of rows.filter((x) => x.source === "page:held")) assert.equal(r.split, "test");
});
test("JSX reader round-trips", () => {
  const src = `<div className="a" data-x={{ a: "}" }} hidden>\n  <p>{"x > y"}</p>\n  <Icon name="check" size={18} />\n</div>`;
  assert.equal(printJsx(parseJsx(src)), src);
});
