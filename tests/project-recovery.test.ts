import { test } from "node:test";
import assert from "node:assert/strict";
import { createProjectRecovery, isRecoveryVersion } from "../apps/studio/src/project-recovery.ts";
import type { VersionRec } from "../apps/studio/src/db.ts";
import type { Project } from "../packages/core/src/index.ts";

const project = (version = 1) => ({ id: "project-1", name: `Work ${version}`, version, pages: [] }) as unknown as Project;
function memoryStorage() {
  const versions = new Map<string, VersionRec>();
  return {
    versions,
    async allVersions() { return [...versions.values()]; },
    async putVersion(record: VersionRec) { versions.set(record.id, structuredClone(record)); return record.id; },
    async deleteVersion(id: string) { versions.delete(id); },
  };
}

test("failed local saves retain the latest project in one durable recovery slot", async () => {
  const storage = memoryStorage();
  const recovery = createProjectRecovery(storage);
  await recovery.backup(project(1));
  await recovery.backup(project(2));
  assert.equal(storage.versions.size, 1);
  const record = [...storage.versions.values()][0]!;
  assert.equal(isRecoveryVersion(record), true);
  assert.deepEqual(record.project, project(2));
  assert.equal(recovery.state.getState().statuses["project-1"], "recovered");
  assert.equal(recovery.state.getState().copies[0]!.projectVersion, 2);
});

test("recovery failures stay visible and later saves can retry", async () => {
  const storage = memoryStorage();
  let unavailable = true;
  const recovery = createProjectRecovery({ ...storage, async putVersion(record) {
    if (unavailable) throw new Error("Storage blocked");
    return storage.putVersion(record);
  } });
  await recovery.backup(project());
  assert.equal(recovery.state.getState().statuses["project-1"], "failed");
  assert.deepEqual(recovery.state.getState().copies[0]!.project, project());
  unavailable = false;
  await recovery.backup(project(2));
  assert.equal(recovery.state.getState().statuses["project-1"], "recovered");
});

test("recovery writes cannot complete out of order and overwrite newer edits", async () => {
  const storage = memoryStorage();
  let release!: () => void;
  let started!: () => void;
  const began = new Promise<void>((resolve) => { started = resolve; });
  const blocked = new Promise<void>((resolve) => { release = resolve; });
  const recovery = createProjectRecovery({ ...storage, async putVersion(record) {
    if (record.projectVersion === 1) { started(); await blocked; }
    return storage.putVersion(record);
  } });
  const first = recovery.backup(project(1));
  await began;
  const second = recovery.backup(project(2));
  release();
  await Promise.all([first, second]);
  assert.equal([...storage.versions.values()][0]!.projectVersion, 2);
  assert.equal(recovery.state.getState().statuses["project-1"], "recovered");
});

test("a successful primary save clears an older in-flight recovery without a stale warning", async () => {
  const storage = memoryStorage();
  let release!: () => void;
  let started!: () => void;
  const began = new Promise<void>((resolve) => { started = resolve; });
  const blocked = new Promise<void>((resolve) => { release = resolve; });
  const recovery = createProjectRecovery({ ...storage, async putVersion(record) { started(); await blocked; return storage.putVersion(record); } });
  const backup = recovery.backup(project(1));
  await began;
  const saved = recovery.saved(project(2));
  release();
  await Promise.all([backup, saved]);
  assert.equal(storage.versions.size, 0);
  assert.equal(recovery.state.getState().statuses["project-1"], undefined);
  assert.equal(recovery.state.getState().copies.length, 0);
});

test("recovery copies are discoverable after reopening the studio", async () => {
  const storage = memoryStorage();
  await createProjectRecovery(storage).backup(project(3));
  const reopened = createProjectRecovery(storage);
  await reopened.load();
  assert.deepEqual(reopened.state.getState().copies[0]!.project, project(3));
});

test("saving an older project does not erase a newer recovery copy", async () => {
  const storage = memoryStorage();
  await createProjectRecovery(storage).backup(project(3));
  const reopened = createProjectRecovery(storage);
  await reopened.load();
  await reopened.saved(project(1));
  assert.equal(reopened.state.getState().copies[0]!.projectVersion, 3);
  assert.equal(storage.versions.size, 1);
});

test("loading old recovery data cannot resurrect an explicitly discarded copy", async () => {
  const storage = memoryStorage();
  await createProjectRecovery(storage).backup(project());
  const existing = [...storage.versions.values()];
  let release!: () => void;
  const blocked = new Promise<void>((resolve) => { release = resolve; });
  const reopened = createProjectRecovery({ ...storage, async allVersions() { await blocked; return existing; } });
  const loading = reopened.load();
  await reopened.discard("project-1");
  release();
  await loading;
  assert.equal(reopened.state.getState().copies.length, 0);
});

test("new pending edits no longer claim that the latest copy is recovered", async () => {
  const recovery = createProjectRecovery(memoryStorage());
  await recovery.backup(project());
  recovery.pending("project-1");
  assert.equal(recovery.state.getState().statuses["project-1"], "recovering");
});


test("saving older content does not hide a newer recovery that is only in memory", async () => {
  const storage = memoryStorage();
  const recovery = createProjectRecovery({ ...storage, async putVersion() { throw new Error("Storage blocked"); } });
  await recovery.backup(project(3));
  await recovery.saved(project(1));
  assert.equal(recovery.state.getState().statuses["project-1"], "failed");
  assert.equal(recovery.state.getState().copies[0]!.projectVersion, 3);
});

test("an ordinary save during startup cannot hide a newer recovery still being read", async () => {
  const storage = memoryStorage();
  await createProjectRecovery(storage).backup(project(3));
  let release!: () => void;
  const blocked = new Promise<void>((resolve) => { release = resolve; });
  const reopened = createProjectRecovery({ ...storage, async allVersions() { await blocked; return [...storage.versions.values()]; } });
  const loading = reopened.load();
  await reopened.saved(project(1));
  release();
  await loading;
  assert.equal(reopened.state.getState().copies[0]!.projectVersion, 3);
});

for (const cleanup of ["saved", "discard"] as const) {
  for (const rejectNewWrite of [false, true]) {
    test(`${cleanup} cleanup cannot remove a newer ${rejectNewWrite ? "in-memory" : "durable"} recovery copy`, async () => {
      const storage = memoryStorage();
      let release!: () => void;
      let started!: () => void;
      const began = new Promise<void>((resolve) => { started = resolve; });
      const blocked = new Promise<void>((resolve) => { release = resolve; });
      const recovery = createProjectRecovery({ ...storage,
        async putVersion(record) {
          if (rejectNewWrite && record.projectVersion === 2) throw new Error("Storage full");
          return storage.putVersion(record);
        },
        async deleteVersion(id) { started(); await blocked; return storage.deleteVersion(id); },
      });
      await recovery.backup(project(1));
      const cleaning = cleanup === "saved" ? recovery.saved(project(1)) : recovery.discard("project-1");
      await began;
      const backingUp = recovery.backup(project(2));
      release();
      await Promise.all([cleaning, backingUp]);
      assert.deepEqual(recovery.state.getState().copies[0]?.project, project(2));
      assert.equal(recovery.state.getState().statuses["project-1"], rejectNewWrite ? "failed" : "recovered");
      await recovery.load();
      assert.deepEqual(recovery.state.getState().copies[0]?.project, project(2));
      if (!rejectNewWrite) {
        const reopened = createProjectRecovery(storage);
        await reopened.load();
        assert.deepEqual(reopened.state.getState().copies[0]?.project, project(2));
      }
    });
  }
}

test("a failed discard does not strand an in-flight backup in the recovering state", async () => {
  const storage = memoryStorage();
  let release!: () => void;
  let started!: () => void;
  const began = new Promise<void>((resolve) => { started = resolve; });
  const blocked = new Promise<void>((resolve) => { release = resolve; });
  const recovery = createProjectRecovery({ ...storage,
    async putVersion(record) { started(); await blocked; return storage.putVersion(record); },
    async deleteVersion() { throw new Error("Storage unavailable"); },
  });
  const backingUp = recovery.backup(project(1));
  await began;
  const discarding = recovery.discard("project-1");
  release();
  await backingUp;
  assert.equal(await discarding, false);
  assert.deepEqual(recovery.state.getState().copies[0]?.project, project(1));
  assert.equal(recovery.state.getState().statuses["project-1"], "recovered");
});
