import { useEffect, useState } from "react";
import { Download, RotateCcw, TriangleAlert } from "lucide-react";
import type { Project } from "../../../../packages/core/src/index.ts";
import { saveFile } from "../export.ts";
import { buildProjectBackup } from "../project-backup.ts";
import { projectRecovery, useProjectRecovery } from "../project-recovery.ts";
import { flushProject, persistProject, useStudio } from "../state.ts";
import { Button } from "./kit.tsx";

export function ProjectBackupButton({ project }: { project: Project }) {
  const [busy, setBusy] = useState(false);
  return <Button kind="gray" size="sm" icon={<Download size={14} aria-hidden />} disabled={busy} onClick={async () => {
    setBusy(true);
    try {
      const backup = await buildProjectBackup(project);
      const name = project.name.replace(/[^a-z0-9_-]+/gi, "-").replace(/^-|-$/g, "") || "project";
      await saveFile(`${name}-backup.zip`, backup.zip, "application/zip");
      useStudio.getState().flash(backup.missing.length ? `Backup exported, but ${backup.missing.length} uploaded file(s) were unavailable. See BACKUP.txt.` : "Project backup exported. Restore it with Import → Zip file.");
    } catch (error) { useStudio.getState().flash(`Backup failed: ${(error as Error).message}`); }
    finally { setBusy(false); }
  }}>{busy ? "Preparing backup…" : "Export backup"}</Button>;
}

export function ProjectSaveWarning() {
  useEffect(() => { void projectRecovery.load(); }, []);
  const project = useStudio((state) => state.project);
  const status = useProjectRecovery((state) => project ? state.statuses[project.id] : undefined);
  if (!project || !status) return null;
  const message = status === "recovering"
    ? "Saving a recovery copy. Keep this tab open until it finishes."
    : status === "recovered"
      ? "Normal browser saving is unavailable. Your latest edits are in a recovery copy on this device, also available from Projects and Versions."
      : "Your latest edits are only in memory. Export a backup before leaving or closing this tab.";
  return <section className="save-warning" data-state={status} aria-label="Project save status">
    <TriangleAlert size={20} aria-hidden />
    <div className="save-warning__message" role="status"><strong>{status === "failed" ? "Project is not saved" : "Browser save unavailable"}</strong><p>{message}</p></div>
    <div className="save-warning__actions">
      <Button kind="tinted" size="sm" icon={<RotateCcw size={14} aria-hidden />} disabled={status === "recovering"} onClick={() => { persistProject(project); flushProject(); }}>Retry save</Button>
      <ProjectBackupButton project={project} />
    </div>
  </section>;
}

export function RecoveryProjects() {
  const copies = useProjectRecovery((state) => state.copies);
  const statuses = useProjectRecovery((state) => state.statuses);
  const [confirm, setConfirm] = useState<string | null>(null);
  if (!copies.length) return null;
  return <section className="recovery-projects" aria-label="Project recovery copies">
    <h2 className="section-title">Recovery copies <span className="count">{copies.length}</span></h2>
    <p className="hint">Work kept when normal browser saving failed. Open a copy to continue, or export a portable backup before clearing browser data.</p>
    {copies.map((copy) => <article className="recovery-project" key={copy.id}>
      <div className="recovery-project__info"><strong>{copy.project.name}</strong><span>{new Date(copy.created).toLocaleString()} · {statuses[copy.projectId] === "failed" ? "Only in memory — export before closing" : statuses[copy.projectId] === "recovering" ? "Saving recovery copy…" : "Recovery copy on this device"}</span></div>
      <div className="recovery-project__actions">
        <Button kind="tinted" size="sm" onClick={() => useStudio.getState().open(copy.project)}>Open recovery</Button>
        <ProjectBackupButton project={copy.project} />
        {confirm === copy.id ? <>
          <Button kind="gray" size="sm" onClick={async () => { if (!await projectRecovery.discard(copy.projectId)) useStudio.getState().flash("Couldn't remove this recovery copy"); setConfirm(null); }}>Confirm discard</Button>
          <Button kind="plain" size="sm" onClick={() => setConfirm(null)}>Cancel</Button>
        </> : <Button kind="plain" size="sm" onClick={() => setConfirm(copy.id)}>Discard</Button>}
      </div>
    </article>)}
  </section>;
}
