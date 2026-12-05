import { test } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { writeFile, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { randomUUID } from "node:crypto";
import type { GitAuth } from "../apps/studio/src/git/github.ts";
import type { GitSync } from "../packages/core/src/index.ts";
import type { TestContext } from "node:test";

const bundled = await build({
  stdin: { contents: 'export { push, remoteState } from "./apps/studio/src/git/github.ts"; export { pushNow } from "./apps/studio/src/panels/GitSettings.tsx";', resolveDir: process.cwd() }, bundle: true, write: false, format: "esm", platform: "node", jsx: "automatic", logLevel: "silent",
  plugins: [{ name: "isolated-connect-config", setup(builder) {
    builder.onResolve({ filter: /agents\/agents\.ts$/ }, () => ({ path: "connect-config", namespace: "test" }));
    builder.onResolve({ filter: /^\.\.\/state\.ts$/ }, () => ({ path: "studio", namespace: "test" }));
    builder.onResolve({ filter: /^\.\.\/export\.ts$/ }, () => ({ path: "export", namespace: "test" }));
    builder.onResolve({ filter: /^\.\.\/versions\.ts$/ }, () => ({ path: "versions", namespace: "test" }));
    builder.onResolve({ filter: /integrations\/vault\.ts$/ }, () => ({ path: "vault", namespace: "test" }));
    builder.onLoad({ filter: /.*/, namespace: "test" }, ({ path }) => ({ resolveDir: process.cwd(), contents: path === "studio"
      ? 'export const useStudio = { getState: () => globalThis.__gitTestStudio };'
      : path === "export" ? 'import {zipSync,strToU8} from "fflate"; export const buildExport = async () => ({slug:"fixture",zip:zipSync({"fixture/src/App.tsx":strToU8("local code")})});'
      : path === "versions" ? 'export const saveVersion = async () => ({});'
      : path === "vault" ? 'export const vaultGet = async () => ({WREN_KEY:"test-key",CONNECT_URL:"https://connect.invalid"}); export const vaultSet = async () => {};'
      : 'export const loadServer = () => ({ url: "https://connect.invalid" });' }));
  } }],
});
const filename = join(tmpdir(), `jxcode-git-test-${randomUUID()}.mjs`);
await writeFile(filename, bundled.outputFiles[0]!.text);
let github: typeof import("../apps/studio/src/git/github.ts") & typeof import("../apps/studio/src/panels/GitSettings.tsx");
try { github = await import(pathToFileURL(filename).href); } finally { await unlink(filename); }
const { push, remoteState, pushNow } = github;
const auth: GitAuth = { key: "test-key", url: "https://connect.invalid" };
const git: GitSync = { provider: "github", owner: "owner", repo: "project", branch: "main", lastSha: "previous" };
const text = new TextEncoder();
interface Request { method: string; url: string; body?: string }
interface Fixture {
  paths?: string[];
  changed?: { filename: string; previous_filename?: string }[];
  comparisonStatus?: string;
  comparisonError?: boolean;
  truncated?: boolean;
  manifest?: string[];
}
function mockGitHub(context: TestContext, fixture: Fixture = {}) {
  const requests: Request[] = [];
  context.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.equal(url, "https://connect.invalid/vault/call");
    const request = JSON.parse(String(init.body)) as Request;
    requests.push(request);
    const path = new URL(request.url).pathname;
    let reply: unknown;
    let status = 200;
    if (request.method === "GET" && path.endsWith("/git/ref/heads/preview")) { reply = { message: "Not Found" }; status = 404; }
    else if (request.method === "GET" && path.endsWith("/repos/owner/project")) reply = { default_branch: "main" };
    else if (request.method === "GET" && path.endsWith("/git/ref/heads/main")) reply = { object: { sha: "remote" } };
    else if (request.method === "GET" && path.includes("/compare/")) {
      reply = fixture.comparisonError ? { message: "Compare unavailable" } : { status: fixture.comparisonStatus ?? "ahead", files: fixture.changed ?? [{ filename: "src/App.tsx" }] };
      if (fixture.comparisonError) status = 503;
    } else if (request.method === "GET" && path.endsWith("/git/commits/remote")) reply = { sha: "remote", tree: { sha: "base-tree" } };
    else if (request.method === "GET" && path.endsWith("/git/trees/base-tree")) reply = {
      sha: "base-tree", truncated: fixture.truncated,
      tree: [...(fixture.paths ?? ["src/App.tsx"]).map((entry) => ({ path: entry, type: "blob", mode: "100644", sha: `old-${entry}` })),
        ...(fixture.manifest ? [{ path: ".wren/manifest.json", type: "blob", mode: "100644", sha: "manifest" }] : [])],
    };
    else if (request.method === "GET" && path.endsWith("/git/blobs/manifest")) reply = { files: fixture.manifest };
    else if (request.method === "POST" && path.endsWith("/git/blobs")) reply = { sha: "new-blob" };
    else if (request.method === "POST" && path.endsWith("/git/trees")) reply = { sha: "new-tree" };
    else if (request.method === "POST" && path.endsWith("/git/commits")) reply = { sha: "new-commit" };
    else if (request.method === "POST" && path.endsWith("/git/refs")) reply = { object: { sha: "new-commit" } };
    else if (request.method === "PATCH" && path.endsWith("/git/refs/heads/main")) reply = { object: { sha: "new-commit" } };
    else throw new Error(`Unexpected request: ${request.method} ${path}`);
    return new Response(JSON.stringify(reply), { status });
  });
  return { requests, writes: () => requests.filter((request) => request.method !== "GET") };
}

const files = { "src/App.tsx": text.encode("export default 'local';") };

test("first push protects files already on the branch without an explicit approval", async (context) => {
  const remote = mockGitHub(context);
  await assert.rejects(push(auth, { ...git, lastSha: undefined }, files, "Update"), { status: 409 });
  assert.equal(remote.writes().length, 0);
});

test("declining a conflicting push makes no tree, commit, ref or binary uploads", async (context) => {
  const remote = mockGitHub(context);
  let reviewed = false;
  await assert.rejects(push(auth, git, { ...files, "public/photo.png": new Uint8Array([0, 255]) }, "Update", undefined, () => { reviewed = true; return false; }), { status: 409 });
  assert.equal(reviewed, true);
  assert.equal(remote.writes().length, 0);
});

test("approving a conflict uploads binaries only after review and never force-pushes", async (context) => {
  const remote = mockGitHub(context);
  const result = await push(auth, git, { ...files, "public/photo.png": new Uint8Array([0, 255]) }, "Update", undefined, async (review) => {
    assert.equal(remote.writes().length, 0);
    assert.deepEqual(review.paths, ["src/App.tsx"]);
    return true;
  });
  assert.equal(result.sha, "new-commit");
  assert.deepEqual(result.overwrote, ["src/App.tsx"]);
  assert.ok(remote.writes()[0]!.url.endsWith("/git/blobs"));
  assert.deepEqual(JSON.parse(remote.writes().at(-1)!.body!), { sha: "new-commit", force: false });
  const commit = remote.writes().find((request) => request.url.endsWith("/git/commits"))!;
  assert.deepEqual(JSON.parse(commit.body!).parents, ["remote"]);
});

test("a remote deletion is protected before exported code can recreate it", async (context) => {
  const remote = mockGitHub(context, { paths: [] });
  await assert.rejects(push(auth, git, files, "Update"), { status: 409 });
  assert.equal(remote.writes().length, 0);
});

test("renaming a remote file protects its old path from being recreated", async (context) => {
  const remote = mockGitHub(context, { paths: ["src/Renamed.tsx"], changed: [{ filename: "src/Renamed.tsx", previous_filename: "src/App.tsx" }] });
  await assert.rejects(push(auth, git, files, "Update"), { status: 409 });
  assert.equal(remote.writes().length, 0);
});

test("removing a generated file edited remotely requires review", async (context) => {
  const remote = mockGitHub(context, { manifest: ["src/App.tsx"] });
  await assert.rejects(push(auth, git, {}, "Remove obsolete files"), { status: 409 });
  assert.equal(remote.writes().length, 0);
});

test("unrelated remote edits allow a safe push on top of the inspected tree", async (context) => {
  const remote = mockGitHub(context, { changed: [{ filename: "README.md" }] });
  const result = await push(auth, git, files, "Update");
  assert.equal(result.sha, "new-commit");
  assert.deepEqual(result.overwrote, []);
  const tree = remote.writes().find((request) => request.url.endsWith("/git/trees"))!;
  assert.equal(JSON.parse(tree.body!).base_tree, "base-tree");
  assert.equal(remote.requests.filter((request) => request.url.includes("/git/ref/heads/main")).length, 1);
});

test("an unavailable comparison protects recreated paths as well as existing files", async (context) => {
  const remote = mockGitHub(context, { paths: [], comparisonError: true });
  await assert.rejects(push(auth, git, files, "Update"), { status: 409 });
  assert.equal(remote.writes().length, 0);
});

test("a truncated remote tree stops a push rather than guessing what exists", async (context) => {
  const remote = mockGitHub(context, { paths: [], changed: [], truncated: true });
  await assert.rejects(push(auth, git, files, "Update"), /complete repository tree/i);
  assert.equal(remote.writes().length, 0);
});

test("diverged history is treated as an unavailable comparison", async (context) => {
  mockGitHub(context, { comparisonStatus: "diverged", changed: [] });
  assert.equal((await remoteState(auth, git)).comparisonUnavailable, true);
});

test("a capped comparison is not mistaken for a complete change list", async (context) => {
  mockGitHub(context, { changed: Array.from({ length: 300 }, (_, index) => ({ filename: `file-${index}` })) });
  assert.equal((await remoteState(auth, git)).comparisonUnavailable, true);
});


function mockStudio(context: TestContext, answer: boolean) {
  const globals = globalThis as unknown as { window?: { confirm: (message: string) => boolean }; __gitTestStudio?: { project: { id: string; name: string; version: number; git: GitSync }; commit: (change: (project: unknown) => unknown) => boolean } };
  const confirm = context.mock.fn((_message: string) => answer);
  const studio = { project: { id: "fixture", name: "Fixture", version: 1, git: { ...git } }, commit(change: (project: unknown) => unknown) { studio.project = change(studio.project) as typeof studio.project; return true; } };
  globals.__gitTestStudio = studio;
  globals.window = { confirm };
  context.after(() => { delete globals.__gitTestStudio; delete globals.window; });
  return { studio, confirm };
}

test("auto-push pauses conflicts without opening a browser confirmation", async (context) => {
  const remote = mockGitHub(context);
  const { studio, confirm } = mockStudio(context, true);
  await assert.rejects(pushNow("Auto update", undefined, { automatic: true }), { status: 409 });
  assert.equal(confirm.mock.callCount(), 0);
  assert.equal(remote.writes().length, 0);
  assert.equal(studio.project.git.lastSha, "previous");
});

test("manual push names protected files and advances the sync point only after approval", async (context) => {
  const remote = mockGitHub(context);
  const { studio, confirm } = mockStudio(context, true);
  await pushNow("Manual update");
  assert.equal(confirm.mock.callCount(), 1);
  assert.match(confirm.mock.calls[0]!.arguments[0]!, /src\/App\.tsx/);
  assert.ok(remote.writes().length > 0);
  assert.equal(studio.project.git.lastSha, "new-commit");
});

test("cancelling manual push leaves the remote and sync point unchanged", async (context) => {
  const remote = mockGitHub(context);
  const { studio, confirm } = mockStudio(context, false);
  await assert.rejects(pushNow("Manual update"), { status: 409 });
  assert.equal(confirm.mock.callCount(), 1);
  assert.equal(remote.writes().length, 0);
  assert.equal(studio.project.git.lastSha, "previous");
});


test("declining a first push to a new branch does not create that branch", async (context) => {
  const remote = mockGitHub(context);
  await assert.rejects(push(auth, { ...git, branch: "preview", lastSha: undefined }, files, "New branch"), { status: 409 });
  assert.equal(remote.writes().length, 0);
});

test("an approved first push creates the branch only after the reviewed commit", async (context) => {
  const remote = mockGitHub(context);
  const result = await push(auth, { ...git, branch: "preview", lastSha: undefined }, files, "New branch", undefined, () => {
    assert.equal(remote.writes().length, 0);
    return true;
  });
  assert.equal(result.sha, "new-commit");
  assert.deepEqual(JSON.parse(remote.writes().at(-1)!.body!), { ref: "refs/heads/preview", sha: "new-commit" });
});
