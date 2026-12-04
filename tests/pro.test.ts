import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  createNode, createProject, effectiveStyle, findNode, insertNode, setBreakpointStyle, setEffects, setPropPath, unwrapNode, validateProject, wrapInStack, cloneNode, renameNode, type Project,
} from "../packages/core/src/index.ts";
import { compileReact } from "../packages/compiler-react/src/index.ts";
import { nodeRules, projectNodeCss } from "../packages/compiler-react/src/css.ts";

const bakery = (): Project => JSON.parse(readFileSync(new URL("../examples/bakery.project.json", import.meta.url), "utf8"));
const errors = (p: Project) => validateProject(p).filter((i) => i.level === "error");

test("breakpoint styles cascade desktop -> tablet -> phone", () => {
  let p = createProject("x");
  p = insertNode(p, p.pages[0]!.root.id, createNode("element.heading", { id: "h", props: { text: "Hi" } }));
  p = setBreakpointStyle(p, "h", "desktop", { fontSize: 64, textAlign: "left" });
  p = setBreakpointStyle(p, "h", "tablet", { fontSize: 48 });
  p = setBreakpointStyle(p, "h", "phone", { textAlign: "center", hidden: false });
  const n = findNode(p, "h")!.node;
  assert.deepEqual(effectiveStyle(n, "phone"), { fontSize: 48, textAlign: "center", hidden: false });
  assert.equal(effectiveStyle(n, "tablet").fontSize, 48);
  const css = nodeRules(n);
  assert.match(css, /\.n-h\{font-size:64px;text-align:left\}/);
  assert.match(css, /@media \(max-width:1023px\)\{\.n-h\{font-size:48px\}\}/);
  assert.match(css, /@media \(max-width:599px\)\{\.n-h\{text-align:center\}\}/);
  assert.doesNotMatch(css, /display:none/);
  // reset an override
  p = setBreakpointStyle(p, "h", "tablet", { fontSize: undefined });
  assert.equal(findNode(p, "h")!.node.responsive?.tablet, undefined);
  assert.deepEqual(errors(p), []);
});

test("hide on tablet only: phone still shows it", () => {
  let p = createProject("x");
  p = insertNode(p, p.pages[0]!.root.id, createNode("element.text", { id: "t" }));
  p = setBreakpointStyle(p, "t", "tablet", { hidden: true });
  p = setBreakpointStyle(p, "t", "phone", { hidden: false });
  const css = projectNodeCss(p);
  assert.match(css, /@media \(min-width:600px\) and \(max-width:1023px\)\{\.n-t\{display:none\}\}/);
  assert.doesNotMatch(css, /max-width:599px\)\{\.n-t\{display:none/);
});

test("hide on phone: display none in export, dimmed in editor", () => {
  let p = createProject("x");
  p = insertNode(p, p.pages[0]!.root.id, createNode("element.text", { id: "t" }));
  p = setBreakpointStyle(p, "t", "phone", { hidden: true });
  assert.match(projectNodeCss(p), /@media \(max-width:599px\)\{\.n-t\{display:none\}\}/);
  assert.match(projectNodeCss(p, { editing: true }), /opacity:\.28/);
});

test("pro styles: gradient, border, blur, transforms", () => {
  let p = createProject("x");
  p = insertNode(p, p.pages[0]!.root.id, createNode("layout.card", { id: "c" }));
  p = setBreakpointStyle(p, "c", "desktop", { gradient: { angle: 135, from: "color.primary", to: "color.accent" }, borderWidth: 2, borderColor: "color.border", backdropBlur: 20, rotate: -2, width: "fill", position: "sticky", top: 0, zIndex: 5 });
  const css = nodeRules(findNode(p, "c")!.node);
  for (const want of ["linear-gradient(135deg, var(--color-primary), var(--color-accent))", "border-width:2px", "border-style:solid", "backdrop-filter:blur(20px)", "rotate:-2deg", "width:100%", "flex:1 1 0%", "position:sticky", "top:0px", "z-index:5"]) assert.ok(css.includes(want), want);
  p = setBreakpointStyle(p, "c", "desktop", { gradient: { angle: 0, from: "color.nope", to: "#fff" } });
  assert.ok(errors(p).some((e) => /color\.nope/.test(e.message)));
});

test("hover/press + appear + parallax compile into CSS and runtime", () => {
  let p = bakery();
  const hero = p.pages[0]!.root.children![1]!;
  p = setEffects(p, hero.id, { appear: { preset: "slideUp", duration: 700, delay: 100, distance: 40 }, parallax: 0.2 });
  const btnHost = p.pages[0]!.root.id;
  p = insertNode(p, btnHost, createNode("element.button", { id: "b", props: { label: "Hi" } }));
  p = setEffects(p, "b", { hover: { scale: 1.05, y: -2, shadow: "shadow.lg" }, press: { scale: 0.97 }, transition: 180 });
  const { files } = compileReact(p);
  const css = files["src/styles/nodes.css"]!;
  assert.match(css, /\.n-b:hover\{box-shadow:var\(--shadow-lg\);scale:1\.05;translate:0 -2px\}/);
  assert.match(css, /\.n-b:active\{scale:0\.97\}/);
  assert.match(css, /\[data-appear\]:not\(\.is-in\)\{opacity:0;translate:0 40px;transition:none\}/);
  assert.ok(files["src/runtime/fx.ts"]);
  assert.match(files["src/main.tsx"]!, /startFx\(document\);/);
  assert.match(files["src/pages/HomePage.tsx"]!, /<Hero[\s\S]*data-appear="800"[\s\S]*data-parallax="0.2"/);
  assert.match(files["src/pages/HomePage.tsx"]!, /<button type="button" className="btn btn--primary btn--md n-b">/);
  // projects without effects don't ship the runtime
  assert.equal(compileReact(bakery()).files["src/runtime/fx.ts"], undefined);
});

test("power ops: wrap/unwrap, nested prop paths, clone, rename", () => {
  let p = bakery();
  const hero = p.pages[0]!.root.children![1]!;
  p = setPropPath(p, hero.id, "title", "New title");
  const feat = p.pages[0]!.root.children![2]!;
  p = setPropPath(p, feat.id, "items.1.title", "Cold ferment");
  assert.equal((findNode(p, feat.id)!.node.props.items as { title: string }[])[1]!.title, "Cold ferment");
  assert.equal((findNode(p, feat.id)!.node.props.items as { title: string }[])[0]!.title, "Stone-milled flour", "siblings untouched");
  let q = createProject("w");
  q = insertNode(q, q.pages[0]!.root.id, createNode("element.text", { id: "t1" }));
  const { project, stackId } = wrapInStack(q, "t1");
  assert.equal(findNode(project, "t1")!.parent!.id, stackId);
  const back = unwrapNode(project, stackId);
  assert.equal(findNode(back, "t1")!.parent!.id, q.pages[0]!.root.id);
  assert.equal(findNode(back, stackId), undefined);
  const c = cloneNode(findNode(p, feat.id)!.node);
  assert.notEqual(c.id, feat.id);
  p = renameNode(p, feat.id, "Why us");
  assert.equal(findNode(p, feat.id)!.node.name, "Why us");
  assert.deepEqual(errors(p), []);
});
