import { test } from "node:test";
import assert from "node:assert/strict";
import { jsxOf, sectionsOf, topElements } from "../apps/studio/src/ai/jsx-split.ts";

test("finds the JSX a component returns", () => {
  const code = `import x from "y";\nconst Card = () => <div>card</div>;\nexport default function Page({ items }) {\n  const big = items.length > 3 && "<b>";\n  return (\n    <main className="p">\n      {items.map((i) => <Card key={i} />)}\n      <p>{big ? "a > b" : '</p>'}</p>\n    </main>\n  );\n}\n`;
  const j = jsxOf(code);
  assert.ok(j.startsWith('<main className="p">') && j.endsWith("</main>"), j);
  assert.equal(jsxOf("<section><h1>Hi</h1></section>"), "<section><h1>Hi</h1></section>");
  assert.equal(jsxOf("export default () => { return <div a={1}>x</div>; }"), "<div a={1}>x</div>");
});

test("top-level elements skip strings, expressions, self-closing tags and fragments", () => {
  const s = `<A x="</A>" y={a < b ? <i/> : null}/>\n<>frag<b>x</b></>\n<section>{"<div>"}<img src="a"/></section>`;
  const t = topElements(s).map(([a, b]) => s.slice(a, b));
  assert.equal(t.length, 3, JSON.stringify(t));
  assert.ok(t[2]!.startsWith("<section>") && t[2]!.endsWith("</section>"));
});

test("big pages split into sections under the wrapper, grouped to a size", () => {
  const sec = (n: number) => `<section className="s${n}">\n  <h2>Section ${n}</h2>\n  <p>${"words ".repeat(300)}</p>\n</section>`;
  const page = `<main className="page">\n${[1, 2, 3, 4, 5, 6].map(sec).join("\n")}\n</main>`;
  assert.deepEqual(sectionsOf("<div>small</div>"), ["<div>small</div>"]);
  const parts = sectionsOf(page, 4000);
  assert.ok(parts.length >= 3 && parts.length <= 6, String(parts.length));
  assert.ok(parts.every((p) => p.length <= 4100 || topElements(p).length === 1));
  assert.ok(parts.every((p) => topElements(p).length === 1), "each part has one root");
  assert.ok(parts.join("").includes("Section 6"));
});
