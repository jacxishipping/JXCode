import { mkdirSync, rmSync, writeFileSync, copyFileSync, existsSync, unlinkSync } from "node:fs";
import { dirname, join } from "node:path";
import { compileReact } from "./builder/packages/compiler-react/src/index.ts";
import { siteProject } from "./builder/tests/fixtures/site.ts";

const dir = "/home/user/work/out-v08-site";
rmSync(dir, { recursive: true, force: true });
const { files, issues } = compileReact(siteProject(), undefined, {
  variants: { ast_hero: [480, 960, 1600].map((w) => ({ w, path: `/assets/hero-photo-${w}w.webp` })) },
  icons: { 32: "/icons/icon-32.png", 180: "/icons/icon-180.png", 192: "/icons/icon-192.png", 512: "/icons/icon-512.png" },
});
for (const [f, src] of Object.entries(files)) { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), src); }
mkdirSync(join(dir, "src/__shims"), { recursive: true });
for (const s of ["react-shim.d.ts", "env.d.ts"]) copyFileSync(`/home/user/work/builder/tests/shims/${s}`, join(dir, "src/__shims", s));
if (existsSync(join(dir, "src/vite-env.d.ts"))) unlinkSync(join(dir, "src/vite-env.d.ts"));
writeFileSync(join(dir, "tsconfig.check.json"), JSON.stringify({ compilerOptions: { target: "ES2022", lib: ["ES2022", "DOM", "DOM.Iterable"], module: "ESNext", moduleResolution: "bundler", jsx: "react-jsx", strict: true, noEmit: true, skipLibCheck: true, isolatedModules: true, noUnusedLocals: true, noUnusedParameters: true, types: [] }, include: ["src"] }));
console.log("site", Object.keys(files).length, "files ·", issues.filter((i) => i.level === "warning").length, "warnings");
