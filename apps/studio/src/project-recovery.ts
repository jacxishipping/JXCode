import { create } from "zustand";
import type { Project } from "../../../packages/core/src/index.ts";
import { allVersions, deleteVersion, putVersion, type VersionRec } from "./db.ts";

type RecoveryStatus = "recovering" | "recovered" | "failed";
interface RecoveryState {
  copies: VersionRec[];
  statuses: Record<string, RecoveryStatus | undefined>;
}
interface RecoveryStorage {
  allVersions(): Promise<VersionRec[]>;
  putVersion(record: VersionRec): Promise<unknown>;
  deleteVersion(id: string): Promise<unknown>;
}
const recoveryId = (projectId: string) => `recovery:${projectId}`;
export const isRecoveryVersion = (record: Pick<VersionRec, "id">) => record.id.startsWith("recovery:");

export function createProjectRecovery(storage: RecoveryStorage = { allVersions, putVersion, deleteVersion }) {
  const state = create<RecoveryState>(() => ({ copies: [], statuses: {} }));
  const revisions = new Map<string, number>();
  const writes = new Map<string, Promise<void>>();
  const cleared = new Set<string>();
  const covers = (project: Project, copy: VersionRec) => {
    if (project.version !== copy.projectVersion) return project.version > copy.projectVersion;
    try { return JSON.stringify(project) === JSON.stringify(copy.project); } catch { return false; }
  };
  const revisionFor = (id: string) => { const revision = (revisions.get(id) ?? 0) + 1; revisions.set(id, revision); return revision; };
  const setStatus = (id: string, status?: RecoveryStatus) => state.setState((current) => {
    const statuses = { ...current.statuses };
    if (status) statuses[id] = status;
    else delete statuses[id];
    return { statuses };
  });
  const removeCopy = (id: string) => state.setState((current) => ({ copies: current.copies.filter((copy) => copy.projectId !== id) }));
  const enqueue = (id: string, task: () => Promise<void>) => {
    const next = (writes.get(id) ?? Promise.resolve()).then(task);
    writes.set(id, next);
    void next.then(() => { if (writes.get(id) === next) writes.delete(id); });
    return next;
  };
  const backup = (project: Project) => {
    cleared.delete(project.id);
    const revision = revisionFor(project.id);
    setStatus(project.id, "recovering");
    const record: VersionRec = {
      id: recoveryId(project.id), projectId: project.id, created: Date.now(), label: "Recovery copy", auto: true,
      pages: project.pages.length, size: 0, projectVersion: project.version, project,
    };
    state.setState((current) => ({ copies: [record, ...current.copies.filter((copy) => copy.projectId !== project.id)].sort((first, second) => second.created - first.created) }));
    return enqueue(project.id, async () => {
      if (revisions.get(project.id) !== revision) return;
      try {
        const stored = { ...record, size: JSON.stringify(project).length };
        await storage.putVersion(stored);
        state.setState((current) => ({ copies: current.copies.map((copy) => copy === record ? stored : copy) }));
        if (revisions.get(project.id) === revision) setStatus(project.id, "recovered");
      } catch {
        if (revisions.get(project.id) === revision) setStatus(project.id, "failed");
      }
    });
  };
  const saved = (project: Project) => {
    const existing = state.getState().copies.find((copy) => copy.projectId === project.id);
    if (existing && !covers(project, existing)) return Promise.resolve();
    const revision = revisionFor(project.id);
    setStatus(project.id);
    return enqueue(project.id, async () => {
      if (revisions.get(project.id) !== revision) return;
      const copy = state.getState().copies.find((record) => record.projectId === project.id);
      if (!copy) return;
      try {
        if (!covers(project, copy)) return;
        await storage.deleteVersion(copy.id);
        if (revisions.get(project.id) !== revision) return;
        cleared.add(project.id);
        removeCopy(project.id);
      } catch { }
    });
  };
  const discard = async (id: string): Promise<boolean> => {
    const revision = revisions.get(id);
    let discarded = false;
    await enqueue(id, async () => {
      if (revisions.get(id) !== revision) return;
      try {
        await storage.deleteVersion(recoveryId(id));
        if (revisions.get(id) !== revision) return;
        cleared.add(id);
        removeCopy(id);
        setStatus(id);
        discarded = true;
      } catch { }
    });
    return discarded;
  };
  const load = async () => {
    try {
      const copies = (await storage.allVersions()).filter((record) => isRecoveryVersion(record) && !cleared.has(record.projectId));
      state.setState((current) => ({ copies: [...current.copies, ...copies.filter((record) => !current.copies.some((copy) => copy.projectId === record.projectId))].sort((first, second) => second.created - first.created) }));
    } catch { }
  };
  const pending = (id: string) => {
    if (!state.getState().statuses[id]) return;
    revisionFor(id);
    setStatus(id, "recovering");
  };
  return { state, backup, saved, discard, load, pending };
}

export const projectRecovery = createProjectRecovery();
export const useProjectRecovery = projectRecovery.state;
