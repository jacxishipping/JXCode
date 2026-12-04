// v2.5h: write the round-two React → WrenML set (component libraries, whole pages, whole files).
//   node --experimental-strip-types scripts/ai/build-dataset.ts --out ai/data --per-section 240 --random 6000
// Files: train.jsonl / val.jsonl / test.jsonl (chat "messages" records), stats.json.
import { mkdirSync, writeFileSync, createWriteStream } from "node:fs";
import { generateR2 } from "../../packages/ai/src/dataset.ts";
import { THEME_PRESETS } from "../../apps/studio/src/themes.ts";

const arg = (k: string, d: string) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1]! : d; };
const out = arg("out", "ai/data"), perSection = Number(arg("per-section", "240")), random = Number(arg("random", "6000")), seed = Number(arg("seed", "2")), pages = Number(arg("pages", "2400"));
const maxChars = Number(arg("max-chars", "24000"));
mkdirSync(out, { recursive: true });
const files = { train: createWriteStream(`${out}/train.jsonl`), val: createWriteStream(`${out}/val.jsonl`), test: createWriteStream(`${out}/test.jsonl`) };
const stats = { train: 0, val: 0, test: 0, skippedLong: 0, styles: {} as Record<string, number>, sources: {} as Record<string, number>, chars: 0 };
const t0 = Date.now();
for (const s of generateR2({ perSection, random, pages, seed, themes: THEME_PRESETS })) {
  const len = s.messages.reduce((a, m) => a + m.content.length, 0);
  if (len > maxChars) { stats.skippedLong++; continue; }
  files[s.split].write(JSON.stringify({ id: s.id, source: s.source, style: s.style, resolved: s.resolved, messages: s.messages }) + "\n");
  stats[s.split]++; stats.chars += len;
  stats.styles[s.style] = (stats.styles[s.style] ?? 0) + 1;
  const src = s.source.split(":")[0]!; stats.sources[src] = (stats.sources[src] ?? 0) + 1;
  if ((stats.train + stats.val + stats.test) % 2000 === 0) console.error(`${stats.train + stats.val + stats.test} samples, ${Math.round((Date.now() - t0) / 1000)}s`);
}
await Promise.all(Object.values(files).map((f) => new Promise((r) => f.end(r))));
const total = stats.train + stats.val + stats.test;
writeFileSync(`${out}/stats.json`, JSON.stringify({ ...stats, approxTokens: Math.round(stats.chars / 3.4), perSection, random, pages, seed, avgChars: Math.round(stats.chars / Math.max(1, total)) }, null, 2));
console.log(JSON.stringify({ ...stats, total }));
