import { test } from "node:test";
import assert from "node:assert/strict";
import { pushReviewFor } from "../apps/studio/src/git/push-safety.ts";

test("a branch at the last synced commit does not require review", () => {
  assert.equal(pushReviewFor({ head: "abc", lastSha: "abc", existingPaths: [], touchedPaths: [] }), null);
});

test("a first push to an existing branch reviews files it will replace", () => {
  assert.deepEqual(pushReviewFor({ head: "abc", existingPaths: ["src/App.tsx"], touchedPaths: ["src/App.tsx"] }), {
    paths: ["src/App.tsx"], baselineUnknown: true, comparisonUnavailable: false,
  });
});

test("a later push reviews only paths changed remotely and being rewritten", () => {
  assert.deepEqual(pushReviewFor({ head: "def", lastSha: "abc", remoteChangedPaths: ["README.md", "src/App.tsx"], existingPaths: ["src/App.tsx", "src/main.tsx"], touchedPaths: ["src/App.tsx", "src/main.tsx"] }), {
    paths: ["src/App.tsx"], baselineUnknown: false, comparisonUnavailable: false,
  });
});

test("an unrelated remote commit does not block a safe push", () => {
  assert.equal(pushReviewFor({ head: "def", lastSha: "abc", remoteChangedPaths: ["README.md"], existingPaths: ["src/App.tsx"], touchedPaths: ["src/App.tsx"] }), null);
});

test("an unavailable comparison conservatively reviews existing files", () => {
  assert.deepEqual(pushReviewFor({ head: "def", lastSha: "abc", existingPaths: ["src/App.tsx"], touchedPaths: ["src/App.tsx"] }), {
    paths: ["src/App.tsx"], baselineUnknown: false, comparisonUnavailable: true,
  });
});


test("a remote deletion cannot be silently recreated by a push", () => {
  assert.deepEqual(pushReviewFor({ head: "def", lastSha: "abc", remoteChangedPaths: ["src/App.tsx"], existingPaths: [], touchedPaths: ["src/App.tsx"] }), {
    paths: ["src/App.tsx"], baselineUnknown: false, comparisonUnavailable: false,
  });
});

test("an unavailable comparison also reviews files absent from the remote tree", () => {
  assert.deepEqual(pushReviewFor({ head: "def", lastSha: "abc", existingPaths: [], touchedPaths: ["src/App.tsx"] }), {
    paths: ["src/App.tsx"], baselineUnknown: false, comparisonUnavailable: true,
  });
});

test("a first push adding only new files needs no overwrite review", () => {
  assert.equal(pushReviewFor({ head: "abc", existingPaths: [], touchedPaths: ["src/App.tsx"] }), null);
});

test("review paths are unique and sorted", () => {
  assert.deepEqual(pushReviewFor({ head: "def", lastSha: "abc", remoteChangedPaths: ["b", "a"], existingPaths: [], touchedPaths: ["b", "a", "b"] })?.paths, ["a", "b"]);
});
