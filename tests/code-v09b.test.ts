import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { addCodeComponent, codeIssues, codeName, createNode, createProject, insertNode, removeCodeComponent, updateCodeComponent, validateProject, type Project } from "../packages/core/src/index.ts";
import { compileReact } from "../packages/compiler-react/src/index.ts";

// The studio's in-browser JSX compiler pulls in acorn: bundle it once for the tests.
const req = createRequire("/opt/sd-artifact/node_modules/");
const esbuild = req("esbuild");
const out = "/tmp/wren-jsx.test.mjs";
await esbuild.build({ entryPoints: [new URL("../apps/studio/src/code/jsx.ts", import.meta.url).pathname], bundle: true, platform: "node", format: "esm", outfile: out, nodePaths: ["/opt/sd-artifact/node_modules"], logLevel: "error" });
const { compileJsx, loadCodeComponent } = await import(out);
const React = req("react");
const { renderToStaticMarkup } = req("react-dom/server");
const render = (src: string, props: Record<string, unknown> = {}) => {
  const r = loadCodeComponent(src, React);
  assert.ok(r.ok, r.ok ? "" : r.error);
  return renderToStaticMarkup(React.createElement(r.Component, props));
};

test("code components: PascalCase unique names, rename, delete removes copies", () => {
  let p = createProject("C");
  assert.equal(codeName(p, "price tag"), "PriceTag");
  assert.equal(codeName(p, "3d viewer!"), "DViewer");
  assert.equal(codeName(p, "***"), "Widget");
  const a = addCodeComponent(p, "Counter"); p = a.project;
  const b = addCodeComponent(p, "counter"); p = b.project;
  assert.deepEqual(p.codeComponents!.map((c) => c.name), ["Counter", "Counter2"]);
  p = updateCodeComponent(p, b.id, { name: "Counter" });
  assert.equal(p.codeComponents![1]!.name, "Counter2", "renaming onto a taken name keeps it unique");
  p = insertNode(p, p.pages[0]!.root.id, createNode("code.component", { id: "c1", props: { component: a.id } }));
  p = insertNode(p, p.pages[0]!.root.id, createNode("code.component", { id: "c2", props: { component: b.id } }));
  p = removeCodeComponent(p, a.id);
  assert.deepEqual(p.pages[0]!.root.children!.map((c) => c.id), ["c2"]);
});

test("code components: issues for names, default export, imports and props", () => {
  let p: Project = createProject("C");
  p = { ...p, codeComponents: [
    { id: "x1", name: "bad name", source: "export default () => null", props: [] },
    { id: "x2", name: "Chart", source: 'import Chart from "chart.js";\nexport function Chart() {}', props: [{ key: "a-b", type: "string" }, { key: "n", type: "number" }, { key: "n", type: "number" }] },
  ] };
  const msgs = codeIssues(p).map((i) => i.message).join("\n");
  assert.match(msgs, /PascalCase/);
  assert.match(msgs, /export the component as the default/);
  assert.match(msgs, /imports "chart.js"/);
  assert.match(msgs, /prop "a-b" isn't a valid name/);
  assert.match(msgs, /two props are called "n"/);
});

test("code components: bindings validate against the component's props and export as typed props", () => {
  let p = createProject("C");
  const st = { id: "s1", key: "who", type: "string" as const, initial: "Ada" };
  p = { ...p, logic: { ...p.logic, state: [...p.logic.state, st] } };
  const a = addCodeComponent(p, "Hello", 'export default function Hello({ name = "you", big = false, n = 1 }) { return <b>{name}</b>; }', [{ key: "name", type: "string" }, { key: "big", type: "boolean" }, { key: "n", type: "number", default: 1 }]);
  p = a.project;
  p = insertNode(p, p.pages[0]!.root.id, createNode("code.component", { id: "h1", props: { component: a.id, values: { big: true } }, bind: { "values.name": "state.who", "values.nope": "state.who" } }));
  const errs = validateProject(p).filter((i) => i.level === "error").map((i) => i.message);
  assert.ok(errs.some((m) => /Hello has no prop "nope"/.test(m)), errs.join("\n"));
  assert.ok(!errs.some((m) => /prop "name"/.test(m)), "known prop binds fine");
  p = { ...p, pages: p.pages.map((pg) => ({ ...pg, root: { ...pg.root, children: pg.root.children!.map((c) => ({ ...c, bind: { "values.name": "state.who" } })) } })) };
  const { files } = compileReact(p, undefined, { today: "2026-11-05" });
  assert.match(files["src/code/Hello.tsx"]!, /^\/\/ @ts-nocheck\n/);
  assert.ok(files["src/code/Hello.tsx"]!.includes('export default function Hello({ name = "you", big = false, n = 1 })'), "source ships as written");
  const page = Object.entries(files).find(([f]) => /src\/pages\/.*\.tsx$/.test(f))![1];
  assert.match(page, /import CodeHello from "\.\.\/code\/Hello";/);
  assert.match(page, /<CodeHello name=\{state\.who\} big n=\{1\} \/>/, "a text variable passes straight through");
});

test("in-browser JSX compiler: renders, keeps whitespace rules, detects props, reports errors", () => {
  const src = `import { useState, Fragment } from "react";
export const tone = "warm";
const Item = ({ label }) => <li data-x="a&amp;b">{label}</li>;
export default function List({ items = "a,b", title = "Hi", count = -2, open = true }) {
  const [n] = useState(count);
  return (
    <Fragment>
      <h2 className={open ? "on" : "off"}>
        {title}   and
        more
      </h2>
      <ul>{items.split(",").map((t) => <Item key={t} label={t} />)}</ul>
      <>{n}&nbsp;left</>
      <svg:rect />
    </Fragment>
  );
}`;
  const c = compileJsx(src);
  assert.ok(c.ok, c.ok ? "" : c.error);
  assert.deepEqual(c.props, [{ key: "items", type: "string", default: "a,b" }, { key: "title", type: "string", default: "Hi" }, { key: "count", type: "number", default: -2 }, { key: "open", type: "boolean", default: true }]);
  const html = render(src, { title: "Yo" });
  assert.ok(html.startsWith('<h2 class="on">Yo   and more</h2><ul><li data-x="a&amp;b">a</li><li data-x="a&amp;b">b</li></ul>-2\u00a0left'), html);
  assert.equal(render(`import * as R from "react";\nexport default class K extends R.Component { render() { return <i>{this.props.v}</i>; } }`, { v: 3 }), "<i>3</i>");
  const bad = compileJsx("export default function X() {\n  return <div a=>x</div>;\n}");
  assert.equal(bad.ok, false); assert.equal(!bad.ok && bad.line, 2);
  const imp = compileJsx('import x from "lodash";\nexport default () => null;');
  assert.ok(!imp.ok && /lodash/.test(imp.error));
  assert.ok(!compileJsx("export const A = 1;").ok, "needs a default export");
  const thrown = loadCodeComponent("throw new Error('boom'); export default 1;", React);
  assert.ok(!thrown.ok && thrown.error === "boom");
});
