// v1.1s JavaScript (React) export: the type stripper matches esbuild's TypeScript output on every file Wren
// generates (all fixtures + the runtime), refuses what can't be erased, and toJavaScript makes a project with no
// TypeScript left whose server functions resolve on plain Node.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { compileReact } from "../packages/compiler-react/src/index.ts";
import { RUNTIME_SOURCES, SERVER_SOURCES } from "../packages/compiler-react/src/runtime-sources.ts";
import { stripTypes, StripError } from "../packages/compiler-react/src/strip-types.ts";
import { toJavaScript } from "../packages/compiler-react/src/js-export.ts";
import { LEGACY_FIXTURES, buildFixture } from "./fixtures/legacy-templates.ts";
import { shopProject } from "./fixtures/v10c.ts";
import { connectProject } from "./fixtures/v10a.ts";
import { bothWaysProject } from "./fixtures/v10b2.ts";
import { parityProject } from "./fixtures/v09b.ts";
import { membersProject } from "./fixtures/members.ts";
import { pushProject, deviceProject, offlineProject } from "./fixtures/v11k.ts";
import type { Project } from "../packages/core/src/index.ts";
const require = createRequire("/opt/sd-artifact/node_modules/");
const esbuild = require("esbuild");

const ts = (p: Project) => { p.targets = { ...p.targets, language: "typescript", mobile: null }; return p; };
const projects = (): [string, Project][] => [
  ...Object.keys(LEGACY_FIXTURES).map((id) => [id, ts(buildFixture(id))] as [string, Project]),
  ["shop", ts(shopProject().project)], ["connect", ts(connectProject())], ["mcp", ts(bothWaysProject())], ["parity", ts(parityProject())],
  ["members", ts(membersProject())], ["push", ts(pushProject("typescript"))], ["device", ts(deviceProject("typescript"))], ["offline", ts(offlineProject("typescript"))],
];
const squash = (s: string) => s.split("\n").filter((l) => !/^import\s*(\{\s*\}\s*from\s*)?["'][^"']+["'];$/.test(l.trim())).join("\n").replace(/\s+/g, " ");
const same = (src: string, tsx: boolean) => {
  const want = esbuild.transformSync(src, { loader: tsx ? "tsx" : "ts", jsx: "preserve", tsconfigRaw: { compilerOptions: { verbatimModuleSyntax: true } } }).code;
  const got = esbuild.transformSync(stripTypes(src, { jsx: tsx }), { loader: tsx ? "jsx" : "js", jsx: "preserve" }).code;
  return squash(want) === squash(got);
};

test("stripper = esbuild on the runtime + every generated file of every fixture", () => {
  const seen = new Set<string>();
  const wrong: string[] = [];
  for (const [k, v] of Object.entries({ ...RUNTIME_SOURCES, ...SERVER_SOURCES })) { seen.add(v); if (!same(v, k.endsWith(".tsx"))) wrong.push(`runtime ${k}`); }
  for (const [name, p] of projects()) {
    for (const [k, v] of Object.entries(compileReact(p).files)) {
      if (!/\.tsx?$/.test(k) || seen.has(v)) continue;
      seen.add(v);
      if (!same(v, k.endsWith(".tsx"))) wrong.push(`${name} ${k}`);
    }
  }
  assert.ok(seen.size > 150, `checked ${seen.size} files`);
  assert.deepEqual(wrong, []);
});

test("stripper: the tricky bits", () => {
  const cases: [string, string, boolean?][] = [
    ["const a: Map<string, Array<number>> = new Map<string, Array<number>>();", "const a = new Map();"],
    ["function f<T extends { id: string }>(x: T, y?: number): x is T { return !!x!; }", "function f(x, y) { return !!x; }"],
    ["const g = <T,>(v: T): T => v;", "const g = (v) => v;", true],
    ["let x = y as unknown as string; const z = { a: 1 } satisfies Rec;", "let x = y; const z = { a: 1 };"],
    ["a < b && c > (d);", "a < b && c > (d);"],
    ["class A<T> extends B<T> implements C, D<E> { private x?: number = 1; static readonly y: T; declare z: string; constructor(v: number) { super(); } m(): void {} }", "class A extends B { x = 1; static y; constructor(v) { super(); } m() {} }"],
    ["import { a, type B, c } from 'm'; import type { D } from 'n'; export type { E }; export interface F { x: 1 }", "import { a, c } from 'm';"],
    ["const s = `a${(x as number) + 1}b`; const el = <Foo<T> bar={(e: E) => e} />;", "const s = `a${(x) + 1}b`; const el = <Foo bar={(e) => e} />;", true],
    ["type U = A | B;\nconst t: [a: string, b?: number] = ['', 1];", "const t = ['', 1];"],
    ["for (const k of list as string[]) if (k in obj) {}", "for (const k of list) if (k in obj) {}"],
  ];
  for (const [src, want, tsx] of cases) assert.equal(squash(stripTypes(src, { jsx: !!tsx })).trim(), squash(want).trim(), src);
  for (const bad of ["enum E { A }", "namespace N { }", "class A { constructor(private x: number) {} }", "@dec class A {}"]) {
    assert.throws(() => stripTypes(bad, { jsx: false }), StripError, bad);
  }
  assert.throws(() => stripTypes("const x = <number>y;", { jsx: false }), /casts/);
});

test("toJavaScript: no TypeScript left, configs follow, server functions resolve on Node", async () => {
  const { files, notes } = toJavaScript(compileReact(shopProject().project).files);
  const keys = Object.keys(files);
  assert.deepEqual(notes, []);
  assert.ok(!keys.some((k) => /\.tsx?$/.test(k)), keys.filter((k) => /\.tsx?$/.test(k)).join(" "));
  assert.ok(keys.includes("src/main.jsx") && keys.includes("src/App.jsx") && keys.includes("vite.config.js") && keys.includes("jsconfig.json") && !keys.includes("tsconfig.json"));
  assert.match(files["index.html"]!, /src="\/src\/main\.jsx"/);
  const pkg = JSON.parse(files["package.json"]!);
  assert.ok(!/tsc/.test(pkg.scripts.build), pkg.scripts.build);
  assert.ok(!pkg.devDependencies?.typescript && !Object.keys(pkg.devDependencies ?? {}).some((d) => d.startsWith("@types/")));
  assert.match(files["api/checkout.js"]!, /from "\.\/_checkout\.js"/);
  assert.match(files["api/_checkout.js"]!, /from "\.\.\/src\/runtime\/commerce\.js"/);
  assert.ok(!/\binterface\s+\w+\s*\{|import type|: (string|number|boolean)\b[^,)]*[=;,)]/.test(files["src/runtime/commerce.js"]!.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, "").replace(/"[^"\n]*"|'[^'\n]*'|`[^`]*`/g, '""').replace(/\?[^:?\n]*:/g, "")), "no type syntax left");
  // Every server function bundles for Node with no unresolved import (packages stay external).
  const dir = "/tmp/wren-js-v11s"; rmSync(dir, { recursive: true, force: true });
  for (const [k, v] of Object.entries(files)) { mkdirSync(dirname(join(dir, k)), { recursive: true }); writeFileSync(join(dir, k), v); }
  const fns = keys.filter((k) => /^(api|netlify\/functions)\/.*\.js$/.test(k) && !/\/_/.test(k));
  assert.ok(fns.length >= 4, fns.join(" "));
  const r = await esbuild.build({ entryPoints: fns.map((f) => join(dir, f)), bundle: true, platform: "node", format: "esm", packages: "external", write: false, outdir: "/tmp/wren-js-v11s-out", logLevel: "silent", resolveExtensions: [".js", ".json"] });
  assert.equal(r.errors.length, 0);
});

test("blocks never pass a prop their component doesn't take (it would land on the DOM)", async () => {
  const { BLOCK_TEMPLATES } = await import("../packages/compiler-react/src/blocks.ts");
  const { coreRegistry } = await import("../packages/core/src/registry.ts");
  const consumedElsewhere: Record<string, string[]> = { "block.navbar": ["accountRoute"] };
  for (const [type, tpl] of Object.entries(BLOCK_TEMPLATES) as [string, { source: string }][]) {
    const m = /export function \w+\(\{([^}]*(?:\{[^}]*\}[^}]*)*)\}/.exec(tpl.source)!;
    const names = m[1]!.split(",").map((s) => s.trim().split(/[=:\s]/)[0]).filter(Boolean);
    const missing = Object.keys(coreRegistry.get(type)!.props).filter((p) => !names.includes(p) && !(consumedElsewhere[type] ?? []).includes(p));
    assert.deepEqual(missing, [], type);
  }
  const p = buildFixture(Object.keys(LEGACY_FIXTURES)[0]!);
  for (const [k, v] of Object.entries(compileReact(ts(p)).files)) if (k.startsWith("src/pages/")) assert.ok(!/<Navbar[^>]*accountRoute=/.test(v), k);
});
