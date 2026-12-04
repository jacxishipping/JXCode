// v2.0b: score predictions against the test set.
//   node --experimental-strip-types scripts/ai/score.ts ai/data/test.jsonl ai/out/predictions.jsonl
import { readFileSync } from "node:fs";
import { scoreWrenML, summarize, type Score } from "../../packages/ai/src/score.ts";

const [testFile, predFile] = process.argv.slice(2);
const gold = new Map<string, { style: string; source: string; resolved: boolean; target: string }>();
for (const l of readFileSync(testFile!, "utf8").split("\n").filter(Boolean)) { const r = JSON.parse(l); gold.set(r.id, { style: r.style, source: r.source, resolved: r.resolved, target: r.messages[2].content }); }
const groups = new Map<string, Score[]>();
const add = (k: string, s: Score) => groups.set(k, [...(groups.get(k) ?? []), s]);
let missing = 0;
for (const l of readFileSync(predFile!, "utf8").split("\n").filter(Boolean)) {
  const r = JSON.parse(l) as { id: string; prediction: string };
  const g = gold.get(r.id);
  if (!g) { missing++; continue; }
  const s = scoreWrenML(r.prediction, g.target);
  add("all", s); add(`style:${g.style}`, s); add(`source:${g.source.startsWith("section:") ? "unseen sections" : "random trees"}`, s); add(g.resolved ? "plain values" : "theme variables", s);
}
const out = Object.fromEntries([...groups].map(([k, v]) => [k, Object.fromEntries(Object.entries(summarize(v)).map(([a, b]) => [a, Math.round(b * 1000) / 1000]))]));
console.log(JSON.stringify({ ...out, missing }, null, 2));
