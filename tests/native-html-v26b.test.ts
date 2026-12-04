// v2.6b raw HTML blocks draw as native views on iOS + Android (React Native, SwiftUI, Compose) when they're plain HTML.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createNode, createProject, parseHtmlString, staticHtml, withNativeHtml, type Project } from "../packages/core/src/index.ts";
import { compileReactNative } from "../packages/compiler-rn/src/index.ts";
import { compileSwiftUI } from "../packages/compiler-swiftui/src/index.ts";
import { compileCompose } from "../packages/compiler-compose/src/index.ts";

const PLAIN = `<div class="promo" style="padding: 16px; background: #f4efe6; border-radius: 12px">
  <!-- a note -->
  <h2 style="color: #7a2e0e">Fresh bread &amp; coffee</h2>
  <p>Open <strong>7&nbsp;am</strong> till late. <a href="/menu">See the menu</a></p>
  <ul><li>Sourdough<li>Croissants</ul>
  <img src="https://example.com/loaf.png" alt="A loaf">
</div>`;
const SCRIPTED = `<div id="w"></div><script>document.getElementById("w").textContent = "hi"</script>`;

test("parser: entities, comments, void + unclosed tags, attributes", () => {
  const t = parseHtmlString(PLAIN);
  const div = t.find((x) => typeof x !== "string") as { tag: string; attrs: Record<string, string>; children: unknown[] };
  assert.equal(div.tag, "div");
  assert.equal(div.attrs.class, "promo");
  const flat = JSON.stringify(t);
  assert.match(flat, /Fresh bread & coffee/);
  assert.match(flat, /7\u00a0am/);
  assert.doesNotMatch(flat, /a note/, "comments go");
  assert.equal((flat.match(/"tag":"li"/g) ?? []).length, 2, "unclosed <li> still makes two items");
  assert.ok(staticHtml(PLAIN));
  for (const bad of [SCRIPTED, `<iframe src="https://x"></iframe>`, `<button onclick="go()">Go</button>`, `<a href="javascript:alert(1)">x</a>`, `<video src="a.mp4"></video>`, `<my-widget></my-widget>`, `<style>p{color:red}</style><p>x</p>`]) assert.equal(staticHtml(bad), null, bad);
});

function bakery(): Project {
  const p = createProject("Bakery");
  p.pages[0]!.root.children = [
    createNode("element.html", { props: { code: PLAIN, height: 300 } }),
    createNode("element.html", { props: { code: SCRIPTED, height: 120 } }),
  ];
  return p;
}

test("pre-pass: the plain block becomes HTML layers, the scripted one stays", () => {
  const p = bakery();
  const q = withNativeHtml(p);
  const [a, b] = q.pages[0]!.root.children!;
  assert.equal(a!.type, "html.element");
  assert.equal(a!.id, p.pages[0]!.root.children![0]!.id, "same layer: its size + rules carry over");
  assert.equal(b!.type, "element.html");
  assert.equal(p.pages[0]!.root.children![0]!.type, "element.html", "the project itself isn't changed");
});

test("React Native, SwiftUI, Compose: native views for plain HTML, a web view only for the scripted block", () => {
  const p = bakery();
  const rn = Object.values(compileReactNative(p).files).join("\n");
  assert.equal((rn.match(/<HtmlView /g) ?? []).length, 1, "one web view (the scripted block)");
  assert.match(rn, /Fresh bread & coffee/);
  assert.match(rn, /See the menu/);
  assert.match(rn, /<Img /);
  const sw = Object.values(compileSwiftUI(p).files).join("\n");
  assert.equal((sw.match(/WWeb\(html:/g) ?? []).length, 1);
  assert.match(sw, /Fresh bread & coffee/);
  const kt = Object.values(compileCompose(p).files).join("\n");
  assert.equal((kt.match(/WWeb\(html = /g) ?? []).length, 1);
  assert.match(kt, /Fresh bread & coffee/);
});
