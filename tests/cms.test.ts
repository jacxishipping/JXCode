import { test } from "node:test";
import assert from "node:assert/strict";
import {
  addComponentProp, addVariant, createComponent, createNode, createProject, deleteComponent, detachInstance, fillRoute, findNode, insertNode, instancesOf,
  matchRoute, queryRows, resolveInstance, setBinding, setInstanceValue, setVariantStyle, validateProject, addPage, removeNode, pruneComponents, type Project,
} from "../packages/core/src/index.ts";
import { compileReact } from "../packages/compiler-react/src/index.ts";
import { projectNodeCss } from "../packages/compiler-react/src/css.ts";
import { buildBlog } from "../examples/blog.ts";

const errors = (p: Project) => validateProject(p).filter((i) => i.level === "error").map((i) => i.message);

function cardProject() {
  let p = createProject("x");
  const card = createNode("layout.card", { id: "card", children: [createNode("element.heading", { id: "h", props: { text: "Hello" } }), createNode("element.badge", { id: "b", props: { text: "New" } })] });
  p = insertNode(p, p.pages[0]!.root.id, card);
  const made = createComponent(p, "card", "Card");
  return { ...made, p: made.project };
}

test("create component: layer becomes an instance, master keeps ids", () => {
  const { p, componentId, instanceId } = cardProject();
  assert.equal(p.components!.length, 1);
  assert.equal(findNode(p, instanceId)!.node.type, "component.instance");
  assert.equal(findNode(p, "h")!.pageId, `cmp:${componentId}`);
  assert.deepEqual(errors(p), []);
});

test("props: values override, booleans hide, defaults come from the master", () => {
  let { p, componentId, instanceId } = cardProject();
  p = addComponentProp(p, componentId, { nodeId: "h", kind: "prop", path: "text" }, "Title", "text").project;
  p = addComponentProp(p, componentId, { nodeId: "b", kind: "visible", path: "" }, "Show badge", "boolean").project;
  const def = p.components![0]!;
  assert.equal(resolveInstance(def, {}).children![0]!.props.text, "Hello");
  const r = resolveInstance(def, { title: "Hi there", showBadge: false });
  assert.equal(r.children![0]!.props.text, "Hi there");
  assert.equal(r.children!.length, 1);
  p = setInstanceValue(p, instanceId, "title", "Custom");
  assert.deepEqual(errors(p), []);
  p = setInstanceValue(p, instanceId, "title", 42);
  assert.ok(errors(p).some((e) => /must be text/.test(e)));
});

test("variants compile to scoped CSS and bake on detach", () => {
  let { p, componentId, instanceId } = cardProject();
  const v = addVariant(p, componentId, "Dark");
  p = setVariantStyle(v.project, componentId, v.variantId, "card", { background: "color.text" });
  p = setVariantStyle(p, componentId, v.variantId, "h", { color: "color.background", fontSize: 30 });
  const css = projectNodeCss(p);
  assert.match(css, new RegExp(`\\.c-${componentId}--${v.variantId}\\.n-card\\{background:var\\(--color-text\\)\\}`));
  assert.match(css, new RegExp(`\\.c-${componentId}--${v.variantId} \\.n-h\\{color:var\\(--color-background\\);font-size:30px\\}`));
  p = { ...p, pages: p.pages.map((pg) => ({ ...pg, root: { ...pg.root, children: pg.root.children!.map((c) => (c.id === instanceId ? { ...c, props: { ...c.props, variant: v.variantId } } : c)) } })) };
  const d = detachInstance(p, instanceId);
  const copy = findNode(d.project, d.nodeId)!.node;
  assert.equal(copy.style?.background, "color.text");
  assert.notEqual(copy.id, "card");
  assert.equal(instancesOf(d.project, componentId).length, 0);
});

test("delete component detaches instances; pruning drops dead targets", () => {
  let { p, componentId } = cardProject();
  p = addComponentProp(p, componentId, { nodeId: "b", kind: "prop", path: "text" }, "Badge", "text").project;
  const removed = pruneComponents(removeNode(p, "b"));
  assert.equal(removed.components![0]!.props.length, 0);
  const gone = deleteComponent(p, componentId);
  assert.equal(gone.components!.length, 0);
  assert.ok(gone.pages[0]!.root.children!.some((c) => c.type === "layout.card"));
  assert.deepEqual(errors(gone), []);
});

test("cycles are rejected", () => {
  let { p, componentId } = cardProject();
  p = insertNode(p, "card", createNode("component.instance", { props: { component: componentId, variant: "", values: {} } }));
  assert.ok(errors(p).some((e) => /contains itself/.test(e)));
});

test("CMS: item bindings need a list or CMS page; links to item pages need an item", () => {
  let p = createProject("x");
  p.data.collections.push({ id: "posts", name: "Posts", fields: [{ key: "title", label: "Title", type: "text" }, { key: "slug", label: "Slug", type: "text" }], seed: [{ id: "a", title: "A", slug: "a" }] });
  p = addPage(p, "Post", "/posts/:slug");
  p.pages[1]!.collection = "posts";
  const loose = createNode("element.heading", { id: "loose", bind: { text: "item.title" } });
  p = insertNode(p, p.pages[0]!.root.id, loose);
  assert.ok(errors(p).some((e) => /only works inside a Collection list/.test(e)));
  p = removeNode(p, "loose");
  const list = createNode("layout.collectionList", { id: "l", props: { collection: "posts" } });
  p = insertNode(p, p.pages[0]!.root.id, list);
  p = insertNode(p, "l", createNode("element.heading", { id: "t", bind: { text: "item.title" } }));
  p = insertNode(p, "l", createNode("element.link", { id: "lnk", props: { label: "Read", to: "/posts/:slug" } }));
  assert.deepEqual(errors(p), []);
  p = insertNode(p, p.pages[0]!.root.id, createNode("element.link", { id: "bad", props: { label: "x", to: "/posts/:slug" } }));
  assert.ok(errors(p).some((e) => /need to sit inside a Collection list/.test(e)));
  p = removeNode(p, "bad");
  p = setBinding(p, "t", "text", "item.nope");
  assert.ok(errors(p).some((e) => /no field "nope"/.test(e)));
  const bad = addPage(createProject("y"), "Oops", "/x/:id");
  assert.ok(errors(bad).some((e) => /Only CMS pages/.test(e)));
});

test("query + routing helpers", () => {
  const rows = [{ id: "1", n: 3, t: "b" }, { id: "2", n: 10, t: "a" }, { id: "3", n: 1, t: "c" }];
  assert.deepEqual(queryRows(rows, { sortBy: "n", dir: "desc" }).map((r) => r.id), ["2", "1", "3"]);
  assert.deepEqual(queryRows(rows, { filterField: "n", filterOp: "gt", filterValue: "2", limit: 1 }).map((r) => r.id), ["1"]);
  assert.deepEqual(queryRows(rows, { filterField: "t", filterOp: "contains", filterValue: "A" }).map((r) => r.id), ["2"]);
  assert.deepEqual(matchRoute("/blog/:slug", "/blog/hello"), { slug: "hello" });
  assert.equal(matchRoute("/blog/:slug", "/about"), null);
  assert.equal(fillRoute("/blog/:slug", { slug: "a b" }), "/blog/a%20b");
});

test("blog example validates and compiles components, lists and CMS pages", () => {
  const p = buildBlog();
  assert.deepEqual(errors(p), []);
  const { files } = compileReact(p);
  assert.ok(files["src/components/user/PostCard.tsx"]);
  assert.ok(files["src/runtime/query.tsx"]);
  assert.match(files["src/pages/PostPage.tsx"]!, /const item = posts\.find\(\(r\) => String\(r\.slug \?\? ""\) === params\.slug\);/);
  assert.match(files["src/pages/HomePage.tsx"]!, /link=\{`\/blog\/\$\{encodeURIComponent\(String\(item\.slug \?\? ""\)\)\}`\}/);
  assert.match(files["src/pages/HomePage.tsx"]!, /variant="Featured"/);
  assert.match(files["src/components/user/PostCard.tsx"]!, /\{showTag && \(/);
  assert.match(files["src/runtime/router.tsx"]!, /export function matchRoute/);
});

test("find + replace across pages, lists and components", async () => {
  const { findText, replaceText } = await import("../packages/core/src/index.ts");
  const p = buildBlog();
  const hits = findText(p, { find: "post" });
  assert.ok(hits.length >= 2);
  const { project, count } = replaceText(p, { find: "Field Notes", matchCase: true }, "Studio Notes");
  assert.ok(count >= 3);
  assert.equal(findText(project, { find: "Field Notes", matchCase: true }).length, 0);
  assert.equal(replaceText(p, { find: "posts", wholeWord: true }, "x").project.data.collections[0]!.id, "posts", "data untouched");
});
