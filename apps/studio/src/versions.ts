import { create } from "zustand";
import type { Project } from "../../../packages/core/src/index.ts";
import { newId } from "../../../packages/core/src/walk.ts";
import { deleteVersion, listVersions, putVersion, type VersionRec } from "./db.ts";
import { isRecoveryVersion } from "./project-recovery.ts";

/** Version history: automatic snapshots while you work (every 5 minutes of edits, on open, before a restore) plus named versions you keep. */

export const AUTO_EVERY_MS = 5 * 60_000;
export const KEEP_AUTO = 30;

/** Bumped whenever the list changes, so open panels reload. */
export const useVersionTick = create<{ tick: number }>(() => ({ tick: 0 }));
const notify = () => useVersionTick.setState((s) => ({ tick: s.tick + 1 }));

const lastAuto = new Map<string, { at: number; version: number }>();

export async function saveVersion(p: Project, label?: string, auto = !label): Promise<VersionRec | null> {
  try {
    const rec: VersionRec = { id: newId("ver"), projectId: p.id, created: Date.now(), ...(label?.trim() ? { label: label.trim() } : {}), auto, pages: p.pages.length, size: JSON.stringify(p).length, projectVersion: p.version, project: p };
    await putVersion(rec);
    if (auto) {
      lastAuto.set(p.id, { at: rec.created, version: p.version });
      const autos = (await listVersions(p.id)).filter((v) => v.auto && !isRecoveryVersion(v));
      for (const v of autos.slice(KEEP_AUTO)) await deleteVersion(v.id);
    }
    notify();
    return rec;
  } catch { return null; }
}

/** Called after every saved edit: snapshot when 5 minutes have passed since the last automatic one. */
export function maybeAutoVersion(p: Project) {
  const last = lastAuto.get(p.id);
  if (last && (Date.now() - last.at < AUTO_EVERY_MS || last.version === p.version)) return;
  if (!last) { lastAuto.set(p.id, { at: Date.now(), version: p.version }); return; }
  void saveVersion(p);
}

/** On open: keep the state you start from (unless the newest snapshot already is it). */
export async function snapshotOnOpen(p: Project) {
  try {
    const newest = (await listVersions(p.id))[0];
    if (newest && newest.projectVersion === p.version) { lastAuto.set(p.id, { at: Date.now(), version: p.version }); return; }
  } catch { return; }
  await saveVersion(p, undefined, true);
}

export async function versionsOf(projectId: string): Promise<VersionRec[]> {
  try { return await listVersions(projectId); } catch { return []; }
}

export async function removeVersion(id: string) { await deleteVersion(id); notify(); }
export async function renameVersion(v: VersionRec, label: string) { await putVersion({ ...v, label: label.trim() || undefined, auto: !label.trim() && v.auto }); notify(); }

/** The project to load when restoring: the old content, keeping this project's id, entries inbox and outbox. */
export function restoredProject(current: Project, v: VersionRec): Project {
  return { ...v.project, id: current.id, version: current.version + 1, data: { ...v.project.data, submissions: current.data.submissions, outbox: current.data.outbox } };
}
