import { test } from "node:test";
import assert from "node:assert/strict";
import { asCssMath, createNode, createProject, insertNode, lengthAt, lengthIssue, parseLength, safeCssMath, setFluidScale, validateProject } from "../packages/core/src/index.ts";
import { declarations } from "../packages/compiler-react/src/css.ts";
import { themeCss } from "../packages/compiler-react/src/style.ts";

test("lengths: px, any unit, keywords, tokens, fluid (2 or 4 numbers), CSS math", () => {
  assert.deepEqual(parseLength(24), { kind: "px", n: 24 });
  assert.deepEqual(parseLength("24px"), { kind: "px", n: 24 });
  assert.deepEqual(parseLength("50vw"), { kind: "unit", n: 50, unit: "vw" });
  assert.deepEqual(parseLength("100svh"), { kind: "unit", n: 100, unit: "svh" });
  assert.deepEqual(parseLength("-1.5rem"), { kind: "unit", n: -1.5, unit: "rem" });
  assert.deepEqual(parseLength("40vmin"), { kind: "unit", n: 40, unit: "vmin" });
  assert.deepEqual(parseLength("screen"), { kind: "keyword", word: "screen" });
  assert.deepEqual(parseLength("space.4"), { kind: "token", token: "space.4" });
  assert.deepEqual(parseLength("fluid(12, 48)"), { kind: "fluid", min: 12, max: 48 });
  assert.deepEqual(parseLength("fluid(12,48,320,1440)"), { kind: "fluid", min: 12, max: 48, from: 320, to: 1440 });
  assert.deepEqual(parseLength("calc(100vh -  64px)"), { kind: "math", expr: "calc(100vh - 64px)" });
  assert.equal(parseLength("12 parsecs"), null);
  assert.equal(parseLength(Number.NaN), null);
});

test("CSS math: lengths, + - * /, nested functions and var(--x) only", () => {
  for (const ok of ["calc(100vh - 64px)", "min(100%, 720px)", "max(2rem, 5vw)", "clamp(1rem, 2.5vw + 1rem, 3rem)", "calc(var(--space-4) * 2)", "calc((100% - 3 * 16px) / 4)"]) assert.ok(safeCssMath(ok), ok);
  for (const bad of ["calc(1px; color: red)", "calc(url(x.png))", "calc(1px) }", "calc((1px)", "expression(alert(1))", "calc(attr(data-x))", "calc(1px /* hi */)", "100px", "calc(--x)", `calc("1px")`]) assert.equal(safeCssMath(bad), null, bad);
  assert.equal(asCssMath("100vh - 64px"), "calc(100vh - 64px)");
  assert.equal(asCssMath("min(100%, 40rem)"), "min(100%, 40rem)");
  assert.equal(asCssMath("1px; x"), null);
});

test("checks: unsafe sizes + broken fluid ranges are errors, other CSS words pass through", () => {
  assert.equal(lengthIssue("50vw"), null);
  assert.equal(lengthIssue("inherit"), null);
  assert.match(lengthIssue("calc(1px; x)")!, /isn't CSS math/);
  assert.match(lengthIssue("10px; background: url(evil)")!, /can't be used as a size/);
  assert.match(lengthIssue("fluid(10,40,1280,390)")!, /second width must be bigger/);
  let p = createProject("L");
  p = insertNode(p, p.pages[0]!.root.id, createNode("layout.stack", { id: "s", style: { width: "calc(1px; x)" }, responsive: { phone: { padding: "fluid(1,2,900,400)" } } }));
  p = setFluidScale(p, { from: 1300, space: 3 });
  const errs = validateProject(p).filter((i) => i.level === "error").map((i) => `${i.path} ${i.message}`);
  assert.ok(errs.some((m) => m.includes(".style.width") && /CSS math/.test(m)), errs.join("\n"));
  assert.ok(errs.some((m) => m.includes(".responsive.phone.padding")), errs.join("\n"));
  assert.ok(errs.some((m) => /desktop width \(1280px\) must be bigger/.test(m)), errs.join("\n"));
  assert.ok(errs.some((m) => /Fluid spacing keeps 20–100%/.test(m)), errs.join("\n"));
});

test("compiled CSS: fluid uses the theme range, screen is mobile-safe, unsafe raw values never ship", () => {
  const d = declarations({ padding: "fluid(16,48)", width: "50vw", height: "screen", maxWidth: "min(100%, 720px)", minWidth: "10px; color: red", gap: "calc(1px; x)" }, { range: { from: 320, to: 1440 } });
  assert.ok(d.includes("padding:clamp(16px, 6.857px + 2.857vw, 48px)"), d.join("\n"));
  assert.ok(d.includes("width:50vw"));
  assert.deepEqual(d.filter((x) => x.startsWith("height:")), ["height:100vh", "height:100svh"]);
  assert.ok(d.includes("max-width:min(100%, 720px)"));
  assert.ok(!d.some((x) => x.startsWith("min-width") || x.startsWith("gap")), "unsafe values are dropped");
  assert.ok(declarations({ padding: "fluid(16,48,390,1280)" }, { range: { from: 320, to: 1440 } })[0]!.includes("3.596vw"), "a value's own range wins");
});

test("fluid scale: spacing + type tokens grow between the theme's widths; small steps stay fixed", () => {
  let p = createProject("F");
  const plain = themeCss(p.theme);
  assert.match(plain, /--space-10: 128px;/);
  p = setFluidScale(p, { space: 0.6, type: 0.65, from: 360 });
  const css = themeCss(p.theme);
  assert.match(css, /--space-10: clamp\(80px, .*vw, 128px\);/);
  assert.match(css, /--space-2: 8px;/, "8px and below stay fixed");
  assert.match(css, /--font-md: 16px;/, "body text stays fixed");
  assert.match(css, /--font-display: clamp\(/);
  assert.equal(lengthAt("space.10", 360, p.theme), 80);
  assert.equal(lengthAt("space.10", 1280, p.theme), 128);
  assert.equal(lengthAt("fluid(10,40)", 835, p.theme), 25.5);
  p = setFluidScale(p, { space: undefined, type: undefined, from: undefined });
  assert.equal(p.theme.fluid, undefined, "turning everything off clears the setting");
});
