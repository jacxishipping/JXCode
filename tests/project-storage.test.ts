import { test } from "node:test";
import assert from "node:assert/strict";
import { trySaveProjects } from "../apps/studio/src/project-storage.ts";

test("trySaveProjects writes the serialized project list", () => {
  const values = new Map<string, string>();
  const storage = { setItem: (key: string, value: string) => { values.set(key, value); } };
  const projects = [{ id: "project-1", version: 2 }];

  assert.equal(trySaveProjects(storage, "nb.projects.v1", projects), true);
  assert.deepEqual(JSON.parse(values.get("nb.projects.v1")!), projects);
});

test("trySaveProjects reports storage quota errors", () => {
  const storage = { setItem: () => { throw new Error("quota exceeded"); } };

  assert.equal(trySaveProjects(storage, "nb.projects.v1", []), false);
});
