import { useEffect, useRef, useState } from "react";
import { ExternalLink, GitBranch, GitCommitHorizontal, RefreshCw, TriangleAlert, Upload, Download as DownloadIcon } from "lucide-react";
import type { GitSync, Project } from "../../../../packages/core/src/index.ts";
import { Button, Group, Row, Select, Switch, TextInput } from "../ui/kit.tsx";
import { useStudio } from "../state.ts";
import { buildExport } from "../export.ts";
import { saveVersion } from "../versions.ts";
import { connectGitHub, createRepo, disconnectGitHub, filesToPush, gitAuth, listRepos, pullProject, push, remoteState, type GitAuth, type RemoteState, type RepoInfo } from "../git/github.ts";
import type { PushReview } from "../git/push-safety.ts";

/** v1.1w: Settings → Git. Connect GitHub, pick or make a repo, push the export, pull the project back. */
const slugOf = (p: Project) => p.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "wren-site";
const ago = (iso?: string) => { if (!iso) return ""; const s = Math.round((Date.now() - Date.parse(iso)) / 1000); return s < 60 ? "just now" : s < 3600 ? `${Math.round(s / 60)} min ago` : s < 86400 ? `${Math.round(s / 3600)} h ago` : new Date(iso).toLocaleDateString(); };

const setGit = (patch: Partial<GitSync> | null) => useStudio.getState().commit((p) => (patch === null ? (({ git: _g, ...rest }) => rest as Project)(p) : { ...p, git: { ...(p.git ?? { provider: "github", owner: "", repo: "", branch: "main" }), ...patch } }));

let busyFlag = false;
/** Push now (also used by auto-push + the command palette). Returns a sentence for a toast. */
export async function pushNow(message?: string, onStep?: (s: string) => void, options: { automatic?: boolean } = {}): Promise<string> {
  const st = useStudio.getState();
  const p = st.project!;
  const g = p.git;
  if (!g?.repo) throw new Error("Pick a repository in Settings → Git first");
  const a = await gitAuth(p.id, g);
  if (!a) throw new Error("Connect GitHub in Settings → Git first");
  if (busyFlag) throw new Error("A push is already running");
  busyFlag = true;
  try {
    onStep?.("Building the export");
    const files = await filesToPush(p, buildExport);
    const r = await push(a, g, files, message?.trim() || `Update from JXCode (${new Date().toISOString().slice(0, 16).replace("T", " ")})`, onStep, (review: PushReview) => {
      if (options.automatic) return false;
      const reason = review.baselineUnknown
        ? "This branch has no previous JXCode sync point."
        : review.comparisonUnavailable
          ? "GitHub changes could not be fully compared."
          : "GitHub has newer edits to these files.";
      const paths = review.paths.slice(0, 8);
      const extra = review.paths.length > paths.length ? `\n…and ${review.paths.length - paths.length} more` : "";
      return window.confirm(`${reason}\n\nPotentially replaced files:\n${paths.map((path) => `• ${path}`).join("\n")}${extra}\n\nContinue push?`);
    });
    if (!r.sha) return "Nothing changed since the last push";
    setGit({ lastSha: r.sha, lastAt: new Date().toISOString(), lastFiles: Object.keys(files).length });
    return `Pushed ${r.sent} changed file${r.sent === 1 ? "" : "s"}${r.removed ? `, removed ${r.removed}` : ""} to ${g.owner}/${g.repo}${r.overwrote.length ? ` (replaced ${r.overwrote.length} edited on GitHub)` : ""}`;
  } finally { busyFlag = false; }
}

export async function pullNow(): Promise<string> {
  const st = useStudio.getState();
  const p = st.project!;
  const g = p.git;
  const a = g?.repo ? await gitAuth(p.id, g) : null;
  if (!g || !a) throw new Error("Connect GitHub + pick a repository in Settings → Git first");
  const { project, sha } = await pullProject(a, g);
  await saveVersion(p, "Before pull from GitHub", false);
  st.commit(() => ({ ...project, id: p.id, version: Math.max(p.version, Number(project.version) || 0) + 1, git: { ...g, lastSha: sha, lastAt: new Date().toISOString() } }));
  return `Brought in the project from ${g.owner}/${g.repo} (your previous version is in Versions)`;
}

/** Auto-push: a minute and a half after the last edit, while the project is open. */
export function GitAutoPush() {
  const project = useStudio((s) => s.project);
  const on = !!project?.git?.auto && !!project.git.repo;
  const prev = useRef<Project | null>(null);
  useEffect(() => {
    const before = prev.current;
    prev.current = project ?? null;
    if (!on || !project || !before || before.id !== project.id) return;
    // Real edits only: a change to the Git settings themselves (the last push, the switch) doesn't count.
    if (Object.keys({ ...before, ...project }).every((k) => k === "git" || (before as unknown as Record<string, unknown>)[k] === (project as unknown as Record<string, unknown>)[k])) return;
    const t = setTimeout(() => { void pushNow("Auto-push from JXCode", undefined, { automatic: true }).then((m) => { if (!/^Nothing/.test(m)) useStudio.getState().flash(m); }).catch((e) => useStudio.getState().flash(`Auto-push: ${(e as Error).message}`)); }, (window as unknown as { __gitAutoMs?: number }).__gitAutoMs ?? 90_000);
    return () => clearTimeout(t);
  }, [on, project]);
  return null;
}

export function GitSettings() {
  const project = useStudio((s) => s.project)!;
  const g = project.git;
  const flash = useStudio.getState().flash;
  const [auth, setAuth] = useState<GitAuth | null | undefined>(undefined);
  const [repos, setRepos] = useState<RepoInfo[] | null>(null);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [state, setState] = useState<RemoteState | null>(null);
  const [newName, setNewName] = useState(slugOf(project));
  const [priv, setPriv] = useState(true);

  useEffect(() => { void gitAuth(project.id, g).then(setAuth); }, [project.id, g?.connectUrl]);
  const run = async (label: string, fn: () => Promise<void>) => { setBusy(label); setErr(""); try { await fn(); } catch (e) { setErr((e as Error).message); } finally { setBusy(""); } };
  const loadRepos = () => auth && run("Loading your repositories", async () => setRepos(await listRepos(auth)));
  useEffect(() => { if (auth && !g?.repo && !repos) loadRepos(); }, [auth, g?.repo]);
  const check = () => auth && g?.repo && run("Checking GitHub", async () => setState(await remoteState(auth, g)));
  useEffect(() => { if (auth && g?.repo) check(); }, [auth, g?.repo, g?.branch, g?.lastSha]);

  if (auth === undefined) return <div className="settings__general"><p className="muted pad">Loading…</p></div>;

  if (!auth) return (
    <div className="settings__general git-settings">
      <Group title="Git sync" footer="JXCode pushes exported code and the project file to your repository. GitHub credentials stay in the Connect server's vault, outside the project.">
        <div className="git-hero"><GitBranch size={22} strokeWidth={2.3} /><div><strong>Keep this project in GitHub</strong><span>Every push is one commit with only the files that changed.</span></div></div>
        <div className="pad"><Button kind="filled" wide icon={<GitBranch size={16} strokeWidth={2.4} />} onClick={() => run("Signing in to GitHub", async () => { const r = await connectGitHub(project.id); setGit({ account: r.login, connectUrl: r.url }); setAuth(await gitAuth(project.id, { ...(g ?? { provider: "github", owner: "", repo: "", branch: "main" }), connectUrl: r.url })); flash(`Connected to GitHub as ${r.login}`); })}>{busy || "Connect GitHub"}</Button></div>
        {err && <p className="warn pad"><TriangleAlert size={14} strokeWidth={2.6} /> {err}</p>}
      </Group>
    </div>
  );

  if (!g?.repo) return (
    <div className="settings__general git-settings">
      <Group title={`GitHub${g?.account ? ` · ${g.account}` : ""}`}>
        <Row label="Repository" stack>
          {repos ? <Select ariaLabel="Repository" value="" options={[{ value: "", label: repos.length ? "Pick a repository…" : "No repositories yet" }, ...repos.map((r) => ({ value: r.full_name, label: `${r.full_name}${r.private ? " (private)" : ""}` }))]} onChange={(v) => { const r = repos.find((x) => x.full_name === v); if (r) setGit({ owner: r.owner.login, repo: r.name, branch: r.default_branch || "main", folder: "" }); }} /> : <p className="muted">{busy || "…"}</p>}
        </Row>
        <Row label="Or a new one" stack>
          <div className="git-new">
            <TextInput ariaLabel="New repository name" value={newName} onChange={(v) => setNewName(v.replace(/[^A-Za-z0-9._-]/g, "-"))} mono />
            <label className="git-new__priv"><Switch checked={priv} onChange={setPriv} label="Private" /> Private</label>
            <Button kind="tinted" size="sm" disabled={!newName || !!busy} onClick={() => run("Making the repository", async () => { const r = await createRepo(auth, newName, priv, `${project.name}, built with JXCode`); setGit({ owner: r.owner.login, repo: r.name, branch: r.default_branch || "main", folder: "" }); flash(`Made ${r.full_name}`); })}>Create</Button>
          </div>
        </Row>
        {err && <p className="warn pad"><TriangleAlert size={14} strokeWidth={2.6} /> {err}</p>}
      </Group>
      <div className="pad"><Button kind="plain" onClick={() => run("Disconnecting", async () => { await disconnectGitHub(project.id, g); setGit(null); setAuth(null); })}>Disconnect GitHub</Button></div>
    </div>
  );

  const url = `https://github.com/${g.owner}/${g.repo}`;
  return (
    <div className="settings__general git-settings">
      <Group title={`GitHub${g.account ? ` · ${g.account}` : ""}`}>
        <div className="git-repo">
          <GitBranch size={18} strokeWidth={2.4} />
          <div><a href={`${url}/tree/${encodeURIComponent(g.branch)}`} target="_blank" rel="noreferrer"><strong>{g.owner}/{g.repo}</strong> <ExternalLink size={12} strokeWidth={2.4} /></a><span>{g.lastSha ? <>Last push <a href={`${url}/commit/${g.lastSha}`} target="_blank" rel="noreferrer"><code>{g.lastSha.slice(0, 7)}</code></a> · {ago(g.lastAt)}{g.lastFiles ? ` · ${g.lastFiles} files` : ""}</> : "Not pushed yet"}</span></div>
        </div>
        <Row label="Branch"><TextInput ariaLabel="Branch" value={g.branch} onChange={(v) => setGit({ branch: v.replace(/[^A-Za-z0-9._/-]/g, "-") || "main" })} mono /></Row>
        <Row label="Folder in the repo"><TextInput ariaLabel="Folder" value={g.folder ?? ""} placeholder="(the top)" onChange={(v) => setGit({ folder: v.replace(/[^A-Za-z0-9._/-]/g, "-").replace(/^\/+/, "") })} mono /></Row>
        <Row label="Push by itself after edits"><Switch checked={!!g.auto} onChange={(v) => setGit({ auto: v })} label="Push by itself" /></Row>
      </Group>

      {state && (state.projectChanged || state.changed.length > 0) && (
        <div className="git-remote">
          <TriangleAlert size={15} strokeWidth={2.6} />
          <div>
            {state.projectChanged && <p><strong>The project on GitHub is newer.</strong> Pull brings it in (your current version goes into Versions first).</p>}
            {state.changed.filter((f) => f !== "wren.project.json").length > 0 && <p><strong>{state.changed.filter((f) => f !== "wren.project.json").length} file{state.changed.filter((f) => f !== "wren.project.json").length === 1 ? "" : "s"} edited on GitHub</strong> since the last push: {state.changed.filter((f) => f !== "wren.project.json").slice(0, 4).join(", ")}{state.changed.length > 5 ? "…" : ""}. Pushing replaces generated files. Use React import to bring code edits into JXCode.</p>}
          </div>
        </div>
      )}

      <Group title="Push">
        {state?.comparisonUnavailable && <p className="warn pad"><TriangleAlert size={14} strokeWidth={2.6} /> GitHub changes could not be compared; pushes need your approval before replacing files.</p>}
        <Row label="Message" stack><TextInput ariaLabel="Commit message" value={msg} placeholder="Update from JXCode" onChange={setMsg} /></Row>
        <div className="pad git-actions">
          <Button kind="filled" icon={<Upload size={15} strokeWidth={2.6} />} disabled={!!busy} onClick={() => run("Pushing", async () => { const m = await pushNow(msg, setBusy); setMsg(""); flash(m); setState(null); })}>{busy && busy !== "Checking GitHub" ? busy : "Push now"}</Button>
          <Button kind="gray" icon={<DownloadIcon size={15} strokeWidth={2.6} />} disabled={!!busy} onClick={() => run("Pulling", async () => { flash(await pullNow()); })}>Pull</Button>
          <Button kind="plain" icon={<RefreshCw size={14} strokeWidth={2.6} />} disabled={!!busy} onClick={() => check()}>Check</Button>
        </div>
        {state && !state.moved && g.lastSha && <p className="muted pad git-ok"><GitCommitHorizontal size={14} strokeWidth={2.6} /> GitHub matches your last push</p>}
        {err && <p className="warn pad"><TriangleAlert size={14} strokeWidth={2.6} /> {err}</p>}
      </Group>
      <div className="pad git-foot">
        <Button kind="plain" onClick={() => setGit({ repo: "", owner: "", lastSha: undefined, lastAt: undefined, lastFiles: undefined })}>Use another repository</Button>
        <Button kind="plain" onClick={() => run("Disconnecting", async () => { await disconnectGitHub(project.id, g); setGit(null); setAuth(null); })}>Disconnect GitHub</Button>
      </div>
    </div>
  );
}
