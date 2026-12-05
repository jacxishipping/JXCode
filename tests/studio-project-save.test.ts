import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { writeFile, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { randomUUID } from "node:crypto";
import { setImmediate } from "node:timers/promises";
import { createProject } from "../packages/core/src/index.ts";
import type { VersionRec } from "../apps/studio/src/db.ts";

const bundled = await build({
  stdin: { contents: 'export * from "./apps/studio/src/state.ts"; export { projectRecovery } from "./apps/studio/src/project-recovery.ts"; export { saveVersion } from "./apps/studio/src/versions.ts"; export { gcAssetBlobs } from "./apps/studio/src/assets.ts";', resolveDir: process.cwd() },
  bundle: true, write: false, platform: "node", format: "esm", jsx: "automatic", logLevel: "silent",
  plugins: [{ name: "isolated-project-storage", setup(builder) {
    builder.onResolve({ filter: /account\/libraries\.ts$/ }, () => ({ path: "libraries", namespace: "test" }));
    builder.onResolve({ filter: /runtime\/logic\.tsx$/ }, () => ({ path: "logic", namespace: "test" }));
    builder.onResolve({ filter: /^\.\/db\.ts$/ }, () => ({ path: "db", namespace: "test" }));
    builder.onLoad({ filter: /.*/, namespace: "test" }, ({ path }) => ({ contents: path === "logic" ? 'export const AB = {};' : path === "libraries"
      ? 'export const canPublish=()=>false, cloudSignedIn=()=>false, onLibraryItems=()=>{}, publishItem=async()=>{}, pullFiles=async()=>{}, syncLibraries=async()=>{}, targetLib=()=>null, unpublishItem=async()=>{}, useLibs={getState:()=>({libs:[]})};'
      : 'export const allVersions=async()=>[...globalThis.__saveTestDb.versions.values()]; export const listVersions=async(id)=>(await allVersions()).filter(record=>record.projectId===id).sort((first,second)=>second.created-first.created); export const putVersion=async(record)=>{if(globalThis.__saveTestDb.blocked)throw Error("Blocked");globalThis.__saveTestDb.versions.set(record.id,structuredClone(record));return record.id;}; export const deleteVersion=async(id)=>{globalThis.__saveTestDb.versions.delete(id);}; export const blobKeys=async()=>[...globalThis.__saveTestDb.blobs.keys()]; export const deleteBlob=async(id)=>{globalThis.__saveTestDb.blobs.delete(id);}; export const getBlob=async(id)=>globalThis.__saveTestDb.blobs.get(id); export const putBlob=async(id,blob)=>{globalThis.__saveTestDb.blobs.set(id,blob);};' }));
  } }],
});

type StudioModule = typeof import("../apps/studio/src/state.ts") & typeof import("../apps/studio/src/project-recovery.ts") & typeof import("../apps/studio/src/versions.ts") & typeof import("../apps/studio/src/assets.ts");
async function studioFixture(context: TestContext) {
  const storage = new Map<string, string>();
  const database = { versions: new Map<string, VersionRec>(), blobs: new Map<string, Blob>(), blocked: false };
  const controls = { blocked: false };
  const events = new Map<string, (event: { preventDefault(): void; returnValue?: string }) => void>();
  const descriptors = new Map<string, PropertyDescriptor | undefined>();
  const install = (key: string, value: unknown) => {
    descriptors.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  };
  install("__saveTestDb", database);
  install("localStorage", { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => { if (controls.blocked && key === "nb.projects.v1") throw new Error("Quota exceeded"); storage.set(key, value); } });
  install("window", { innerWidth: 1280, addEventListener: (name: string, listener: (event: { preventDefault(): void; returnValue?: string }) => void) => events.set(name, listener) });
  context.after(() => { for (const [key, descriptor] of descriptors) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else Reflect.deleteProperty(globalThis, key); } });
  const filename = join(tmpdir(), `jxcode-save-test-${randomUUID()}.mjs`);
  await writeFile(filename, bundled.outputFiles[0]!.text);
  let studio: StudioModule;
  try { studio = await import(pathToFileURL(filename).href); } finally { await unlink(filename); }
  return { studio, storage, database, controls, events };
}

const settle = async () => { await setImmediate(); await setImmediate(); };

test("successful local saves notify sync hooks only after the project is durable", async (context) => {
  const { studio } = await studioFixture(context);
  const project = createProject("Saved");
  let notified = false;
  studio.onProjectSaved.add((saved) => { assert.deepEqual(studio.localProject(saved.id), JSON.parse(JSON.stringify(project))); notified = true; });
  studio.persistProject(project);
  studio.flushProject();
  await settle();
  assert.equal(notified, true);
});

test("failed local saves back up actual pending edits and never schedule stale cloud sync", async (context) => {
  const { studio, controls, database } = await studioFixture(context);
  controls.blocked = true;
  const project = createProject("Not in localStorage");
  let notified = false;
  studio.onProjectSaved.add(() => { notified = true; });
  studio.persistProject(project);
  studio.flushProject();
  await settle();
  assert.equal(notified, false);
  assert.equal(studio.localProject(project.id), undefined);
  assert.equal(studio.projectRecovery.state.getState().statuses[project.id], "recovered");
  assert.deepEqual(database.versions.get(`recovery:${project.id}`)!.project, project);
});

test("switching projects flushes the previous project's debounce instead of dropping edits", async (context) => {
  const { studio } = await studioFixture(context);
  const first = createProject("First");
  const second = createProject("Second");
  studio.useStudio.getState().open(first);
  studio.useStudio.getState().open(second);
  studio.flushProject();
  await settle();
  assert.equal(studio.localProject(first.id)?.name, "First");
  assert.equal(studio.localProject(second.id)?.name, "Second");
});

test("cloud downloads also retain a recovery when primary storage fails", async (context) => {
  const { studio, controls } = await studioFixture(context);
  controls.blocked = true;
  const project = createProject("Downloaded");
  studio.storeLocalProject(project, Date.now());
  await settle();
  assert.equal(studio.projectRecovery.state.getState().statuses[project.id], "recovered");
});

test("leaving the page is guarded while recovery is pending or unavailable", async (context) => {
  const { studio, controls, database, events } = await studioFixture(context);
  controls.blocked = true;
  database.blocked = true;
  const project = createProject("Unsaved");
  studio.persistProject(project);
  let prevented = false;
  const event = { preventDefault() { prevented = true; }, returnValue: undefined as string | undefined };
  events.get("beforeunload")!(event);
  assert.equal(prevented, true);
  assert.equal(event.returnValue, "");
  await settle();
  assert.equal(studio.projectRecovery.state.getState().statuses[project.id], "failed");
  prevented = false;
  events.get("beforeunload")!(event);
  assert.equal(prevented, true);
});

test("automatic version rotation never prunes the dedicated recovery copy", async (context) => {
  const { studio, database } = await studioFixture(context);
  const project = createProject("Versioned");
  await studio.projectRecovery.backup(project);
  const recovery = database.versions.get(`recovery:${project.id}`)!;
  recovery.created = 0;
  for (let index = 0; index < 35; index++) database.versions.set(`auto-${index}`, { ...recovery, id: `auto-${index}`, created: index + 1 });
  await studio.saveVersion(project);
  assert.ok(database.versions.has(recovery.id));
  assert.equal([...database.versions.values()].filter((record) => record.id.startsWith("auto-") || record.id.startsWith("ver_")).length, 30);
});


test("asset cleanup preserves uploads referenced by recovery copies that are only in memory", async (context) => {
  const { studio, database } = await studioFixture(context);
  const project = { ...createProject("Unsaved uploads"), assets: [{ id: "keep", name: "photo.png", kind: "image" as const, mime: "image/png", size: 1, created: 1 }] };
  database.blobs.set("keep", new Blob(["image"]));
  database.blobs.set("orphan", new Blob(["unused"]));
  database.blocked = true;
  await studio.projectRecovery.backup(project);
  assert.equal(await studio.gcAssetBlobs([]), 1);
  assert.equal(database.blobs.has("keep"), true);
  assert.equal(database.blobs.has("orphan"), false);
});
