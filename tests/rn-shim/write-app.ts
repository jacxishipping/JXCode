// Writes a compiled phone app to disk + type-checks it against the React Native stubs.
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { spawnSync } from "node:child_process";
export function writeApp(files: Record<string, string>, dir: string) {
  rmSync(dir, { recursive: true, force: true });
  for (const [f, c] of Object.entries(files)) { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), c); }
}
export function typecheck(dir: string): { ok: boolean; out: string } {
  const shims = new URL("../shims/", import.meta.url).pathname;
  writeFileSync(join(dir, "tsconfig.check.json"), JSON.stringify({ compilerOptions: { target: "ES2022", lib: ["ES2022"], module: "ESNext", moduleResolution: "Bundler", jsx: "react-jsx", strict: true, noEmit: true, skipLibCheck: true, types: [] }, include: ["app/**/*.tsx", "src/**/*.ts", "src/**/*.tsx", `${shims}react-shim.d.ts`, `${shims}rn-shim.d.ts`, `${shims}supabase.d.ts`, `${shims}firebase.d.ts`] }));
  const r = spawnSync(process.execPath, ["/opt/sd-artifact/node_modules/typescript/bin/tsc", "-p", join(dir, "tsconfig.check.json")], { encoding: "utf8" });
  return { ok: r.status === 0, out: (r.stdout ?? "") + (r.stderr ?? "") };
}
