// v1.2f: imported HTML layers on iOS + Android: fields saved both ways to variables, links (pages + web), bound images,
// disabled taps, bound text, the site stylesheet as tokens. Output is linted against the real runtimes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createNode, createProject, type Node, type Project } from "../packages/core/src/index.ts";
import { compileSwiftUI } from "../packages/compiler-swiftui/src/index.ts";
import { compileCompose } from "../packages/compiler-compose/src/index.ts";
import { SWIFT_RUNTIME } from "../packages/compiler-swiftui/src/runtime-sources.ts";
import { KOTLIN_RUNTIME } from "../packages/compiler-compose/src/runtime-sources.ts";
import { lintSwift, signatures as swiftSigs } from "./swift-lint.ts";
import { lintKotlin, signatures as kotlinSigs } from "./kotlin-lint.ts";

const h = (tag: string, attrs: Record<string, string> = {}, more: Partial<Node> = {}, kids: Node[] = []) => ({ ...createNode("html.element", { props: { tag, attrs, text: "" }, children: kids }), ...more }) as Node;
function project(language: "swift" | "kotlin"): Project {
  const p = createProject("Imported", language);
  p.logic.state.push({ key: "name", type: "string", initial: "" }, { key: "agree", type: "boolean", initial: false }, { key: "age", type: "number", initial: 0 });
  p.logic.actions.push({ id: "act_go", name: "Go", steps: [{ kind: "showToast", message: "Hi" }] });
  const kids = [
    h("input", { class: "name border p-2", placeholder: "Your name" }, { bind: { value: "state.name" } }),
    h("input", { type: "number" }, { bind: { value: "state.age" } }),
    h("input", { type: "checkbox", class: "agree" }, { bind: { checked: "state.agree" } }),
    h("textarea", { placeholder: "Notes" }),
    h("select", {}, { bind: { value: "state.name" } }, [h("option", {}, { props: { tag: "option", text: "Ann", attrs: {} } } as Partial<Node>), h("option", {}, { props: { tag: "option", text: "Lin", attrs: {} } } as Partial<Node>)]),
    h("p", { class: "hello" }, { bind: { text: "=concat('Hello ', name)" } }),
    h("a", { href: "/about", class: "nav" }, { props: { tag: "a", text: "About", attrs: { href: "/about", class: "nav" } } } as Partial<Node>),
    h("a", { href: "https://example.com" }, { props: { tag: "a", text: "Docs", attrs: { href: "https://example.com" } } } as Partial<Node>),
    h("button", { class: "go" }, { props: { tag: "button", text: "Go", attrs: { class: "go" }, onClick: "act_go" }, bind: { "attr.disabled": "=!agree" } } as Partial<Node>),
    h("div", { class: "card" }, { bind: { "attr.href": "=concat('/blog/', name)" } }, [h("h2", {}, { props: { tag: "h2", text: "Card", attrs: {} } } as Partial<Node>)]),
    h("img", { src: "/x.png", alt: "x" }, { bind: { "attr.src": "=concat('https://img.test/', name, '.png')" } }),
  ];
  p.pages[0]!.root = createNode("layout.stack", { children: kids });
  p.pages.push({ id: "pg_about", name: "About", route: "/about", root: createNode("layout.stack", { children: [] }) });
  p.site = { css: ".p-2 { padding: 0.5rem } .border { border-width: 1px; border-style: solid; border-color: #e5e7eb } .go { background-color: #ff5500; color: #fff; padding: 8px 16px; border-radius: 8px }" } as never;
  return p;
}
const all = (files: Record<string, string>) => Object.values(files).join("\n");

test("iOS: imported fields, links, images + disabled taps", () => {
  const r = compileSwiftUI(project("swift"));
  const src = all(r.files);
  assert.match(src, /TextField\("Your name", text: app\.bound\("name"\)\)/);
  assert.match(src, /TextField\("", text: app\.bound\("age", number: true\)\)/);
  assert.match(src, /Toggle\(isOn: app\.boundFlag\("agree"\)\)/);
  assert.match(src, /TextField\("Notes", text: app\.local\("[^"]+"\), axis: \.vertical\)/);
  assert.match(src, /Picker\("", selection: app\.bound\("name"\)\)/);
  assert.match(src, /app\.formula\("concat\('Hello ', name\)", row\)\.text/);
  assert.match(src, /Button \{ app\.go\("\/about"\) \}/);
  assert.match(src, /Button \{ app\.go\("https:\/\/example\.com"\) \}/);
  assert.match(src, /Button \{ app\.run\("act_go", row: row\) \}/);
  assert.match(src, /\.disabled\(app\.formula\("!agree", row\)\.truthy\)/);
  assert.match(src, /Button \{ app\.go\(app\.formula\("concat\('\/blog\/', name\)", row\)\.text\) \}/);
  assert.match(src, /app\.formula\("concat\('https:\/\/img\.test\/', name, '\.png'\)", row\)\.text/);
  assert.match(src, /#ff5500/i, "the stylesheet's button colour came along");
  assert.deepEqual(lintSwift(r.files, swiftSigs(SWIFT_RUNTIME)), []);
});

test("Android: imported fields, links, images + disabled taps", () => {
  const r = compileCompose(project("kotlin"));
  const src = all(r.files);
  assert.match(src, /WBoundInput\(key = "name", placeholder = "Your name"\)/);
  assert.match(src, /WBoundInput\(key = "age", number = true\)/);
  assert.match(src, /WBoundCheck\(key = "agree"\)/);
  assert.match(src, /WBoundInput\(key = null, placeholder = "Notes", multiline = true\)/);
  assert.match(src, /WBoundInput\(key = "name", options = listOf\("Ann", "Lin"\)\)/);
  assert.match(src, /Tap\(onClick = \{ app\.go\("\/about"\) \}\)/);
  assert.match(src, /Tap\(onClick = \{ app\.go\("https:\/\/example\.com"\) \}\)/);
  assert.match(src, /Tap\(onClick = \{ app\.go\(app\.formula\("concat\('\/blog\/', name\)", row\)\.text\) \}\)/);
  assert.match(src, /app\.formula\("concat\('https:\/\/img\.test\/', name, '\.png'\)", row\)\.text/);
  assert.match(src, /Tap\(onClick = \{ if \(!app\.formula\("!agree", row\)\.truthy\) app\.run\("act_go", row = row\) \}\)/);
  assert.match(src, /css\("#ff5500"\)|0xFFFF5500/i);
  assert.deepEqual(lintKotlin(r.files, kotlinSigs(KOTLIN_RUNTIME)), []);
});
