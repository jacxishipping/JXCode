import { useMemo, useState } from "react";
import { GitBranch, GitMerge, Plus, RefreshCw, Trash2 } from "lucide-react";
import { applyMerge, makeBranch, mergeable, newId, planMerge, preview as previewOf, type MergePlan, type Project } from "../../../../packages/core/src/index.ts";
import { Button, Sheet } from "../ui/kit.tsx";
import { flushProject, localProject, storeLocalProject, useStudio } from "../state.ts";
import { openFromCloud, useAccount } from "../account/cloud.ts";

/**
 * v1.3d branches. Try a redesign without touching the real project: a branch is a full copy (same pages + layers)
 * that remembers where it started. Switch between them any time; "Merge into main" brings the branch's changes over
 * (three-way, so main's own changes since then stay) and asks about anything both sides changed differently.
 */
const who = () => useAccount.getState().user?.name || "You";
const st = () => useStudio.getState();
async function projectById(id: string): Promise<Project | null> {
  const p = localProject(id);
  if (p) return p;
  try { await openFromCloud(id); return st().project?.id === id ? st().project : null; } catch { return null; }
}
export function createBranch(name: string): string | null {
  const main = st().project;
  if (!main || main.branch) return null;
  flushProject();
  const b = makeBranch(main, name.trim() || "branch", who(), newId("proj"));
  st().commit((p) => ({ ...p, branches: [...(p.branches ?? []), { id: b.id, name: b.branch!.name, created: b.branch!.created, by: who() }] }));
  flushProject();
  storeLocalProject(b, Date.now());
  st().open(b);
  return b.id;
}
export async function switchTo(id: string): Promise<boolean> {
  flushProject();
  const p = await projectById(id);
  if (!p) { st().flash("That branch isn't on this device or in JXCode Cloud"); return false; }
  if (st().project?.id !== p.id) st().open(p);
  return true;
}
/** Plan merging the open branch into its main (or main's new work into the branch, `fromMain`). */
export async function planFor(branch: Project, fromMain = false): Promise<{ plan: MergePlan; main: Project } | null> {
  if (!branch.branch) return null;
  const main = localProject(branch.branch.of) ?? null;
  if (!main) return null;
  return { plan: fromMain ? planMerge(branch.branch.base, branch, main) : planMerge(branch.branch.base, main, branch), main };
}
export async function mergeIntoMain(branch: Project, pick: Record<string, "branch" | "main">): Promise<boolean> {
  const got = await planFor(branch);
  if (!got) { st().flash("Open the main project on this device once, then merge"); return false; }
  flushProject();
  st().open(got.main);
  // As one edit on main: undo takes the whole merge back; live editors see it arrive.
  st().commit((p) => ({ ...applyMerge(p, got.plan, pick), branches: (p.branches ?? []).map((r) => (r.id === branch.id ? { ...r, merged: Date.now() } : r)) }));
  flushProject();
  // Main now holds everything the branch had, so the branch as it is now is where the two last met (git-style):
  // merging again later only brings newer branch work, and "Update from main" brings only main's side.
  storeLocalProject({ ...branch, branch: { ...branch.branch!, base: mergeable(branch) } }, Date.now());
  return true;
}
export async function updateFromMain(branch: Project, pick: Record<string, "branch" | "main">): Promise<boolean> {
  const got = await planFor(branch, true);
  if (!got) return false;
  // Here "branch" in the plan means main's version (main is the source).
  st().commit((p) => ({ ...applyMerge(p, got.plan, pick), branch: { ...p.branch!, base: mergeable(got.main) } }));
  return true;
}
export function deleteBranch(mainId: string, id: string) {
  st().commit((p) => (p.id === mainId ? { ...p, branches: (p.branches ?? []).filter((r) => r.id !== id) } : p));
  flushProject();
  st().deleteProject(id);
}

export function BranchPill() {
  const project = useStudio((s) => s.project);
  if (!project) return null;
  const name = project.branch ? project.branch.name : "main";
  const n = project.branch ? 0 : (project.branches ?? []).filter((b) => !b.merged).length;
  return (
    <button type="button" className={`branch-pill${project.branch ? " is-branch" : ""}`} data-branch-pill title="Branches: try changes on a copy, merge them back" onClick={() => st().setSheet("branches")}>
      <GitBranch size={13} strokeWidth={2.5} /><span>{name}</span>{n > 0 && <em>{n}</em>}
    </button>
  );
}

export function BranchesSheet() {
  const open = useStudio((s) => s.sheet === "branches");
  const project = useStudio((s) => s.project);
  const [name, setName] = useState("");
  const [plan, setPlan] = useState<{ plan: MergePlan; dir: "into" | "from" } | null>(null);
  const [pick, setPick] = useState<Record<string, "branch" | "main">>({});
  const [busy, setBusy] = useState("");
  const close = () => { setPlan(null); setPick({}); st().setSheet(null); };
  const main = useMemo(() => (project?.branch ? localProject(project.branch.of) ?? null : project), [project]);
  if (!project) return null;
  const refs = main?.branches ?? [];
  const onBranch = !!project.branch;
  const preview = async (dir: "into" | "from") => {
    setBusy(dir);
    const got = await planFor(project, dir === "from");
    setBusy("");
    if (!got) { st().flash("Open the main project on this device once, then merge"); return; }
    setPick({}); setPlan({ plan: got.plan, dir });
  };
  const run = async () => {
    if (!plan) return;
    setBusy("merge");
    const ok = plan.dir === "into" ? await mergeIntoMain(project, pick) : await updateFromMain(project, pick);
    setBusy("");
    if (ok) { st().flash(plan.dir === "into" ? `Merged “${project.branch!.name}” into main` : "Brought main's changes into this branch"); close(); }
  };
  return (
    <Sheet open={open} onClose={close} title="Branches" tall>
      <div className="branches" data-branches>
        {!plan && (
          <>
            <div className="branches__list">
              <button type="button" className={`branch-row${!onBranch ? " is-on" : ""}`} data-branch="main" onClick={() => void (main && switchTo(main.id))}>
                <GitBranch size={15} strokeWidth={2.4} /><strong>main</strong><span className="hint">{main?.name ?? "the project"}</span>
              </button>
              {refs.map((r) => (
                <div key={r.id} className={`branch-row${project.id === r.id ? " is-on" : ""}`} data-branch={r.name}>
                  <button type="button" className="branch-row__open" onClick={() => void switchTo(r.id)}><GitBranch size={15} strokeWidth={2.4} /><strong>{r.name}</strong><span className="hint">{r.by} · {new Date(r.created).toLocaleDateString()}{r.merged ? " · merged" : ""}</span></button>
                  {project.id !== r.id && main && project.id === main.id && <Button kind="gray" size="sm" icon={<Trash2 size={13} strokeWidth={2.4} />} title={`Delete branch ${r.name}`} onClick={() => deleteBranch(main.id, r.id)} />}
                </div>
              ))}
            </div>
            {!onBranch && (
              <form className="branches__new" onSubmit={(e) => { e.preventDefault(); if (createBranch(name)) { setName(""); close(); st().flash(`On branch “${name.trim() || "branch"}”: main stays as it was`); } }}>
                <input className="input" aria-label="New branch name" placeholder="New branch, e.g. redesign" value={name} onChange={(e) => setName(e.target.value)} />
                <Button kind="filled" size="sm" icon={<Plus size={14} strokeWidth={2.6} />} onClick={() => { if (createBranch(name)) { setName(""); close(); } }}>Branch</Button>
              </form>
            )}
            {onBranch && (
              <div className="branches__actions">
                <Button kind="filled" size="sm" icon={<GitMerge size={14} strokeWidth={2.6} />} disabled={!!busy} onClick={() => void preview("into")}>{busy === "into" ? "Comparing…" : "Merge into main"}</Button>
                <Button kind="tinted" size="sm" icon={<RefreshCw size={14} strokeWidth={2.6} />} disabled={!!busy} onClick={() => void preview("from")}>{busy === "from" ? "Comparing…" : "Update from main"}</Button>
              </div>
            )}
            <p className="hint">A branch is a copy you can change freely. Merging brings its changes over; main's own changes since then stay.</p>
          </>
        )}
        {plan && (
          <div className="merge" data-merge>
            <h3 className="int-h">{plan.dir === "into" ? `Merge “${project.branch?.name}” into main` : "Bring main's changes into this branch"}</h3>
            {!plan.plan.changes.length && !plan.plan.conflicts.length && <p className="hint">Nothing to bring over: they're the same.</p>}
            {plan.plan.summary.length > 0 && <><p className="hint">Coming over:</p><ul className="merge__list">{plan.plan.summary.map((x) => <li key={x}>{x}</li>)}</ul></>}
            {plan.plan.conflicts.length > 0 && (
              <>
                <p className="hint"><strong>{plan.plan.conflicts.length} changed on both sides.</strong> Pick which one to keep:</p>
                {plan.plan.conflicts.map((c) => {
                  const v = pick[c.key] ?? "branch";
                  const a = plan.dir === "into" ? "This branch" : "Main", b = plan.dir === "into" ? "Main" : "This branch";
                  return (
                    <div key={c.key} className="merge__conflict" data-conflict={c.label}>
                      <span className="merge__where">{c.label}</span>
                      <div className="merge__sides">
                        <button type="button" className={`merge__side${v === "branch" ? " is-on" : ""}`} aria-pressed={v === "branch"} onClick={() => setPick({ ...pick, [c.key]: "branch" })}><small>{a}</small><span>{previewOf(c.branch)}</span></button>
                        <button type="button" className={`merge__side${v === "main" ? " is-on" : ""}`} aria-pressed={v === "main"} onClick={() => setPick({ ...pick, [c.key]: "main" })}><small>{b}</small><span>{previewOf(c.main)}</span></button>
                      </div>
                    </div>
                  );
                })}
              </>
            )}
            <div className="branches__actions">
              <Button kind="filled" size="sm" icon={<GitMerge size={14} strokeWidth={2.6} />} disabled={busy === "merge" || (!plan.plan.changes.length && !plan.plan.conflicts.length)} onClick={() => void run()}>{busy === "merge" ? "Merging…" : plan.dir === "into" ? "Merge" : "Update"}</Button>
              <Button kind="gray" size="sm" onClick={() => setPlan(null)}>Back</Button>
            </div>
          </div>
        )}
      </div>
    </Sheet>
  );
}
