import { mkdirSync, rmSync, writeFileSync, copyFileSync, existsSync, unlinkSync } from "node:fs";
import { dirname, join } from "node:path";
import { compileReact } from "./builder/packages/compiler-react/src/index.ts";
import { kineticProject } from "./builder/tests/fixtures/v09a.ts";

const dir = "/home/user/work/out-v09a-kinetic";
rmSync(dir, { recursive: true, force: true });
const { files, issues } = compileReact(kineticProject(), undefined, { today: "2026-11-05" });
for (const [f, src] of Object.entries(files)) { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), src); }
mkdirSync(join(dir, "src/__shims"), { recursive: true });
for (const s of ["react-shim.d.ts", "env.d.ts", "players.d.ts"]) copyFileSync(`/home/user/work/builder/tests/shims/${s}`, join(dir, "src/__shims", s));
if (existsSync(join(dir, "src/vite-env.d.ts"))) unlinkSync(join(dir, "src/vite-env.d.ts"));
writeFileSync(join(dir, "tsconfig.check.json"), JSON.stringify({ compilerOptions: { target: "ES2022", lib: ["ES2022", "DOM", "DOM.Iterable"], module: "ESNext", moduleResolution: "bundler", jsx: "react-jsx", strict: true, noEmit: true, skipLibCheck: true, isolatedModules: true, noUnusedLocals: true, noUnusedParameters: true, types: [] }, include: ["src"] }));
console.log("kinetic", Object.keys(files).length, "files ·", issues.filter((i) => i.level === "warning").length, "warnings ·", issues.filter((i) => i.level === "error").length, "errors");
