import { strFromU8, unzipSync } from "fflate";
import type { GitSync, Project } from "../../../../packages/core/src/index.ts";
import { connectBase, oneClickSignIn, post, vaultCall } from "../integrations/oneclick.ts";
import { vaultGet, vaultSet } from "../integrations/vault.ts";
import { pushReviewFor, type PushReview } from "./push-safety.ts";
import { isSecretPath } from "./paths.ts";

/**
 * v1.1w Git sync. One click signs in to GitHub through Wren Connect (the token stays in Connect's vault; the studio
 * keeps an app key on this device). A push sends exactly what Export gives you, plus wren.project.json (the project
 * itself, so it comes back with Pull) and .wren/manifest.json (which files Wren wrote, so files it stops writing are
 * removed and yours are left alone). Only files that changed are sent: Git's own blob hashes are compared first.
 * Pushes go on top of whatever is on GitHub; files edited there since the last push are named before they're
 * overwritten (they come into Wren with the React import, v1.2).
 */
export const GIT_VAULT = "__git";
export const PROJECT_FILE = "wren.project.json";
export const MANIFEST = ".wren/manifest.json";
const API = "https://api.github.com";

export interface GitAuth { key: string; url: string }
export async function gitAuth(projectId: string, cfg?: GitSync): Promise<GitAuth | null> {
  const v = await vaultGet(projectId, GIT_VAULT);
  return v.WREN_KEY ? { key: v.WREN_KEY, url: (cfg?.connectUrl || v.CONNECT_URL || connectBase()).replace(/\/+$/, "") } : null;
}

export class GitError extends Error { constructor(message: string, public status = 0) { super(message); } }

async function gh<T>(auth: GitAuth, method: string, path: string, body?: unknown, accept = "application/vnd.github+json"): Promise<T> {
  const r = await vaultCall(auth.url, auth.key, { url: path.startsWith("http") ? path : `${API}${path}`, method, headers: { Accept: accept, "X-GitHub-Api-Version": "2022-11-28", ...(body !== undefined ? { "Content-Type": "application/json" } : {}) }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
  const text = await r.text();
  if (r.vaultError) throw new GitError(r.vaultError, r.status);
  if (!r.ok) {
    let msg = `GitHub said ${r.status}`;
    try { const j = JSON.parse(text) as { message?: string }; if (j.message) msg = j.message; } catch { /* plain */ }
    throw new GitError(r.status === 404 ? `${msg} (check the repository name and that the sign-in can reach it)` : msg, r.status);
  }
  if (accept.includes("raw")) return text as T;
  return (text ? JSON.parse(text) : {}) as T;
}

/* ------------------------------------------------------------------ sign-in */
export async function connectGitHub(projectId: string): Promise<{ login: string; url: string }> {
  const r = await oneClickSignIn({ provider: "github", scopes: ["read:user", "repo"], label: "Wren · Git sync", name: "GitHub" });
  const old = await vaultGet(projectId, GIT_VAULT);
  if (old.WREN_KEY && old.WREN_KEY !== r.key) void post(`${r.url}/vault/revoke`, { key: old.WREN_KEY }).catch(() => undefined);
  await vaultSet(projectId, GIT_VAULT, { WREN_KEY: r.key, CONNECT_URL: r.url });
  const me = await gh<{ login: string }>({ key: r.key, url: r.url }, "GET", "/user");
  return { login: me.login, url: r.url };
}
export async function disconnectGitHub(projectId: string, cfg?: GitSync): Promise<void> {
  const a = await gitAuth(projectId, cfg);
  if (a) await post(`${a.url}/vault/revoke`, { key: a.key }).catch(() => undefined);
  await vaultSet(projectId, GIT_VAULT, { WREN_KEY: undefined, CONNECT_URL: undefined });
}

export interface RepoInfo { full_name: string; name: string; owner: { login: string }; private: boolean; default_branch: string; html_url: string; updated_at?: string }
export const listRepos = (a: GitAuth) => gh<RepoInfo[]>(a, "GET", "/user/repos?per_page=100&sort=updated&affiliation=owner,collaborator,organization_member");
export const createRepo = (a: GitAuth, name: string, priv: boolean, description: string) => gh<RepoInfo>(a, "POST", "/user/repos", { name, private: priv, description, auto_init: true });
export const getRepo = (a: GitAuth, owner: string, repo: string) => gh<RepoInfo>(a, "GET", `/repos/${owner}/${repo}`);

/* ------------------------------------------------------------------ files */
const enc = new TextEncoder();
async function blobSha(bytes: Uint8Array): Promise<string> {
  const head = enc.encode(`blob ${bytes.length}\0`);
  const all = new Uint8Array(head.length + bytes.length); all.set(head); all.set(bytes, head.length);
  const d = new Uint8Array(await crypto.subtle.digest("SHA-1", all));
  return [...d].map((b) => b.toString(16).padStart(2, "0")).join("");
}
const b64 = (u: Uint8Array) => { let s = ""; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
/** Text Git can take inline in a tree (valid UTF-8, no NUL). */
function asText(u: Uint8Array): string | null {
  if (u.includes(0)) return null;
  try { return new TextDecoder("utf-8", { fatal: true }).decode(u); } catch { return null; }
}

/** The project without bookkeeping (the edit counter, the last push), so a push with no real edits sends nothing. */
function steady(project: Project): Omit<Project, "version"> {
  const { git, version: _v, ...rest } = project;
  const g = git ? (({ lastSha: _s, lastAt: _a, lastFiles: _f, ...k }) => k)(git) : undefined;
  return { ...rest, ...(g ? { git: g } : {}) } as Omit<Project, "version">;
}

/** Everything Export gives you (minus keys + secrets), as repo paths → bytes, plus the project file. */
export async function filesToPush(project: Project, build: (p: Project) => Promise<{ zip: Uint8Array; slug: string }>): Promise<Record<string, Uint8Array>> {
  const { zip, slug } = await build(project);
  const out: Record<string, Uint8Array> = {};
  for (const [k, v] of Object.entries(unzipSync(zip))) {
    if (k.endsWith("/")) continue;
    const path = k.startsWith(`${slug}/`) ? k.slice(slug.length + 1) : k;
    if (!path || isSecretPath(path)) continue;
    // The export's own copy of the project: the same bookkeeping comes out (else every push would send it).
    if (/(^|\/)builder\.project\.json$/.test(path)) { try { out[path] = enc.encode(JSON.stringify(steady(JSON.parse(strFromU8(v)) as Project), null, 2) + "\n"); continue; } catch { /* keep as is */ } }
    out[path] = v;
  }
  out[PROJECT_FILE] = enc.encode(JSON.stringify({ wren: 1, project: steady(project) }, null, 1) + "\n");
  return out;
}

interface Ref { object: { sha: string } }
interface Commit { sha: string; tree: { sha: string }; html_url?: string }
interface Tree { sha: string; tree: { path: string; type: string; sha: string; mode: string }[]; truncated?: boolean }
type Entry = { path: string; mode: string; type: "blob"; sha?: string | null; content?: string };

const join = (folder: string, path: string) => (folder ? `${folder.replace(/^\/+|\/+$/g, "")}/${path}` : path);

/** Where the branch is now (null: the repo or branch has no commits yet). */
export async function headOf(a: GitAuth, g: GitSync): Promise<string | null> {
  try { return (await gh<Ref>(a, "GET", `/repos/${g.owner}/${g.repo}/git/ref/heads/${encodeURIComponent(g.branch)}`)).object.sha; }
  catch (e) { if ((e as GitError).status === 404 || (e as GitError).status === 409) return null; throw e; }
}

export interface RemoteState {
  head: string | null;
  /** Commits on GitHub since Wren's last push / pull. */
  moved: boolean;
  /** Files changed there since then (paths inside the folder). */
  changed: string[];
  /** wren.project.json changed there: Pull brings it in. */
  projectChanged: boolean;
  comparisonUnavailable: boolean;
}

export async function remoteState(a: GitAuth, g: GitSync, knownHead?: string | null): Promise<RemoteState> {
  const head = knownHead === undefined ? await headOf(a, g) : knownHead;
  if (!head || !g.lastSha || head === g.lastSha) return { head, moved: !!head && !!g.lastSha && head !== g.lastSha, changed: [], projectChanged: false, comparisonUnavailable: false };
  let changed: string[] = [];
  let comparisonUnavailable = false;
  try {
    const cmp = await gh<{ status: string; files?: { filename: string; previous_filename?: string }[] }>(a, "GET", `/repos/${g.owner}/${g.repo}/compare/${g.lastSha}...${head}`);
    comparisonUnavailable = !["ahead", "identical"].includes(cmp.status) || !cmp.files || cmp.files.length >= 300;
    const pre = g.folder ? `${g.folder.replace(/^\/+|\/+$/g, "")}/` : "";
    changed = (cmp.files ?? []).flatMap((f) => f.previous_filename ? [f.filename, f.previous_filename] : [f.filename]).filter((f) => f.startsWith(pre)).map((f) => f.slice(pre.length));
  } catch { changed = []; comparisonUnavailable = true; }
  return { head, moved: true, changed: changed.filter((f) => f !== MANIFEST), projectChanged: changed.includes(PROJECT_FILE), comparisonUnavailable };
}

export interface PushResult { sha: string | null; sent: number; removed: number; unchanged: number; url?: string; overwrote: string[] }

/** One commit with every changed file on top of the branch. */
export async function push(a: GitAuth, g: GitSync, files: Record<string, Uint8Array>, message: string, onStep: (s: string) => void = () => undefined, confirmOverwrite: (review: PushReview) => boolean | Promise<boolean> = () => false): Promise<PushResult> {
  const repo = `/repos/${g.owner}/${g.repo}`;
  onStep("Looking at the branch");
  let head = await headOf(a, g);
  let newBranch = false;
  if (!head) {
    // Empty repo or a new branch: start it (from the default branch when there is one, else with a first file).
    const info = await getRepo(a, g.owner, g.repo);
    const base = info.default_branch && info.default_branch !== g.branch ? await headOf(a, { ...g, branch: info.default_branch }) : null;
    if (base) { head = base; newBranch = true; }
    else {
      await gh(a, "PUT", `${repo}/contents/${encodeURIComponent(join(g.folder ?? "", ".wren/README.md")).replace(/%2F/g, "/")}`, { message: "Start the repository (Wren)", content: b64(enc.encode("Files in this repository are written by Wren.\n")), branch: g.branch });
      head = await headOf(a, g);
      if (!head) throw new GitError("GitHub didn't start the branch");
    }
  }
  const state = g.lastSha && g.lastSha !== head ? await remoteState(a, g, head).catch(() => null) : null;
  const commit = await gh<Commit>(a, "GET", `${repo}/git/commits/${head}`);
  onStep("Comparing files");
  const tree = await gh<Tree>(a, "GET", `${repo}/git/trees/${commit.tree.sha}?recursive=1`);
  if (tree.truncated) throw new GitError("GitHub could not return the complete repository tree. Push from a smaller repository or use a local Git client.", 409);
  const folder = (g.folder ?? "").replace(/^\/+|\/+$/g, "");
  const remote = new Map(tree.tree.filter((t) => t.type === "blob").map((t) => [t.path, t.sha]));
  // Files Wren wrote last time: the ones it no longer writes are removed; anything else in the repo stays.
  let before: string[] = [];
  const mSha = remote.get(join(folder, MANIFEST));
  if (mSha) {
    try { const m = JSON.parse(await gh<string>(a, "GET", `${repo}/git/blobs/${mSha}`, undefined, "application/vnd.github.raw")) as { files?: string[] }; before = m.files ?? []; } catch { before = []; }
  }
  const paths = Object.keys(files).sort();
  const all = { ...files, [MANIFEST]: enc.encode(JSON.stringify({ wren: 1, files: paths }, null, 1) + "\n") };
  const entries: Entry[] = [];
  let unchanged = 0;
  const binaryUploads: { entry: Entry; bytes: Uint8Array }[] = [];
  for (const [path, bytes] of Object.entries(all)) {
    const full = join(folder, path);
    if (remote.get(full) === (await blobSha(bytes))) { unchanged++; continue; }
    const text = asText(bytes);
    if (text !== null && bytes.length < 900_000) { entries.push({ path: full, mode: "100644", type: "blob", content: text }); continue; }
    if (bytes.length > 6_000_000) throw new GitError(`${path} is over 6 MB: too big to push from here`);
    const entry: Entry = { path: full, mode: "100644", type: "blob" };
    entries.push(entry);
    binaryUploads.push({ entry, bytes });
  }
  const keep = new Set(paths);
  const gone = before.filter((p) => !keep.has(p) && remote.has(join(folder, p)));
  for (const p of gone) entries.push({ path: join(folder, p), mode: "100644", type: "blob", sha: null });

  const folderPrefix = folder ? `${folder}/` : "";
  const touchedPaths = entries.filter((entry) => entry.path !== join(folder, MANIFEST)).map((entry) => entry.path.slice(folderPrefix.length));
  const existingPaths = touchedPaths.filter((path) => remote.has(join(folder, path)));
  const review = pushReviewFor({ head, lastSha: g.lastSha, remoteChangedPaths: state?.comparisonUnavailable ? undefined : state?.changed, existingPaths, touchedPaths });
  const overwrote = review?.paths ?? [];
  if (!entries.length || (entries.length === 1 && entries[0]!.path === join(folder, MANIFEST) && !gone.length)) return { sha: null, sent: 0, removed: 0, unchanged, overwrote: [] };
  if (review && !await confirmOverwrite(review)) {
    throw new GitError(`Push stopped to protect remote edits: ${review.paths.slice(0, 8).join(", ")}. Review the branch and try again.`, 409);
  }
  for (const upload of binaryUploads) {
    onStep(`Uploading ${upload.entry.path.slice(folderPrefix.length)}`);
    upload.entry.sha = (await gh<{ sha: string }>(a, "POST", `${repo}/git/blobs`, { content: b64(upload.bytes), encoding: "base64" })).sha;
  }
  const sent = entries.filter((entry) => entry.sha !== null).length - (entries.some((entry) => entry.path === join(folder, MANIFEST)) ? 1 : 0);
  onStep(`Committing ${sent} file${sent === 1 ? "" : "s"}${binaryUploads.length ? ` (${binaryUploads.length} uploaded)` : ""}`);
  // Big pushes go in chunks of trees, each on top of the last (smaller chunks if the Connect server takes less).
  let base = commit.tree.sha;
  let limit = 3_500_000;
  for (let i = 0; i < entries.length;) {
    const chunk: Entry[] = [];
    let size = 0;
    while (i + chunk.length < entries.length && (chunk.length === 0 || size + (entries[i + chunk.length]!.content?.length ?? 100) < limit)) { size += entries[i + chunk.length]!.content?.length ?? 100; chunk.push(entries[i + chunk.length]!); }
    try { base = (await gh<Tree>(a, "POST", `${repo}/git/trees`, { base_tree: base, tree: chunk })).sha; i += chunk.length; }
    catch (e) {
      if ((e as GitError).status !== 413) throw e;
      if (chunk.length === 1 || limit < 150_000) throw new GitError(`${chunk[0]!.path.replace(folder ? `${folder}/` : "", "")} is too big for this Wren Connect server: update it (Agents → Connect server)`, 413);
      limit = Math.floor(limit / 2);
    }
  }
  const made = await gh<Commit>(a, "POST", `${repo}/git/commits`, { message, tree: base, parents: [head] });
  if (newBranch) await gh(a, "POST", `${repo}/git/refs`, { ref: `refs/heads/${g.branch}`, sha: made.sha });
  else await gh(a, "PATCH", `${repo}/git/refs/heads/${encodeURIComponent(g.branch)}`, { sha: made.sha, force: false });
  return { sha: made.sha, sent, removed: gone.length, unchanged, url: made.html_url ?? `https://github.com/${g.owner}/${g.repo}/commit/${made.sha}`, overwrote };
}

/** The project file as it is on GitHub now. */
export async function pullProject(a: GitAuth, g: GitSync): Promise<{ project: Project; sha: string }> {
  const head = await headOf(a, g);
  if (!head) throw new GitError("The branch has no commits yet: push first");
  const raw = await gh<string>(a, "GET", `/repos/${g.owner}/${g.repo}/contents/${join(g.folder ?? "", PROJECT_FILE).split("/").map(encodeURIComponent).join("/")}?ref=${head}`, undefined, "application/vnd.github.raw");
  let parsed: { wren?: number; project?: Project };
  try { parsed = JSON.parse(raw) as typeof parsed; } catch { throw new GitError(`${PROJECT_FILE} on GitHub isn't valid JSON`); }
  const p = parsed.project;
  if (!p || !Array.isArray(p.pages) || !p.theme || !p.targets) throw new GitError(`${PROJECT_FILE} on GitHub isn't a Wren project`);
  return { project: p, sha: head };
}

export const decode = (u: Uint8Array) => strFromU8(u);

/** Test hook: a GitHub sign-in without the OAuth window (an app key on a given Connect server). */
if (typeof window !== "undefined") (window as unknown as { __wrenGitKey?: (pid: string, key: string, url: string) => Promise<void> }).__wrenGitKey = (pid, key, url) => vaultSet(pid, GIT_VAULT, { WREN_KEY: key, CONNECT_URL: url });
