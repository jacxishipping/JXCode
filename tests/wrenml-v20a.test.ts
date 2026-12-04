import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseProject, printProject, printNode, parseNodes } from "../packages/ai/src/wrenml.ts";
import { TEMPLATES } from "../apps/studio/src/templates.ts";
import { SECTIONS } from "../packages/core/src/sections.ts";
import { coreRegistry } from "../packages/core/src/registry.ts";

const strip = (n: any): any => ({ ...n, id: "", ...(n.rules ? { rules: n.rules.map(({ id, ...r }: any) => r) } : {}), props: { ...coreRegistry.has(n.type) ? coreRegistry.defaultsFor(n.type) : {}, ...n.props }, children: n.children?.map(strip) });
const projects = () => [
  ...TEMPLATES.map((t) => t.build("Kiln", undefined as never)),
  JSON.parse(readFileSync(new URL("../examples/blog.project.json", import.meta.url), "utf8")),
  JSON.parse(readFileSync(new URL("../examples/bakery.project.json", import.meta.url), "utf8")),
];

test("full mode is lossless for templates + examples", () => {
  for (const p of projects()) {
    const text = printProject(p);
    assert.deepEqual(JSON.parse(JSON.stringify(parseProject(text, { defaults: false }))), JSON.parse(JSON.stringify(p)), p.name);
  }
});

test("compact mode: same layers once defaults + ids are put back", () => {
  for (const p of projects()) for (const pg of p.pages) {
    const text = printNode(pg.root, { compact: true }).join("\n");
    const back = parseNodes(text)[0];
    assert.deepEqual(JSON.parse(JSON.stringify(strip(back))), JSON.parse(JSON.stringify(strip(pg.root))), `${p.name} ${pg.name}`);
  }
});

test("every section preset round-trips compact", () => {
  for (const s of SECTIONS) {
    const n = s.build({ brand: "Kiln", routes: [{ label: "Work", to: "/work" }] });
    const back = parseNodes(printNode(n, { compact: true }).join("\n"))[0];
    assert.deepEqual(JSON.parse(JSON.stringify(strip(back))), JSON.parse(JSON.stringify(strip(n))), s.id);
  }
});

test("compact is much smaller than JSON", () => {
  const p = TEMPLATES[1]!.build("Kiln", undefined as never);
  const c = p.pages.map((pg) => printNode(pg.root, { compact: true }).join("\n")).join("\n").length;
  const j = JSON.stringify(p.pages.map((pg) => pg.root)).length;
  assert.ok(c < j * 0.6, `${c} vs ${j}`);
});

test("errors name the line", () => {
  assert.throws(() => parseNodes('stack\n  heading text="oops'), /line 2/);
  assert.throws(() => parseNodes("stack\n      heading"), /indented too far/);
  assert.throws(() => parseNodes("stack\n   heading"), /multiple of two/);
});
