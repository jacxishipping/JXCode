import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { compileReact } from "../packages/compiler-react/src/index.ts";

const [, , input, outDir] = process.argv;
if (!input || !outDir) { console.error("usage: node scripts/compile.ts <project.json> <outDir>"); process.exit(1); }
const project = JSON.parse(readFileSync(input, "utf8"));
const { files, issues } = compileReact(project);
rmSync(outDir, { recursive: true, force: true });
for (const [path, content] of Object.entries(files)) {
  const full = join(outDir, path);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, content);
}
console.log(`wrote ${Object.keys(files).length} files to ${outDir}`);
for (const i of issues) console.log(`  [${i.level}] ${i.path}: ${i.message}`);
