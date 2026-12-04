import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";

// v2.5d esbuild doesn't notice a missing import or a second function with the same name: the bundle builds and the
// server fails at run time. TypeScript does (no Node types here, so only these errors count).
const BAD = ["TS2304", "TS2552", "TS2393", "TS2451", "TS2300", "TS2440"];
test("Connect server: no missing names, no duplicate functions", () => {
  const r = spawnSync(process.execPath, ["/opt/sd-artifact/node_modules/typescript/bin/tsc", "--noEmit", "-p", "tsconfig.connect.json"], { cwd: new URL("..", import.meta.url).pathname, encoding: "utf8", timeout: 240_000 });
  const lines = String(r.stdout).split("\n").filter((l) => BAD.some((c) => l.includes(`error ${c}`)));
  assert.deepEqual(lines, []);
});
