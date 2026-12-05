import { create } from "zustand";
import type { LibraryItem } from "../../../../packages/core/src/index.ts";
import { getBlob, putBlob } from "../db.ts";
// JXCode Cloud hands its helpers over (cloud.ts → here), so the studio store can use this without a module loop.
type Api = (path: string, init?: { method?: string; body?: unknown; raw?: Blob }) => Promise<Response>;
let cloud: { api: Api; signedIn: () => boolean } | null = null;
export function useCloud(c: { api: Api; signedIn: () => boolean }) { cloud = c; }
export const cloudSignedIn = () => !!cloud?.signedIn();
const cloudApi: Api = (path, init) => { if (!cloud) throw new Error("Sign in to JXCode first"); return cloud.api(path, init); };

/**
 * v2.5f Shared component libraries in JXCode Cloud: your personal library on every device you sign in on, and team
 * libraries shared by email. This device keeps a copy of every item (works offline; inserts are instant) and pulls
 * only what changed. Signed out, the library is this device's alone, as before.
 */
export type LibRole = "viewer" | "editor" | "admin" | "owner";
export interface CloudLib { id: string; name: string; personal: boolean; role: LibRole; owner: { email: string; name: string }; rev: number; updated: number; items: number }
export interface LibMember { email: string; role: LibRole; invited: number }

const ITEMS = "nb.library.v1", REVS = "nb.library.revs", TARGET = "nb.library.target", MIGRATED = "nb.library.migrated";
const read = <T,>(k: string, d: T): T => { try { const v = JSON.parse(localStorage.getItem(k) ?? "null"); return (v ?? d) as T; } catch { return d; } };
const write = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage full */ } };

export const useLibs = create<{ libs: CloudLib[]; target: string; status: "" | "syncing" | "synced" | "error"; error: string; lastSync: number }>(() => ({ libs: [], target: read<string>(TARGET, ""), status: "", error: "", lastSync: 0 }));
/** Library new components publish to (defaults to Personal). */
export function setTarget(id: string) { useLibs.setState({ target: id }); write(TARGET, id); }
export const targetLib = (): CloudLib | undefined => { const { libs, target } = useLibs.getState(); return libs.find((l) => l.id === target && l.role !== "viewer") ?? libs.find((l) => l.personal); };
export const canPublish = (lib: string | undefined) => !lib || ["editor", "admin", "owner"].includes(useLibs.getState().libs.find((l) => l.id === lib)?.role ?? "");

let onItems: ((items: LibraryItem[]) => void) | null = null;
/** The studio store listens so the Add panel / master panel follow along. */
export const onLibraryItems = (fn: (items: LibraryItem[]) => void) => { onItems = fn; };
const localItems = () => read<LibraryItem[]>(ITEMS, []);
const saveItems = (items: LibraryItem[]) => { write(ITEMS, items); onItems?.(items); };

async function j<T>(r: Response): Promise<T> {
  const b = (await r.json().catch(() => ({}))) as T & { message?: string; error?: string };
  if (!r.ok) throw Object.assign(new Error(b.message ?? `JXCode Cloud said ${r.status}`), { status: r.status, body: b });
  return b;
}

/** Everything that changed in every library you're in, into this device's copy. */
export async function syncLibraries(): Promise<void> {
  if (!cloudSignedIn()) return;
  useLibs.setState({ status: "syncing", error: "" });
  try {
    const { libraries } = await j<{ libraries: CloudLib[] }>(await cloudApi("/libraries"));
    useLibs.setState({ libs: libraries });
    await migrateLocal(libraries);
    const revs = read<Record<string, number>>(REVS, {});
    let items = localItems();
    for (const l of libraries) {
      if ((revs[l.id] ?? 0) >= l.rev) continue;
      const d = await j<{ rev: number; items: { id: string; version: number; updated: number; by: string; deleted: boolean; data?: LibraryItem }[] }>(await cloudApi(`/libraries/${l.id}/items?since=${revs[l.id] ?? 0}`));
      for (const it of d.items) {
        items = items.filter((x) => !(x.id === it.id && x.lib === l.id));
        if (!it.deleted && it.data) items.unshift({ ...it.data, id: it.id, version: it.version, updated: it.updated, by: it.by, lib: l.id });
      }
      revs[l.id] = d.rev;
    }
    // Libraries you left (or that were deleted) go from this device too; device-only items stay.
    const ids = new Set(libraries.map((l) => l.id));
    items = items.filter((x) => !x.lib || ids.has(x.lib));
    for (const k of Object.keys(revs)) if (!ids.has(k)) delete revs[k];
    write(REVS, revs);
    saveItems(items);
    useLibs.setState({ status: "synced", lastSync: Date.now() });
  } catch (e) { useLibs.setState({ status: "error", error: (e as Error).message }); }
}

/** The first sync on this device: components published before signing in move into Personal. */
async function migrateLocal(libraries: CloudLib[]): Promise<void> {
  if (localStorage.getItem(MIGRATED)) return;
  const personal = libraries.find((l) => l.personal);
  if (!personal) return;
  const local = localItems().filter((x) => !x.lib);
  for (const it of local) { try { await publishItem({ ...it }, personal.id, 0, true); } catch { /* next sync */ } }
  if (local.length) saveItems(localItems().filter((x) => x.lib || !local.some((l) => l.id === x.id)));
  localStorage.setItem(MIGRATED, "1");
}

async function pushFiles(item: LibraryItem, lib: string) {
  const ids = item.assets.map((a) => a.id).filter((id) => /^[A-Za-z0-9_.-]{3,80}$/.test(id));
  if (!ids.length) return;
  const { have } = await j<{ have: string[] }>(await cloudApi(`/libraries/${lib}/files`, { method: "POST", body: { ids } }));
  for (const id of ids) {
    if (have.includes(id)) continue;
    const blob = await getBlob(id).catch(() => undefined);
    if (blob) await j(await cloudApi(`/libraries/${lib}/files/${encodeURIComponent(id)}`, { method: "PUT", raw: blob }));
  }
}
/** Before inserting: the files its masters use, from the library (when this device doesn't have them). */
export async function pullFiles(item: LibraryItem): Promise<void> {
  if (!item.lib || !cloudSignedIn()) return;
  for (const a of item.assets) {
    if (await getBlob(a.id).catch(() => undefined)) continue;
    const r = await cloudApi(`/libraries/${item.lib}/files/${encodeURIComponent(a.id)}`).catch(() => null);
    if (r?.ok) await putBlob(a.id, await r.blob());
  }
}

/** Publish (base = the version it was packed on top of; 409 = someone published since). Returns the server's item. */
export async function publishItem(item: LibraryItem, lib: string, base: number, force = false): Promise<LibraryItem> {
  await pushFiles(item, lib);
  const { lib: _l, by: _b, ...data } = item;
  const r = await cloudApi(`/libraries/${lib}/items/${encodeURIComponent(item.id)}`, { method: "PUT", body: { name: item.name, data, base, force } });
  const { item: got } = await j<{ item: { version: number; updated: number; by: string } }>(r);
  const out: LibraryItem = { ...item, version: got.version, updated: got.updated, by: got.by, lib };
  saveItems([out, ...localItems().filter((x) => !(x.id === out.id && x.lib === lib) && !(x.id === out.id && !x.lib))]);
  return out;
}
export async function unpublishItem(item: LibraryItem): Promise<void> {
  if (item.lib) await j(await cloudApi(`/libraries/${item.lib}/items/${encodeURIComponent(item.id)}`, { method: "DELETE" }));
  saveItems(localItems().filter((x) => !(x.id === item.id && x.lib === item.lib)));
}

// ---- library management (team libraries) ----
export async function createLibrary(name: string): Promise<CloudLib> {
  const { library } = await j<{ library: CloudLib }>(await cloudApi("/libraries", { method: "POST", body: { name } }));
  useLibs.setState({ libs: [...useLibs.getState().libs, library] });
  return library;
}
export async function renameLibrary(id: string, name: string) { await j(await cloudApi(`/libraries/${id}`, { method: "PATCH", body: { name } })); await syncLibraries(); }
export async function removeLibrary(id: string) { await j(await cloudApi(`/libraries/${id}`, { method: "DELETE" })); if (useLibs.getState().target === id) setTarget(""); await syncLibraries(); }
export const listMembers = async (id: string) => (await j<{ members: LibMember[] }>(await cloudApi(`/libraries/${id}/members`))).members;
export const shareLibrary = async (id: string, email: string, role: Exclude<LibRole, "owner">) => (await j<{ members: LibMember[] }>(await cloudApi(`/libraries/${id}/members`, { method: "POST", body: { email, role } }))).members;
export const unshareLibrary = async (id: string, email: string) => (await j<{ members: LibMember[] }>(await cloudApi(`/libraries/${id}/members/${encodeURIComponent(email)}`, { method: "DELETE" }))).members;

/** Signed out: team / personal items leave this device (device-only ones stay). */
export function dropCloudItems() {
  const items = localItems();
  if (!items.some((x) => x.lib)) return;
  saveItems(items.filter((x) => !x.lib));
  localStorage.removeItem(REVS);
  useLibs.setState({ libs: [], status: "" });
}
let timer: ReturnType<typeof setInterval> | null = null;
/** Sync now, every minute while signed in, and when the window comes back. */
export function startLibrarySync() {
  if (typeof window === "undefined" || timer) return;
  void syncLibraries();
  timer = setInterval(() => { if (!cloudSignedIn()) dropCloudItems(); else if (document.visibilityState === "visible") void syncLibraries(); }, 60_000);
  window.addEventListener("focus", () => { if (cloudSignedIn()) void syncLibraries(); else dropCloudItems(); });
}
// Test / debug handle, like window.__nbStudio.
if (typeof window !== "undefined") (window as unknown as { __jxcodeLibs?: unknown }).__jxcodeLibs = { useLibs, setTarget, syncLibraries };
