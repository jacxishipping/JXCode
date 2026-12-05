import { create } from "zustand";
import type { Project } from "../../../../packages/core/src/index.ts";
import { localProject, localProjectMeta, onProjectDeleted, onProjectSaved, storeLocalProject, useStudio, viewOnly } from "../state.ts";
import { getBlob, putBlob, putVersion } from "../db.ts";
import { connectAuthorize, connectBase } from "../integrations/oneclick.ts";
import { collabActive, collabNudge } from "./collab.ts";
import { startLibrarySync, syncLibraries, useCloud } from "./libraries.ts";

/**
 * JXCode accounts + JXCode Cloud (v1.0g). Sign in to JXCode with Google (JXCode's own Google project, through JXCode Connect);
 * projects and uploaded files then live in JXCode's own database as well as on this device, so they follow you to
 * every computer and phone. Local-first: the studio keeps working offline and catches up later.
 *
 * - Every local save is uploaded a moment later (one at a time per project).
 * - Projects saved on another device show up on Home; they download when opened, or when the local copy is older
 *   and untouched. If both sides changed, this device's copy wins and the other is kept as a saved version.
 * - Uploaded images and fonts go up once (by id) and come down when a project needs them.
 */

export interface CloudProfile { photo: string; role: string; goals: string[]; experience: string; country: string; bio: string }
export interface CloudUser { id: string; email: string; name: string; picture: string; created?: number; username?: string; onboarded?: boolean; profile?: CloudProfile }
/** The picture to show: the photo they chose, else their Google picture. */
export const avatarOf = (u: CloudUser | null | undefined) => u?.profile?.photo || u?.picture || "";
export interface CloudProject { id: string; name: string; rev: number; updated: number; size: number }
/** v1.3a: a project someone shared with this account. */
export type ShareRole = "viewer" | "editor" | "admin";
export interface SharedProject extends CloudProject { owner: string; ownerName: string; ownerEmail: string; role: ShareRole }
export interface ShareMember { email: string; role: ShareRole; name: string; picture: string; joined: boolean; invited: number }
type Status = "signed-out" | "signing-in" | "syncing" | "synced" | "offline" | "error";
interface AccountState { user: CloudUser | null; status: Status; error: string; cloudOnly: CloudProject[]; sharedOnly: SharedProject[]; lastSync: number; view: "" | "profile"; usage: { projects: number; bytes: number; limit: number } | null }

const LS = "nb.account";
const REVS = "nb.cloud.revs";
interface Saved { session: string; user: CloudUser; base: string }
const read = <T,>(k: string, d: T): T => { try { return { ...(d as object), ...JSON.parse(localStorage.getItem(k) ?? "null") } as T; } catch { return d; } };
const saved = (): Saved | null => { try { const s = JSON.parse(localStorage.getItem(LS) ?? "null") as Saved | null; return s?.session ? s : null; } catch { return null; } };
/** Per project: the server rev this device last saw, and the local save time it matched. */
type Revs = Record<string, { rev: number; at: number }>;
const revs = (): Revs => read<Revs>(REVS, {});
const setRev = (id: string, rev: number, at: number) => { const r = revs(); r[id] = { rev, at }; localStorage.setItem(REVS, JSON.stringify(r)); };

export const useAccount = create<AccountState>(() => ({ user: saved()?.user ?? null, status: saved() ? "synced" : "signed-out", error: "", cloudOnly: [], sharedOnly: [], lastSync: 0, view: "", usage: null }));

/** v1.3a: local copies of shared projects: whose they are + this account's role ("gone" = no longer shared: never uploads). */
const SHARED = "nb.cloud.shared";
type SharedInfo = { owner: string; ownerName: string; role: ShareRole | "gone" };
const sharedMap = (): Record<string, SharedInfo> => read<Record<string, SharedInfo>>(SHARED, {});
const setShared = (id: string, v: SharedInfo | null) => { const m = sharedMap(); if (v) m[id] = v; else delete m[id]; localStorage.setItem(SHARED, JSON.stringify(m)); };
export const sharedInfo = (id: string): SharedInfo | null => sharedMap()[id] ?? null;
/** Viewers (and projects no longer shared) open read-only. */
viewOnly.check = (id: string) => { const s = sharedMap()[id]; return !!s && (s.role === "viewer" || s.role === "gone"); };
const projPath = (id: string) => { const s = sharedMap()[id]; return s ? `/shared/${encodeURIComponent(s.owner)}/${encodeURIComponent(id)}` : `/projects/${encodeURIComponent(id)}`; };
const filesPath = (id: string) => { const s = sharedMap()[id]; return s ? `/shared/${encodeURIComponent(s.owner)}/${encodeURIComponent(id)}/files` : "/files"; };
const patch = (p: Partial<AccountState>) => useAccount.setState(p);

/** v2.5f also used by the shared library sync. */
export const cloudApi = (path: string, init: { method?: string; body?: unknown; raw?: Blob } = {}) => api(path, init);
export const cloudSignedIn = () => !!saved();
useCloud({ api: (path, init) => api(path, init ?? {}), signedIn: () => !!saved() });
startLibrarySync();
async function api(path: string, init: { method?: string; body?: unknown; raw?: Blob } = {}): Promise<Response> {
  const s = saved();
  if (!s) throw new Error("Sign in to JXCode first");
  const headers: Record<string, string> = { Authorization: `Bearer ${s.session}`, Accept: "application/json" };
  if (init.raw) headers["Content-Type"] = init.raw.type || "application/octet-stream";
  else if (init.body !== undefined) headers["Content-Type"] = "application/json";
  const r = await fetch(`${s.base}/account${path}`, { method: init.method ?? "GET", headers, ...(init.raw ? { body: init.raw } : init.body !== undefined ? { body: JSON.stringify(init.body) } : {}) });
  if (r.status === 401) { localStorage.removeItem(LS); patch({ user: null, status: "signed-out", cloudOnly: [], error: "Signed out of JXCode: sign in again to sync" }); throw new Error("Signed out"); }
  return r;
}

/** v2.8a: the sign-in sheet (email + password, invites; Google for admins). signInToJxcode() opens it and resolves when it closes. */
export const useSignIn = create<{ open: boolean; mode: "signin" | "signup"; invite: string }>(() => ({ open: false, mode: "signin", invite: inviteFromUrl() }));
let signInDone: (() => void)[] = [];
function inviteFromUrl(): string {
  try {
    const q = new URLSearchParams(location.search).get("invite");
    if (q) { sessionStorage.setItem("nb.invite", q); return q; }
    return sessionStorage.getItem("nb.invite") ?? "";
  } catch { return ""; }
}
export function closeSignIn(): void { useSignIn.setState({ open: false }); const d = signInDone; signInDone = []; for (const f of d) f(); }
/** Opens JXCode's sign-in sheet. Resolves once the person signed in or closed it. */
export function signInToJxcode(mode?: "signin" | "signup"): Promise<void> {
  if (saved()) return Promise.resolve();
  useSignIn.setState({ open: true, mode: mode ?? (useSignIn.getState().invite ? "signup" : "signin") });
  return new Promise((r) => signInDone.push(r));
}
async function finishSignIn(base: string, b: { session?: string; user?: CloudUser }): Promise<void> {
  if (!b.session || !b.user) throw new Error("Sign-in didn't finish");
  localStorage.setItem(LS, JSON.stringify({ session: b.session, user: b.user, base } satisfies Saved));
  localStorage.removeItem(REVS);
  try { sessionStorage.removeItem("nb.invite"); } catch { /* fine */ }
  useSignIn.setState({ invite: "" });
  void syncLibraries();
  patch({ user: b.user, status: "syncing", error: "" });
  useStudio.getState().flash(`Signed in as ${b.user.email}`);
  closeSignIn();
  await syncAll();
}
/** Sign in to JXCode with Google or LINUX DO. Call straight from a click (the sign-in window opens first). */
export async function signInWithProvider(provider: "google" | "linuxdo", invite = ""): Promise<void> {
  patch({ status: "signing-in", error: "" });
  try {
    const a = await connectAuthorize(provider === "google" ? { provider, scopes: ["openid", "email", "profile"], name: "Google", purpose: "account" } : { provider, scopes: [], name: "LINUX DO", purpose: "account" });
    const r = await fetch(`${a.base}/account/session`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ provider, state: a.state, code: a.code, verifier: a.verifier, ...(invite ? { invite } : {}) }) });
    const b = (await r.json().catch(() => ({}))) as { session?: string; user?: CloudUser; message?: string; error?: string };
    if (!r.ok || !b.session || !b.user) throw Object.assign(new Error(b.message ?? `Sign-in didn't finish (${r.status})`), { code: b.error ?? "" });
    await finishSignIn(a.base, b);
  } catch (e) { patch({ status: saved() ? "error" : "signed-out", error: "" }); throw e; }
}
export const signInWithGoogle = () => signInWithProvider("google");
export interface AccessConfig { email: boolean; inviteOnly: boolean; domains: string[]; google: "admins" | "everyone"; full: boolean; mail: boolean; linuxdo?: boolean; linuxdoNoInvite?: boolean }
export async function accessConfig(): Promise<AccessConfig> {
  const r = await fetch(`${connectBase()}/account/config`, { headers: { Accept: "application/json" } });
  if (!r.ok) throw new Error(`JXCode's server didn't answer (${r.status})`);
  return (await r.json()) as AccessConfig;
}
/** v2.8a email steps: signup (sends a code) → verify; signin; forgot (sends a code) → reset. */
export async function emailStep(step: "signup" | "verify" | "signin" | "forgot" | "reset", body: Record<string, string>): Promise<void> {
  const base = connectBase();
  const r = await fetch(`${base}/account/email/${step}`, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(body) });
  const b = (await r.json().catch(() => ({}))) as { session?: string; user?: CloudUser; message?: string; error?: string };
  if (!r.ok) throw Object.assign(new Error(b.message ?? `That didn't work (${r.status})`), { code: b.error ?? "" });
  if (b.session) await finishSignIn(base, b);
}
export async function checkInvite(code: string): Promise<{ ok: boolean; message?: string }> {
  const r = await fetch(`${connectBase()}/account/invite?code=${encodeURIComponent(code)}`);
  return (await r.json().catch(() => ({ ok: false }))) as { ok: boolean; message?: string };
}
export interface MyInvites { invites: { code: string; link: string; uses: number; maxUses: number; used: boolean }[]; inviteOnly: boolean; hasPassword: boolean }
export async function myInvites(): Promise<MyInvites> {
  const r = await api("/invites");
  if (!r.ok) throw new Error(`Couldn't load your invites (${r.status})`);
  return (await r.json()) as MyInvites;
}
export async function changePassword(current: string, password: string): Promise<void> {
  const r = await api("/password", { method: "PUT", body: { current, password } });
  const b = (await r.json().catch(() => ({}))) as { message?: string };
  if (!r.ok) throw new Error(b.message ?? `Couldn't change it (${r.status})`);
}

function keepUser(u: CloudUser) {
  const s = saved();
  if (s) localStorage.setItem(LS, JSON.stringify({ ...s, user: u } satisfies Saved));
  patch({ user: u });
}

/** Fresh profile + storage numbers from JXCode's server. */
export async function refreshMe(): Promise<void> {
  if (!saved()) return;
  try {
    const r = await api("/me");
    if (!r.ok) return;
    const b = (await r.json()) as { user: CloudUser; usage: AccountState["usage"] };
    keepUser(b.user);
    patch({ usage: b.usage });
  } catch { /* offline: keep the saved copy */ }
}

export interface ProfileInput { name: string; username: string; photo: string; role: string; goals: string[]; experience: string; country: string; bio: string }
/** The welcome survey + profile edits. */
export async function saveProfile(p: ProfileInput): Promise<CloudUser> {
  const r = await api("/profile", { method: "PUT", body: p });
  const b = (await r.json().catch(() => ({}))) as { user?: CloudUser; message?: string };
  if (!r.ok || !b.user) throw new Error(b.message ?? `Couldn't save (${r.status})`);
  keepUser(b.user);
  return b.user;
}
export async function usernameFree(u: string): Promise<{ ok: boolean; message?: string }> {
  try { return (await (await api(`/username?u=${encodeURIComponent(u)}`)).json()) as { ok: boolean; message?: string }; } catch { return { ok: true }; }
}

/** A square profile photo as text (a small JPEG data URL), so it lives in the database with the profile. */
export async function photoToText(file: Blob, size = 256): Promise<string> {
  const bmp = await createImageBitmap(file);
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const s = Math.min(bmp.width, bmp.height);
  c.getContext("2d")!.drawImage(bmp, (bmp.width - s) / 2, (bmp.height - s) / 2, s, s, 0, 0, size, size);
  bmp.close?.();
  for (const q of [0.86, 0.75, 0.6, 0.45]) { const d = c.toDataURL("image/jpeg", q); if (d.length < 300_000) return d; }
  throw new Error("That photo is too big");
}

export async function signOutOfJxcode(everywhere = false): Promise<void> {
  try { await api("/signout", { method: "POST", body: { everywhere } }); } catch { /* already out */ }
  localStorage.removeItem(LS);
  localStorage.removeItem(REVS);
  localStorage.removeItem(SHARED);
  patch({ user: null, status: "signed-out", cloudOnly: [], sharedOnly: [], error: "", view: "" });
}

// ---------------------------------------------------------------- files

const assetIds = (p: Project) => (p.assets ?? []).map((a) => a.id).filter((id) => /^[A-Za-z0-9_.-]{4,120}$/.test(id));
async function pushFiles(p: Project): Promise<void> {
  const ids = assetIds(p);
  if (!ids.length) return;
  const fp = filesPath(p.id);
  const have = new Set(((await (await api(`${fp}/check`, { method: "POST", body: { ids } })).json()) as { have?: string[] }).have ?? []);
  for (const id of ids) {
    if (have.has(id)) continue;
    const blob = await getBlob(id).catch(() => undefined);
    if (blob) await api(`${fp}/${encodeURIComponent(id)}`, { method: "PUT", raw: blob });
  }
}
async function pullFiles(p: Project): Promise<void> {
  for (const id of assetIds(p)) {
    if (await getBlob(id).catch(() => undefined)) continue;
    const r = await api(`${filesPath(p.id)}/${encodeURIComponent(id)}`);
    if (r.ok) await putBlob(id, await r.blob());
  }
}

// ---------------------------------------------------------------- projects

const queue = new Map<string, ReturnType<typeof setTimeout>>();
const busy = new Set<string>();

/** Upload one project. A newer copy on the server (another device) is kept as a version here, then replaced. */
async function push(id: string): Promise<void> {
  if (busy.has(id)) { schedule(id, 1500); return; }
  const p = localProject(id);
  const meta = localProjectMeta().find((x) => x.id === id);
  if (!p || !meta || !saved()) return;
  const sh = sharedMap()[id];
  if (sh && sh.role === "gone") return;
  busy.add(id);
  patch({ status: "syncing" });
  try {
    await pushFiles(p);
    const base = revs()[id]?.rev ?? 0;
    let r = await api(projPath(id), { method: "PUT", body: { name: p.name, data: p, base } });
    if (r.status === 409 && collabActive(id)) r = await api(projPath(id), { method: "PUT", body: { name: p.name, data: p, base, force: true } });
    if (r.status === 409) {
      const theirs = await api(projPath(id));
      if (theirs.ok) {
        const t = (await theirs.json()) as CloudProject & { data: Project };
        await putVersion({ id: `ver_cloud_${t.rev}_${Date.now().toString(36)}`, projectId: id, created: t.updated, label: "From another device (before sync)", auto: false, pages: t.data.pages?.length ?? 0, size: t.size, projectVersion: t.data.version ?? 0, project: t.data }).catch(() => undefined);
      }
      r = await api(projPath(id), { method: "PUT", body: { name: p.name, data: p, base, force: true } });
    }
    if (sh && (r.status === 403 || r.status === 404)) { setShared(id, { ...sh, role: r.status === 403 ? "viewer" : "gone" }); setRev(id, revs()[id]?.rev ?? 0, meta.updated); patch({ status: "synced" }); return; }
    if (!r.ok) throw new Error(((await r.json().catch(() => ({}))) as { message?: string }).message ?? `JXCode Cloud said ${r.status}`);
    const m = (await r.json()) as CloudProject;
    setRev(id, m.rev, meta.updated);
    collabNudge(id);
    patch({ status: "synced", error: "", lastSync: Date.now(), cloudOnly: useAccount.getState().cloudOnly.filter((x) => x.id !== id) });
  } catch (e) {
    if ((e as Error).message !== "Signed out") patch({ status: navigator.onLine === false ? "offline" : "error", error: (e as Error).message });
    if (saved()) schedule(id, 30_000);
  } finally { busy.delete(id); }
}
function schedule(id: string, ms = 2500) {
  clearTimeout(queue.get(id));
  queue.set(id, setTimeout(() => { queue.delete(id); void push(id); }, ms));
}

/** Bring everything in line: upload local changes, refresh untouched local copies, list projects only in the cloud. */
export async function syncAll(): Promise<void> {
  if (!saved()) return;
  patch({ status: "syncing" });
  try {
    const own = ((await (await api("/projects")).json()) as { projects: CloudProject[] }).projects;
    const shared = ((await (await api("/shared")).json().catch(() => ({ projects: [] }))) as { projects?: SharedProject[] }).projects ?? [];
    // Roles can change on the server: keep the local map in step (removed → "gone", read-only from now on).
    const m = sharedMap();
    for (const sp of shared) setShared(sp.id, { owner: sp.owner, ownerName: sp.ownerName, role: sp.role });
    for (const id of Object.keys(m)) if (!shared.some((x) => x.id === id) && m[id]!.role !== "gone") setShared(id, { ...m[id]!, role: "gone" });
    const list: CloudProject[] = [...own, ...shared];
    const local = new Map(localProjectMeta().map((x) => [x.id, x]));
    const r = revs();
    for (const c of list) {
      const l = local.get(c.id);
      if (!l) continue;
      const seen = r[c.id];
      const localChanged = !seen || l.updated > seen.at;
      if (c.rev > (seen?.rev ?? 0) && !localChanged) {
        const got = await api(projPath(c.id));
        if (got.ok) {
          const t = (await got.json()) as CloudProject & { data: Project };
          if (useStudio.getState().project?.id !== c.id) { storeLocalProject(t.data, t.updated); await pullFiles(t.data); setRev(c.id, t.rev, t.updated); }
        }
      }
    }
    for (const l of local.values()) {
      const c = list.find((x) => x.id === l.id);
      const seen = r[l.id];
      if (!c || !seen || l.updated > seen.at) await push(l.id);
    }
    patch({ cloudOnly: own.filter((c) => !local.has(c.id)), sharedOnly: shared.filter((c) => !local.has(c.id)), status: "synced", error: "", lastSync: Date.now() });
    if (useStudio.getState().screen === "home") useStudio.setState({ projects: JSON.parse(localStorage.getItem("nb.projects.v1") || "[]") });
  } catch (e) { if ((e as Error).message !== "Signed out") patch({ status: navigator.onLine === false ? "offline" : "error", error: (e as Error).message }); }
}

/** Open a project that so far only lives in JXCode Cloud (saved on another device). */
export async function openFromCloud(id: string): Promise<void> {
  const r = await api(`/projects/${encodeURIComponent(id)}`);
  if (!r.ok) throw new Error("That project isn't in JXCode Cloud any more");
  const t = (await r.json()) as CloudProject & { data: Project };
  await pullFiles(t.data);
  storeLocalProject(t.data, t.updated);
  setRev(id, t.rev, t.updated);
  patch({ cloudOnly: useAccount.getState().cloudOnly.filter((x) => x.id !== id) });
  useStudio.getState().open(t.data);
}

/** v2.5f an address points at a project that isn't on this device: your JXCode Cloud copy, or one shared with you. */
export async function openByRoute(id: string): Promise<boolean> {
  if (!saved()) return false;
  try { await openFromCloud(id); return true; } catch { /* not yours: maybe shared */ }
  for (let i = 0; i < 40; i++) {
    const sp = useAccount.getState().sharedOnly.find((x) => x.id === id);
    if (sp) { try { await openShared(sp); return true; } catch { return false; } }
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
}

/** v1.3a: open a project someone shared with you. */
export async function openShared(sp: SharedProject): Promise<void> {
  setShared(sp.id, { owner: sp.owner, ownerName: sp.ownerName, role: sp.role });
  const r = await api(projPath(sp.id));
  if (!r.ok) { setShared(sp.id, null); throw new Error("That project isn't shared with you any more"); }
  const t = (await r.json()) as CloudProject & { data: Project };
  await pullFiles(t.data);
  storeLocalProject(t.data, t.updated);
  setRev(sp.id, t.rev, t.updated);
  patch({ sharedOnly: useAccount.getState().sharedOnly.filter((x) => x.id !== sp.id) });
  useStudio.getState().open(t.data);
}
/** People on a project (own or shared). The owner's project must be in JXCode Cloud first. */
export async function shareList(id: string): Promise<{ owner: { email: string; name: string; picture: string }; members: ShareMember[]; role: string }> {
  const r = await api(`${projPath(id)}/members`);
  const b = (await r.json().catch(() => ({}))) as { message?: string };
  if (!r.ok) throw new Error(r.status === 404 ? "Save this project to JXCode Cloud first (sign in and it syncs automatically)" : b.message ?? `JXCode Cloud said ${r.status}`);
  return b as never;
}
export async function shareAdd(id: string, email: string, role: ShareRole): Promise<ShareMember[]> {
  const r = await api(`${projPath(id)}/members`, { method: "POST", body: { email, role } });
  const b = (await r.json().catch(() => ({}))) as { members?: ShareMember[]; message?: string };
  if (!r.ok) throw new Error(b.message ?? `JXCode Cloud said ${r.status}`);
  return b.members ?? [];
}
export async function shareRemove(id: string, email: string): Promise<ShareMember[] | null> {
  const r = await api(`${projPath(id)}/members/${encodeURIComponent(email)}`, { method: "DELETE" });
  const b = (await r.json().catch(() => ({}))) as { members?: ShareMember[]; left?: boolean; message?: string };
  if (!r.ok) throw new Error(b.message ?? `JXCode Cloud said ${r.status}`);
  if (b.left) { setShared(id, { ...(sharedMap()[id] ?? { owner: "", ownerName: "" }), role: "gone" }); return null; }
  return b.members ?? [];
}
/** v1.3b: what the live-editing client needs to join a room. */
export const collabAuth = (): { base: string; session: string; uid: string } | null => { const s = saved(); return s ? { base: s.base, session: s.session, uid: s.user.id } : null; };
/** Upload now (the Share sheet needs the project in JXCode Cloud before inviting). */
export async function pushNow(id: string): Promise<void> { await push(id); }

/** Remove from JXCode Cloud too (Home → delete). */
async function removeRemote(id: string) {
  if (!saved()) return;
  // v2.5d an upload still on its way would bring the project back: cancel queued ones, let a running one land first.
  clearTimeout(queue.get(id)); queue.delete(id);
  for (let i = 0; i < 300 && busy.has(id); i++) await new Promise((r) => setTimeout(r, 100));
  if (sharedMap()[id]) { setShared(id, null); const r = revs(); delete r[id]; localStorage.setItem(REVS, JSON.stringify(r)); return; } // only this device's copy goes
  try { await api(`/projects/${encodeURIComponent(id)}`, { method: "DELETE" }); } catch { /* next sync */ }
  const r = revs(); delete r[id]; localStorage.setItem(REVS, JSON.stringify(r));
}

/** v2.5d deleting the account deletes everything: on JXCode Connect (projects, profile, sites, databases, analytics,
 * push, plugins, places in shared projects, connected services) and on this device (every project + branch, versions,
 * files, agent chats + keys, connection secrets). Then JXCode starts fresh. */
export async function deleteJxcodeAccount(confirmEmail: string): Promise<void> {
  const { deviceVaultKeys, wipeDevice } = await import("./wipe.ts");
  const vaultKeys = await deviceVaultKeys().catch(() => [] as string[]);
  const r = await api("/delete", { method: "POST", body: { confirm: confirmEmail, vaultKeys } });
  if (!r.ok) throw new Error(((await r.json().catch(() => ({}))) as { message?: string }).message ?? "Couldn't delete the account");
  // Keys held for other Connect servers (a project's own connectUrl) are revoked there too.
  const base = cloudBase();
  await Promise.all(vaultKeys.map((k) => fetch(`${base}/vault/revoke`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: k }), signal: AbortSignal.timeout(4000) }).catch(() => undefined)));
  patch({ user: null, status: "signed-out", cloudOnly: [], view: "", usage: null });
  useStudio.setState({ projects: [], project: null });
  await wipeDevice();
  try { sessionStorage.setItem("jxcode.deleted", "1"); } catch { /* private mode */ }
  location.reload();
}

export const cloudBase = () => saved()?.base ?? connectBase();

if (typeof window !== "undefined") {
  onProjectSaved.add((p) => { if (saved()) schedule(p.id); });
  onProjectDeleted.add((id) => void removeRemote(id));
  window.addEventListener("online", () => void syncAll());
  if (saved()) setTimeout(() => { void refreshMe(); void syncAll(); }, 1200);
  try { if (sessionStorage.getItem("jxcode.deleted")) { sessionStorage.removeItem("jxcode.deleted"); setTimeout(() => useStudio.getState().flash("Your JXCode account and everything in it is deleted"), 600); } } catch { /* private mode */ }
}

/** JXCode Analytics (v1.0l): owner-only calls on the Connect server the account lives on. */
export async function analyticsApi<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const s = saved();
  if (!s) throw new Error("Sign in to JXCode first");
  const r = await fetch(`${s.base}/a${path}`, { method: init.method ?? "GET", headers: { Authorization: `Bearer ${s.session}`, Accept: "application/json", ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}) }, ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}) });
  const j = (await r.json().catch(() => ({}))) as T & { message?: string };
  if (r.status === 401) { localStorage.removeItem(LS); patch({ user: null, status: "signed-out" }); throw new Error("Signed out of JXCode: sign in again"); }
  if (!r.ok) throw new Error(j.message || `Analytics answered ${r.status}`);
  return j;
}

/** v1.0p plugin marketplace on the Connect server the account lives on (reads work signed out). */
export async function pluginsApi<T>(path: string, init: { method?: string; body?: unknown; auth?: boolean } = {}): Promise<T> {
  const s = saved();
  const base = (s?.base ?? connectBase() ?? "").replace(/\/+$/, "");
  if (!base) throw new Error("Add a JXCode Connect server (Agents → Connect server) to use the marketplace");
  if (init.auth && !s) throw new Error("Sign in to JXCode first");
  const r = await fetch(`${base}/plugins${path}`, { method: init.method ?? "GET", headers: { Accept: "application/json", ...(s && (init.auth || init.method) ? { Authorization: `Bearer ${s.session}` } : {}), ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}) }, ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}) });
  const j = (await r.json().catch(() => ({}))) as T & { message?: string };
  if (r.status === 401 && s) { localStorage.removeItem(LS); patch({ user: null, status: "signed-out" }); throw new Error("Signed out of JXCode: sign in again"); }
  if (!r.ok) throw new Error(j.message || `The marketplace answered ${r.status}`);
  return j;
}
export const marketBase = () => (saved()?.base ?? connectBase() ?? "").replace(/\/+$/, "");

/** v1.1a JXCode Hosting on the account's Connect server. */
export async function hostApi<T>(path: string, init: { method?: string; body?: unknown; raw?: Uint8Array } = {}): Promise<T> {
  const s = saved();
  if (!s) throw new Error("Sign in to JXCode to publish");
  const r = await fetch(`${s.base}/host${path}`, { method: init.method ?? "GET", headers: { Authorization: `Bearer ${s.session}`, Accept: "application/json", ...(init.raw ? { "Content-Type": "application/zip" } : init.body !== undefined ? { "Content-Type": "application/json" } : {}) }, ...(init.raw ? { body: init.raw as BodyInit } : init.body !== undefined ? { body: JSON.stringify(init.body) } : {}) });
  const j = (await r.json().catch(() => ({}))) as T & { message?: string };
  if (r.status === 401) { localStorage.removeItem(LS); patch({ user: null, status: "signed-out" }); throw new Error("Signed out of JXCode: sign in again"); }
  if (!r.ok) throw new Error(j.message || `Hosting answered ${r.status}`);
  return j;
}

/** v1.1k-3: a push key for this project from the account's Connect server (its token store for apps without a database). */
export async function mintPushKey(projectId: string): Promise<string> {
  const s = saved();
  if (!s) throw new Error("Sign in to JXCode to keep push tokens in JXCode Connect");
  const r = await fetch(`${s.base}/push/keys`, { method: "POST", headers: { Authorization: `Bearer ${s.session}`, "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ project: projectId }) });
  const j = (await r.json().catch(() => ({}))) as { key?: string; message?: string };
  if (!r.ok || !j.key) throw new Error(j.message || `JXCode Connect answered ${r.status}`);
  return j.key;
}
export const signedInBase = () => saved()?.base ?? "";
