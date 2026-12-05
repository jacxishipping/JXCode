import { test } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { unzipSync, strFromU8 } from "fflate";
import { createProject, type Asset } from "../packages/core/src/index.ts";
import { buildProjectBackup } from "../apps/studio/src/project-backup.ts";

const bundled = await build({ entryPoints: ["apps/studio/src/import/react-import.ts"], bundle: true, write: false, format: "esm", platform: "node", jsx: "automatic", logLevel: "silent" });
const { importReact } = await import(`data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0]!.text).toString("base64")}`) as typeof import("../apps/studio/src/import/react-import.ts");
const asset = (id: string): Asset => ({ id, name: "photo.png", kind: "image", mime: "image/png", size: 2, created: 1 });

test("portable project backups round-trip project data and duplicate asset names without compiling", async () => {
  const project = { ...createProject("Portable backup", "python"), assets: [asset("first"), asset("second")] };
  const bytes = new Map([["first", new Blob([new Uint8Array([1, 2])])], ["second", new Blob([new Uint8Array([3, 4])])]]);
  const backup = await buildProjectBackup(project, async (id) => bytes.get(id));
  assert.deepEqual(backup.missing, []);
  const files = unzipSync(backup.zip);
  assert.deepEqual(JSON.parse(strFromU8(files["builder.project.json"]!)), JSON.parse(JSON.stringify(project)));
  const restored = importReact({ files, name: "Restored", source: "backup.zip" });
  assert.equal(restored.project.name, project.name);
  assert.deepEqual(restored.project.pages, project.pages);
  assert.equal(restored.project.targets.language, "python");
  assert.deepEqual([...restored.assets.find((entry) => entry.ref === "asset:first")!.bytes], [1, 2]);
  assert.deepEqual([...restored.assets.find((entry) => entry.ref === "asset:second")!.bytes], [3, 4]);
});

test("a missing asset does not prevent an emergency backup of project data", async () => {
  const project = { ...createProject("Recoverable"), assets: [asset("missing")] };
  const backup = await buildProjectBackup(project, async () => { throw new Error("IndexedDB blocked"); });
  assert.deepEqual(backup.missing, ["photo.png"]);
  assert.ok(unzipSync(backup.zip)["builder.project.json"]);
});
