import { test } from "node:test";
import assert from "node:assert/strict";
import {
  addComponentProp, addVariant, createComponent, createNode, createProject, detachInstance, findNode, insertNode, insertableInstance, mapAll,
  pruneComponents, setInstanceValue, setVariantStyle, swapInstance, syncSlots, validateProject, walkProject, type Node, type Project,
} from "../packages/core/src/index.ts";
import { compileReact } from "../packages/compiler-react/src/index.ts";
import { projectNodeCss } from "../packages/compiler-react/src/css.ts";

const errors = (p: Project) => validateProject(p).filter((i) => i.level === "error");

/** Card component: title (text), tone (option -> button variant), icon (icon), fill (color -> card background), content (slot), hover state. */
export function cardProject(): { p: Project; cid: string; inst: string; inst2: string } {
  let p = createProject("Kit");
  const root = p.pages[0]!.root.id;
  const card = createNode("layout.stack", { id: "card", style: { background: "color.surface", padding: "space.5", gap: "space.3", radius: "radius.lg" }, children: [
    createNode("element.icon", { id: "ico", props: { icon: "rocket" } }),
    createNode("element.heading", { id: "ttl", props: { text: "Card title", level: "3" } }),
    createNode("layout.stack", { id: "body", children: [createNode("element.text", { id: "dflt", props: { text: "Default body" } })] }),
    createNode("element.button", { id: "cta", props: { label: "Go", variant: "primary" } }),
  ] });
  p = insertNode(p, root, card);
  const made = createComponent(p, "card", "Card");
  p = made.project;
  const cid = made.componentId;
  p = addComponentProp(p, cid, { nodeId: "ttl", kind: "prop", path: "text" }, "Title", "text").project;
  p = addComponentProp(p, cid, { nodeId: "cta", kind: "prop", path: "variant" }, "Tone", "option", { options: ["primary", "secondary", "outline", "ghost"] }).project;
  p = addComponentProp(p, cid, { nodeId: "ico", kind: "prop", path: "icon" }, "Icon", "icon").project;
  p = addComponentProp(p, cid, { nodeId: "card", kind: "style", path: "background" }, "Fill", "color").project;
  p = addComponentProp(p, cid, { nodeId: "body", kind: "slot", path: "" }, "Content", "slot").project;
  const hv = addVariant(p, cid, "", "hover");
  p = setVariantStyle(hv.project, cid, hv.variantId, "card", { background: "color.secondary", scale: 1.02 });
  const inst2Node = insertableInstance(cid);
  p = pruneComponents(insertNode(p, root, inst2Node));
  return { p, cid, inst: made.instanceId, inst2: inst2Node.id };
}

test("slots: every instance gets one fill per slot, kept in sync", () => {
  const { p, cid, inst, inst2 } = cardProject();
  for (const id of [inst, inst2]) {
    const n = findNode(p, id)!.node;
    assert.equal(n.children?.length, 1);
    assert.equal(n.children![0]!.type, "component.slot");
    assert.equal(n.children![0]!.props.slot, "content");
  }
  assert.deepEqual(errors(p), []);
  // Dropping layers into the fill is a normal insert.
  const fill = findNode(p, inst)!.node.children![0]!.id;
  const q = insertNode(p, fill, createNode("element.text", { id: "mine", props: { text: "My own body" } }));
  assert.deepEqual(errors(q), []);
  // Removing the slot prop drops the fills.
  const def = q.components!.find((c) => c.id === cid)!;
  const noSlot = syncSlots({ ...q, components: [{ ...def, props: def.props.filter((x) => x.type !== "slot") }] });
  assert.equal(findNode(noSlot, inst)!.node.children, undefined);
  assert.equal(syncSlots(q), q, "already in sync = same object");
});

test("option / icon / color props validate on instances", () => {
  const { p, inst } = cardProject();
  let q = setInstanceValue(p, inst, "tone", "outline");
  q = setInstanceValue(q, inst, "icon", "star");
  q = setInstanceValue(q, inst, "fill", "color.accent");
  assert.deepEqual(errors(q), []);
  assert.ok(errors(setInstanceValue(q, inst, "tone", "neon")).some((e) => /must be one of/.test(e.message)));
  assert.ok(errors(setInstanceValue(q, inst, "fill", "color.nope")).some((e) => /Unknown design token/.test(e.message)));
});

test("React export: option/icon via expressions, color via CSS variable, slot via ReactNode, hover state CSS", () => {
  const { p, cid, inst } = cardProject();
  const fill = findNode(p, inst)!.node.children![0]!.id;
  let q = insertNode(p, fill, createNode("element.text", { id: "mine", props: { text: "My own body" } }));
  q = setInstanceValue(q, inst, "tone", "outline");
  q = setInstanceValue(q, inst, "icon", "star");
  q = setInstanceValue(q, inst, "fill", "color.accent");
  const { files, issues } = compileReact(q);
  assert.deepEqual(issues.filter((i) => /can't change/.test(i.message)), []);
  const comp = files["src/components/user/Card.tsx"]!;
  assert.match(comp, /tone\?: "primary" \| "secondary" \| "outline" \| "ghost";/);
  assert.match(comp, /content\?: ReactNode;/);
  assert.match(comp, /btn--\$\{tone\}/);
  assert.match(comp, /<Icon name=\{icon\}/);
  assert.match(comp, /\{content \?\? \(/);
  assert.match(comp, /style=\{\{ "--cp-[A-Za-z0-9_-]+-fill": fill \} as CSSProperties\}/);
  assert.match(comp, /tone = "primary"/);
  assert.match(comp, /import type \{ CSSProperties, ReactNode \} from "react";/);
  assert.doesNotMatch(comp, /@@opt_/);
  assert.doesNotMatch(comp, /"Hover"/, "states are not pickable variants");
  const page = Object.entries(files).find(([k]) => k.startsWith("src/pages/") && files[k]!.includes("<Card"))![1];
  assert.match(page, /tone="outline"/);
  assert.match(page, /icon="star"/);
  assert.match(page, /fill="var\(--color-accent\)"/);
  assert.match(page, /content=\{\n\s+<>\n[\s\S]*My own body[\s\S]*<\/>\n\s+\}/);
  const icons = files["src/runtime/icons.tsx"]!;
  assert.match(icons, /"star":/);
  assert.match(icons, /"rocket":/);
  const css = files["src/styles/nodes.css"]!;
  const base = `c-${cid}`.replace(/[^A-Za-z0-9_-]/g, "");
  assert.match(css, new RegExp(`\\.n-card\\{[^}]*background:var\\(--cp-[^,]+-fill, var\\(--color-surface\\)\\)`));
  assert.match(css, new RegExp(`\\.${base}:hover\\.n-card\\{background:var\\(--cp-[^,]+-fill, var\\(--color-secondary\\)\\);scale:1\\.02\\}`));
  assert.match(css, new RegExp(`\\.${base}\\{--cp-[^:]+-fill:initial\\}`));
  assert.match(css, new RegExp(`\\.${base},\\.${base} \\*\\{transition-property:`));
  // Editor CSS can force the state on for previewing.
  assert.match(projectNodeCss(q, { editing: true }), /\.c-[A-Za-z0-9_-]+--hover[A-Za-z0-9_-]*\.n-card/);
});

test("options that change markup fall back with a warning instead of breaking the export", () => {
  let p = createProject("x");
  p = insertNode(p, p.pages[0]!.root.id, createNode("layout.stack", { id: "s", children: [createNode("element.heading", { id: "h", props: { text: "Hi", level: "2" } })] }));
  const made = createComponent(p, "s", "Head");
  p = addComponentProp(made.project, made.componentId, { nodeId: "h", kind: "prop", path: "level" }, "Level", "option", { options: ["1", "2", "3", "4"] }).project;
  const { files, issues } = compileReact(p);
  assert.ok(issues.some((i) => /can't change Heading/.test(i.message)));
  assert.doesNotMatch(files["src/components/user/Head.tsx"]!, /@@opt_/);
  assert.match(files["src/components/user/Head.tsx"]!, /<h2/);
});

test("swap keeps matching values, slot content and same-named variants", () => {
  const { p, cid, inst } = cardProject();
  const fill = findNode(p, inst)!.node.children![0]!.id;
  let q = insertNode(p, fill, createNode("element.text", { id: "mine", props: { text: "Mine" } }));
  q = setInstanceValue(q, inst, "title", "Hello");
  q = setInstanceValue(q, inst, "tone", "ghost");
  // Second component: same "title" + "content" slot, no tone.
  q = insertNode(q, q.pages[0]!.root.id, createNode("layout.stack", { id: "alt", style: { background: "color.secondary" }, children: [
    createNode("element.heading", { id: "alt-t", props: { text: "Alt" } }),
    createNode("layout.stack", { id: "alt-b" }),
  ] }));
  const alt = createComponent(q, "alt", "Alt card");
  q = addComponentProp(alt.project, alt.componentId, { nodeId: "alt-t", kind: "prop", path: "text" }, "Title", "text").project;
  q = addComponentProp(q, alt.componentId, { nodeId: "alt-b", kind: "slot", path: "" }, "Content", "slot").project;
  const s = swapInstance(q, inst, alt.componentId);
  const n = findNode(s, inst)!.node;
  assert.equal(n.props.component, alt.componentId);
  assert.deepEqual(n.props.values, { title: "Hello" });
  assert.equal(n.children?.[0]?.children?.[0]?.id, "mine");
  assert.deepEqual(errors(s), []);
  assert.throws(() => swapInstance(q, inst, "nope"));
  assert.equal(swapInstance(q, inst, cid), q);
});

test("detach bakes colors and moves slot content into the copy", () => {
  const { p, inst } = cardProject();
  const fill = findNode(p, inst)!.node.children![0]!.id;
  let q = insertNode(p, fill, createNode("element.text", { id: "mine", props: { text: "Mine" } }));
  q = setInstanceValue(q, inst, "fill", "color.accent");
  const r = detachInstance(q, inst);
  const copy = findNode(r.project, r.nodeId)!.node;
  assert.equal(copy.style?.background, "color.accent");
  const all: Node[] = [];
  for (const v of walkProject(r.project)) if (v.pageId === r.project.pages[0]!.id) all.push(v.node);
  assert.ok(all.some((x) => x.id === "mine"), "slot content kept");
  assert.ok(!all.some((x) => x.props.text === "Default body" && x.id !== "dflt"), "default body replaced in the copy");
  assert.deepEqual(errors(r.project), []);
});

test("hover state: one per component, never picked as a variant", () => {
  const { p, cid, inst } = cardProject();
  const again = addVariant(p, cid, "", "hover");
  assert.equal(again.project, p, "second hover state is the same one");
  const hv = p.components!.find((c) => c.id === cid)!.variants.find((v) => v.state === "hover")!;
  const bad = mapAll(p, (n) => (n.id === inst ? { ...n, props: { ...n.props, variant: hv.id } } : n));
  assert.ok(errors(bad).some((e) => /states apply on their own/.test(e.message)));
});

test("CMS list paging + search compile to the shared Paged runtime", async () => {
  const { readFileSync } = await import("node:fs");
  const blog = JSON.parse(readFileSync(new URL("../examples/blog.project.json", import.meta.url), "utf8")) as Project;
  const list = [...walkProject(blog)].find((v) => v.node.type === "layout.collectionList")!.node;
  const q = mapAll(blog, (n) => (n.id === list.id ? { ...n, props: { ...n.props, perPage: 2, paging: "pages", search: true, searchPlaceholder: "Search posts" } } : n));
  assert.deepEqual(errors(q), []);
  const { files } = compileReact(q);
  const page = Object.values(files).find((src) => src.includes("<Paged"))!;
  assert.match(page, /perPage=\{2\}/);
  assert.match(page, /search=\{\[/);
  assert.match(page, /placeholder="Search posts"/);
  assert.match(page, /import \{ Paged \} from "..\/runtime\/collection";/);
  assert.ok(files["src/runtime/collection.tsx"]!.includes("export function Paged"));
  assert.match(files["src/styles/app.css"]!, /\.l-pager__btn/);
});
