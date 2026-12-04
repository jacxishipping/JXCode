import { test } from "node:test";
import assert from "node:assert/strict";
import { createNode, createProject, withNativeCss, parseSheet, mediaMatches, nativeColor, declsToTokens } from "/home/user/work/builder/packages/core/src/index.ts";
test("cascade → tokens per breakpoint", () => {
  const p = createProject("x", "react-native");
  const h1 = createNode("html.element", { props: { tag: "h1", text: "Blog", attrs: { class: "title text-brand" } } });
  const card = createNode("html.element", { props: { tag: "div", attrs: { class: "card p-4 md:p-8 flex", style: "border-radius: 12px" } }, children: [h1] });
  p.pages[0]!.root = createNode("layout.stack", { children: [card] });
  p.site = { css: `:root { --brand: #ff5500 } body { color: #111; font-family: Inter, sans-serif }
.p-4 { padding: 1rem } @media (min-width: 768px) { .md\\:p-8 { padding: 2rem } }
.flex { display: flex } .card .title { font-size: 2.25rem; font-weight: 800 } .text-brand { color: var(--brand) }
.card:hover { background: red } .card::before { content: "" } .shadow { box-shadow: 0 1px 3px 0 rgb(0 0 0 / 0.1) }` } as never;
  const q = withNativeCss(p);
  const c = q.pages[0]!.root.children![0]!;
  assert.equal(c.style!.padding, 32); assert.equal(c.responsive!.phone!.padding, 16); assert.equal(c.responsive?.tablet?.padding, undefined);
  assert.equal(c.style!.direction, "row"); assert.equal(c.style!.radius, 12); assert.equal(c.style!.background, undefined);
  const t = c.children![0]!;
  assert.equal(t.style!.fontSize, 36); assert.equal(t.style!.fontWeight, 800); assert.equal(t.style!.color, "#ff5500");
  assert.equal(q.pages[0]!.root.style!.color, "#111111"); assert.equal(q.pages[0]!.root.style!.fontFamily, "Inter, sans-serif");
  assert.equal(p.pages[0]!.root.children![0]!.style, undefined, "the project itself is untouched");
});
test("media, colours, shadows", () => {
  assert.ok(mediaMatches("(min-width: 48rem)", 820)); assert.ok(!mediaMatches("(min-width: 1024px)", 820)); assert.ok(!mediaMatches("(prefers-color-scheme: dark)", 820));
  assert.equal(nativeColor("rgb(59 130 246 / 0.5)"), "rgba(59, 130, 246, 0.5)"); assert.equal(nativeColor("#abc"), "#aabbcc"); assert.equal(nativeColor("hsl(0, 100%, 50%)"), "#ff0000");
  const t = declsToTokens(new Map([["box-shadow", "0 1px 3px 0 rgb(0 0 0 / 0.1), 0 0 #0000"], ["margin", "0 auto"], ["display", "grid"], ["grid-template-columns", "repeat(3, minmax(0, 1fr))"]]));
  assert.equal(t.shadows!.length, 1); assert.equal(t.shadows![0]!.y, 1); assert.equal(t.marginX, "auto"); assert.equal(t.columns, 3);
  assert.equal(parseSheet("@media (min-width: 640px) { .a { color: red } } .b { color: blue }").length, 2);
});
