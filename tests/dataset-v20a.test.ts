import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { generate, HOLDOUT } from "../packages/ai/src/dataset.ts";
import { parseNodes } from "../packages/ai/src/wrenml.ts";
import { scoreWrenML } from "../packages/ai/src/score.ts";
import { THEME_PRESETS } from "../apps/studio/src/themes.ts";
const esbuild = createRequire("/opt/sd-artifact/node_modules/")("esbuild");

const samples = [...generate({ perSection: 3, random: 30, themes: THEME_PRESETS })];

test("every section yields samples in all four code styles", () => {
  assert.ok(samples.length > 150, String(samples.length));
  const styles = new Set(samples.map((s) => s.style));
  assert.deepEqual([...styles].sort(), ["inline", "renamed", "tailwind", "wren"]);
  assert.ok(samples.some((s) => s.split === "test" && HOLDOUT.has(s.source.slice(8))), "held-out sections only in test");
  assert.ok(!samples.some((s) => s.split !== "test" && HOLDOUT.has(s.source.slice(8))));
});

test("every answer parses and scores 1 against itself", () => {
  for (const s of samples) {
    const gold = s.messages[2]!.content;
    assert.equal(parseNodes(gold).length, 1, s.id);
    assert.equal(scoreWrenML(gold, gold).score, 1, s.id);
  }
});

test("every input is valid JSX", () => {
  for (const s of samples) {
    const jsx = /```tsx\n([\s\S]*?)\n```/.exec(s.messages[1]!.content)![1]!;
    assert.doesNotThrow(() => esbuild.transformSync(`const X = () => (<>\n${jsx}\n</>);`, { loader: "tsx" }), `${s.id} ${s.style}`);
  }
});

test("scorer tells better from worse", () => {
  const gold = 'stack .gap=space.4\n  heading text="Hi" level="2"\n  text text="Body"';
  const close = 'stack .gap=space.4\n  heading text="Hi" level="2"\n  text text="Other"';
  const far = 'grid\n  button label="x"';
  const a = scoreWrenML(close, gold), b = scoreWrenML(far, gold), c = scoreWrenML("stack\n      oops", gold);
  assert.ok(a.score > b.score && b.score > c.score, JSON.stringify([a, b, c]));
  assert.equal(c.parse, false);
  assert.equal(scoreWrenML("```wrenml\n" + gold + "\n```", gold).exact, true, "code fences are fine");
});

// v2.5e round two's data: every answer passes Wren's own validator (round one had grids with a "columns" prop and
// sign-in blocks scored without sign-in), and links carry destinations (round one had none, so the model left them out).
test("round two: answers are valid, links have destinations, grids change on phones", () => {
  let invalid = 0, links = 0, dest = 0, phoneGrids = 0;
  for (const s of samples) {
    const g = s.messages[2]!.content;
    if (!scoreWrenML(g, g).valid) invalid++;
    for (const ln of g.split("\n")) if (/^\s*link\b/.test(ln)) { links++; if (/ (to|href)=/.test(ln)) dest++; }
    if (/^\s*grid\b.*"phone":\{"columns"/m.test(g)) phoneGrids++;
  }
  assert.equal(invalid, 0);
  assert.ok(links > 20 && dest / links > 0.6, `${dest}/${links} links with a destination`);
  assert.ok(phoneGrids > 0, "some grids change columns on phones");
  assert.ok(!samples.some((s) => /^\s*grid\b[^\n]* columns=/m.test(s.messages[2]!.content)), "columns is a style (.columns), never a prop");
});
