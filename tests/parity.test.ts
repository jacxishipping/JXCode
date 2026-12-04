import { test } from "node:test";
import assert from "node:assert/strict";
import { createNode, createProject, insertNode, htmlTreeToNodes, tagInfo, toReactAttrs, parseStyleAttr, validateProject, type HtmlTree } from "../packages/core/src/index.ts";
import { compileReact } from "../packages/compiler-react/src/index.ts";

test("tags: HTML, SVG (case restored), custom, text runs, blocked", () => {
  assert.deepEqual(tagInfo("SECTION"), { tag: "section", kind: "html" });
  assert.deepEqual(tagInfo("lineargradient", true), { tag: "linearGradient", kind: "svg" });
  assert.deepEqual(tagInfo("a", true), { tag: "a", kind: "svg" });
  assert.deepEqual(tagInfo("a", false), { tag: "a", kind: "html" });
  assert.deepEqual(tagInfo("model-viewer"), { tag: "model-viewer", kind: "custom" });
  assert.equal(tagInfo("#text").kind, "text");
  assert.equal(tagInfo("script").kind, "invalid");
  assert.equal(tagInfo("1abc").kind, "invalid");
});

test("attributes → React props: aliases, SVG camelCase, booleans, numbers, style, form defaults, unsafe ones dropped", () => {
  const a = toReactAttrs("input", "html", { class: "f  big", for: "x", tabindex: "2", readonly: "", value: "hi", checked: "", maxlength: "9", "data-x": "1", "aria-label": "Name", onclick: "alert(1)", style: "color: red; --gap: 4px; -webkit-line-clamp: 2" });
  assert.equal(a.className, "f big");
  assert.equal(a.props.htmlFor, "x");
  assert.equal(a.props.tabIndex, 2);
  assert.equal(a.props.readOnly, true);
  assert.equal(a.props.defaultValue, "hi");
  assert.equal(a.props.defaultChecked, true);
  assert.equal(a.props.maxLength, 9);
  assert.equal(a.props["data-x"], "1");
  assert.deepEqual(a.props.style, { color: "red", "--gap": "4px", WebkitLineClamp: "2" });
  assert.deepEqual(a.dropped.map((d) => d.name), ["onclick"]);
  const s = toReactAttrs("path", "svg", { "stroke-width": "2", viewbox: "0 0 10 10", "xlink:href": "#a", d: "M0 0" });
  assert.equal(s.props.strokeWidth, "2");
  assert.equal(s.props.viewBox, "0 0 10 10");
  assert.equal(s.props.xlinkHref, "#a");
  assert.equal(s.typed, true);
  assert.equal(toReactAttrs("a", "html", { href: "javascript:alert(1)" }).dropped[0]?.why, "script links are blocked");
  assert.equal(toReactAttrs("button", "html", { type: "button" }).typed, true);
  assert.equal(toReactAttrs("button", "html", { type: "nope" }).typed, false, "invalid enum value → not plain JSX");
  assert.equal(toReactAttrs("div", "html", { "hx-get": "/x" }).typed, false, "unknown attribute → not plain JSX");
  assert.deepEqual(parseStyleAttr("margin-top:4px;;color : blue"), { marginTop: "4px", color: "blue" });
});

test("pasted HTML keeps every element, attribute and text run", () => {
  const tree: (HtmlTree | string)[] = [
    { tag: "section", attrs: { class: "hero", id: "top" }, children: ["\n  ", { tag: "h1", attrs: {}, children: ["Hello"] }, "\n  ", { tag: "p", attrs: {}, children: ["Hi ", { tag: "b", attrs: {}, children: ["there"] }, "!"] }, { tag: "button", attrs: { onclick: "x()", type: "button" }, children: ["Go"] }] },
    { tag: "svg", attrs: { viewBox: "0 0 10 10" }, children: [{ tag: "circle", attrs: { cx: "5", cy: "5", r: "4" }, children: [] }] },
    { tag: "script", attrs: {}, children: ["alert(1)"] },
  ];
  const { nodes, skipped } = htmlTreeToNodes(tree, (type, props, children) => createNode(type, { props, children }));
  assert.equal(nodes.length, 2);
  const [sec, svg] = nodes as [any, any];
  assert.equal(sec.type, "html.element");
  assert.equal(sec.props.tag, "section");
  assert.deepEqual(sec.props.attrs, { class: "hero", id: "top" });
  assert.deepEqual(sec.children.map((c: any) => c.props.tag), ["h1", "p", "button"], "formatting whitespace between blocks dropped");
  assert.equal(sec.children[0].props.text, "Hello");
  assert.deepEqual(sec.children[1].children.map((c: any) => [c.props.tag, c.props.text]), [["#text", "Hi "], ["b", "there"], ["#text", "!"]]);
  assert.deepEqual(sec.children[2].props.attrs, { type: "button" });
  assert.equal(svg.type, "html.svg");
  assert.equal(svg.children[0].props.tag, "circle");
  assert.deepEqual(skipped.sort(), ["<script>", "onclick on <button>"].sort());
});

test("export: plain JSX for known tags, <El> for custom ones, text kept exact, SVG nested, issues flagged", () => {
  let p = createProject("HTML");
  const root = p.pages[0]!.root.id;
  const mk = (type: string, props: Record<string, unknown>, children?: any[]) => createNode(type, { props, children });
  const { nodes } = htmlTreeToNodes([
    { tag: "section", attrs: { class: "hero", "data-x": "1", style: "padding: 8px" }, children: [{ tag: "h1", attrs: {}, children: ["Hello {world}"] }, { tag: "details", attrs: { open: "" }, children: [{ tag: "summary", attrs: {}, children: ["More"] }, "Body text"] }] },
    { tag: "model-viewer", attrs: { src: "a.glb", "camera-controls": "" }, children: [] },
    { tag: "table", attrs: {}, children: [{ tag: "tbody", attrs: {}, children: [{ tag: "tr", attrs: {}, children: [{ tag: "td", attrs: { colspan: "2" }, children: ["Cell"] }] }] }] },
    { tag: "svg", attrs: { viewBox: "0 0 10 10", width: "10" }, children: [{ tag: "a", attrs: { href: "#x" }, children: [{ tag: "circle", attrs: { cx: "5", cy: "5", r: "4", "stroke-width": "1" }, children: [] }] }] },
    { tag: "div", attrs: { style: "--accent: red" }, children: ["Vars"] },
    { tag: "input", attrs: { value: "v", tabindex: "1" }, children: [] },
  ], mk);
  for (const n of nodes) p = insertNode(p, root, n);
  const { files } = compileReact(p, undefined, { today: "2026-11-05" });
  const page = Object.entries(files).find(([f]) => f.startsWith("src/pages/"))![1];
  assert.match(page, /<section data-x="1" style=\{\{"padding":"8px"\}\} className="hero">/);
  assert.match(page, /<h1>\{"Hello \{world\}"\}<\/h1>/);
  assert.match(page, /<details open>/);
  assert.match(page, /\{"Body text"\}/);
  assert.match(page, /<El tag="model-viewer" attrs=\{\{"src":"a.glb","camera-controls":"" \}\}|<El tag="model-viewer" attrs=\{\{"src":"a\.glb","camera-controls":""\}\} \/>/);
  assert.match(page, /<td colSpan=\{2\}>Cell<\/td>/);
  assert.match(page, /<svg viewBox="0 0 10 10" width="10">/);
  assert.match(page, /<circle cx="5" cy="5" r="4" strokeWidth="1" \/>/);
  assert.match(page, /<El tag="div" attrs=\{\{"style":\{"--accent":"red"\}\}\}>Vars<\/El>/, "custom properties go through El");
  assert.match(page, /<input defaultValue="v" tabIndex=\{1\} \/>/);
  assert.match(page, /import \{ El \} from "\.\.\/runtime\/html";/);
  assert.ok(files["src/runtime/html.tsx"]?.includes("export function El"));
  // issues
  let bad = createProject("Bad");
  bad = insertNode(bad, bad.pages[0]!.root.id, createNode("html.element", { props: { tag: "script", attrs: {}, text: "x" } }));
  bad = insertNode(bad, bad.pages[0]!.root.id, createNode("html.element", { props: { tag: "img", attrs: { onerror: "x()" } }, children: [createNode("html.element", { props: { tag: "span" } })] }));
  const msgs = validateProject(bad).map((i) => i.message).join(" | ");
  assert.match(msgs, /<script> doesn't run inside pages/);
  assert.match(msgs, /<img> can't hold layers/);
  assert.match(msgs, /Attribute "onerror" is skipped/);
});

test("CSS rules: & is the layer, no & = inside, commas split at top level, at-rules wrap, junk refused", async () => {
  const { resolveSelector, ruleCss, cssRuleIssues, stylesheetIssues, splitSelectors, newCssRule } = await import("../packages/core/src/index.ts");
  assert.equal(resolveSelector({ selector: "&:hover, &:focus-visible" }, ".n-a"), ".n-a:hover,.n-a:focus-visible");
  assert.equal(resolveSelector({ selector: "p, a:is(.x, .y)" }, ".n-a"), ".n-a p,.n-a a:is(.x, .y)");
  assert.equal(resolveSelector({ selector: ".dark &" }, ".n-a"), ".dark .n-a");
  assert.deepEqual(splitSelectors('a[title="x,y"], b'), ['a[title="x,y"]', "b"]);
  assert.equal(ruleCss({ id: "r", selector: "&::before", css: 'content: "";  position:absolute; /* note */' }, ".n-a"), '.n-a::before{content: "";position:absolute}');
  assert.equal(ruleCss({ id: "r", selector: "&", at: "@media (max-width: 599px)", css: "gap: 4px" }, ".n-a"), "@media (max-width: 599px){.n-a{gap: 4px}}");
  assert.equal(ruleCss({ id: "r", selector: "&", at: "@font-face", css: "x: y" }, ".n-a"), "", "non-wrapping at-rules refused");
  assert.equal(ruleCss({ id: "r", selector: "&{} body", css: "color: red" }, ".n-a"), "", "selectors can't break out");
  assert.equal(ruleCss({ id: "r", selector: "&", css: "color: red} body{display:none" }, ".n-a"), ".n-a{color: red bodydisplay:none}", "declarations can't close or open blocks");
  assert.match(cssRuleIssues({ id: "r", selector: "&", css: "a{b:c}" }).join(), /can't contain \{ \}/);
  assert.match(cssRuleIssues({ id: "r", selector: "&", at: "@import x", css: "color: red" }).join(), /isn't a wrapper at-rule/);
  assert.deepEqual(stylesheetIssues(".a{color:red} @media (x){.b{c:d}}"), []);
  assert.match(stylesheetIssues(".a{color:red").join(), /isn't closed/);
  assert.match(stylesheetIssues(".a{content:'}'}").join() || "ok", /ok/, "braces inside strings don't count");
  assert.match(stylesheetIssues("@import url(http://x.com/a.css);").join(), /http:\/\//);
  assert.equal(newCssRule({ selector: "&:hover" }).selector, "&:hover");
});

test("export: layer rules land in nodes.css (layer gets its class), site stylesheet ships as site.css loaded last, issues validate", async () => {
  const { setNodeRules, updateSite } = await import("../packages/core/src/index.ts");
  let p = createProject("Rules");
  const root = p.pages[0]!.root.id;
  const card = createNode("html.element", { props: { tag: "ul", attrs: {}, text: "" }, children: [createNode("html.element", { props: { tag: "li", attrs: {}, text: "One" } })] });
  p = insertNode(p, root, card);
  p = setNodeRules(p, card.id, [{ id: "r1", selector: "& > li:hover", css: "color: tomato" }, { id: "r2", selector: "&", at: "@media (max-width: 599px)", css: "padding: 0" }]);
  p = updateSite(p, { css: ".hero h1 { text-wrap: balance }\n@keyframes float { 50% { translate: 0 -6px } }" });
  const { files } = compileReact(p, undefined, { today: "2026-11-05" });
  const cls = `n-${card.id.replace(/[^A-Za-z0-9_-]/g, "")}`;
  const page = Object.entries(files).find(([f]) => f.startsWith("src/pages/"))![1];
  assert.match(page, new RegExp(`<ul className="${cls}">`), "a layer with only rules still gets its class");
  assert.ok(files["src/styles/nodes.css"]!.includes(`.${cls} > li:hover{color: tomato}`));
  assert.ok(files["src/styles/nodes.css"]!.includes(`@media (max-width: 599px){.${cls}{padding: 0}}`));
  assert.match(files["src/styles/site.css"]!, /text-wrap: balance/);
  assert.match(files["src/main.tsx"]!, /import "\.\/styles\/nodes\.css";\nimport "\.\/styles\/site\.css";/);
  assert.equal(compileReact(createProject("Plain"), undefined, { today: "2026-11-05" }).files["src/styles/site.css"], undefined, "no stylesheet = no file");
  // issues
  let bad = setNodeRules(p, card.id, [{ id: "r1", selector: "&", at: "@import x", css: "a{b:c}" }]);
  bad = updateSite(bad, { css: ".a{color:red" });
  const msgs = validateProject(bad);
  assert.ok(msgs.some((i) => i.level === "error" && /CSS rule &: .*wrapper at-rule/.test(i.message)), msgs.map((i) => i.message).join(" | "));
  assert.ok(msgs.some((i) => i.level === "error" && /Site stylesheet: 1 block isn't closed/.test(i.message)));
  // removing every rule drops the field
  assert.equal(findIn(setNodeRules(p, card.id, []), card.id)?.rules, undefined);
});

function findIn(p: any, id: string): any {
  const walk = (n: any): any => (n.id === id ? n : (n.children ?? []).map(walk).find(Boolean));
  return p.pages.map((pg: any) => walk(pg.root)).find(Boolean);
}
