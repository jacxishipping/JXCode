import { create } from "zustand";
import { apply, diff, type Op, type Project } from "../../../../packages/core/src/index.ts";
import { persistProject, useStudio } from "../state.ts";
import { collabAuth, sharedInfo } from "./cloud.ts";

/**
 * v1.3b live multiplayer client. While a cloud project is open, the tab joins its room on JXCode Connect: everyone's
 * edits arrive as JSON patches (applied straight onto the open project, no undo step) and this tab's edits go out the
 * same way, batched every ~60 ms. Presence: who's here, which page, which layer they have selected.
 */
export interface Peer { client: string; uid: string; email: string; name: string; picture: string; color: string; role: string; page: string; selected: string | null; since: number }
interface CollabState { status: "off" | "connecting" | "live" | "error"; you: Peer | null; peers: Peer[]; projectId: string }
export const useCollab = create<CollabState>(() => ({ status: "off", you: null, peers: [], projectId: "" }));
const set = (p: Partial<CollabState>) => useCollab.setState(p);

const CLIENT = (() => { const a = new Uint8Array(12); crypto.getRandomValues(a); return Array.from(a, (b) => b.toString(16).padStart(2, "0")).join(""); })();
let room: { id: string; owner: string; abort: AbortController; last: Project; queue: Op[]; timer: ReturnType<typeof setTimeout> | null; viewer: boolean } | null = null;
let applying = false;
let retry: ReturnType<typeof setTimeout> | null = null;

/** Is someone else editing this project with us right now? (Cloud saves then skip "kept as a version" on conflicts.) */
export const collabActive = (id: string) => !!room && room.id === id && useCollab.getState().status === "live" && useCollab.getState().peers.length > 0;

async function post(body: Record<string, unknown>): Promise<boolean> {
  const a = collabAuth();
  if (!a || !room) return false;
  try {
    const r = await fetch(`${a.base}/account/collab/${encodeURIComponent(room.owner)}/${encodeURIComponent(room.id)}`, { method: "POST", headers: { Authorization: `Bearer ${a.session}`, "Content-Type": "application/json" }, body: JSON.stringify({ client: CLIENT, ...body }) });
    return r.ok;
  } catch { return false; }
}

function onEvent(e: Record<string, unknown>) {
  if (!room) return;
  const st = useCollab.getState();
  switch (e.type) {
    case "hello": set({ status: "live", you: e.you as Peer, peers: (e.peers as Peer[]) ?? [] }); break;
    case "join": set({ peers: [...st.peers.filter((p) => p.client !== (e.peer as Peer).client), e.peer as Peer] }); break;
    case "leave": set({ peers: st.peers.filter((p) => p.client !== e.client) }); break;
    case "presence": set({ peers: st.peers.map((p) => (p.client === (e.peer as Peer).client ? (e.peer as Peer) : p)) }); break;
    case "need-state": { flush(); const p = useStudio.getState().project; if (p && p.id === room.id) void post({ type: "state", to: e.for, project: p }); break; }
    case "state": case "ops": {
      const cur = useStudio.getState().project;
      if (!cur || cur.id !== room.id) break;
      flush();
      const next = e.type === "state" ? (e.project as Project) : apply(cur, (e.ops as Op[]) ?? []);
      if (!next || next.id !== cur.id) break;
      applying = true;
      try {
        const s = useStudio.getState();
        // Keep this person's own page + selection when what they had still exists.
        const pageOk = next.pages.some((p) => p.id === s.pageId) || s.pageId.startsWith("cmp:");
        useStudio.setState({ project: next, ...(pageOk ? {} : { pageId: next.pages[0]!.id, selectedId: null }) });
        room.last = next;
        persistProject(next);
      } finally { applying = false; }
      break;
    }
    case "removed": leave(); useStudio.getState().flash("You no longer have access to this project"); break;
  }
}

function flush() {
  if (!room || !room.queue.length) return;
  if (room.timer) { clearTimeout(room.timer); room.timer = null; }
  const ops = room.queue.splice(0);
  void post({ type: "ops", ops });
}

async function stream(id: string, owner: string, abort: AbortController) {
  const a = collabAuth();
  if (!a) return;
  set({ status: "connecting" });
  const page = useStudio.getState().pageId;
  try {
    const r = await fetch(`${a.base}/account/collab/${encodeURIComponent(owner)}/${encodeURIComponent(id)}/events?client=${CLIENT}&page=${encodeURIComponent(page)}`, { headers: { Authorization: `Bearer ${a.session}`, Accept: "text/event-stream" }, signal: abort.signal });
    if (r.status === 404) { set({ status: "off" }); scheduleRetry(id, 15_000); return; }
    if (!r.ok || !r.body) throw new Error(String(r.status));
    const reader = r.body.getReader();
    const dec = new TextDecoder();
    let buf = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let i: number;
      while ((i = buf.indexOf("\n\n")) >= 0) {
        const chunk = buf.slice(0, i); buf = buf.slice(i + 2);
        const data = chunk.split("\n").filter((l) => l.startsWith("data: ")).map((l) => l.slice(6)).join("\n");
        if (data) { try { onEvent(JSON.parse(data) as Record<string, unknown>); } catch { /* bad event */ } }
      }
    }
    if (!abort.signal.aborted) scheduleRetry(id, 1500);
  } catch {
    if (!abort.signal.aborted) { set({ status: "error" }); scheduleRetry(id, 4000); }
  }
}
function scheduleRetry(id: string, ms: number) {
  if (retry) clearTimeout(retry);
  retry = setTimeout(() => { retry = null; const p = useStudio.getState().project; if (p?.id === id && useStudio.getState().screen === "editor") { leave(); join(p); } }, ms);
}

function join(p: Project) {
  const a = collabAuth();
  if (!a) return;
  const sh = sharedInfo(p.id);
  if (sh?.role === "gone") return;
  const owner = sh ? sh.owner : a.uid;
  const abort = new AbortController();
  room = { id: p.id, owner, abort, last: p, queue: [], timer: null, viewer: sh?.role === "viewer" };
  set({ projectId: p.id, peers: [], you: null });
  void stream(p.id, owner, abort);
}
function leave() {
  if (!room) return;
  flush();
  room.abort.abort();
  room = null;
  set({ status: "off", peers: [], you: null, projectId: "" });
}

/** The project just reached JXCode Cloud (first save): join its room now instead of waiting for the retry. */
export function collabNudge(id: string) {
  if (room?.id !== id || useCollab.getState().status === "live" || useCollab.getState().status === "connecting") return;
  const p = useStudio.getState().project;
  if (p?.id === id) { leave(); join(p); }
}

let started = false;
/** Hook live editing into the studio (once, at boot). */
export function startCollab() {
  if (started || typeof window === "undefined") return;
  started = true;
  let lastPresence = "";
  let presTimer: ReturnType<typeof setTimeout> | null = null;
  useStudio.subscribe((s, prev) => {
    const p = s.project;
    // Open / close / switch projects → join / leave rooms.
    if (s.screen !== "editor" || !p) { if (room) leave(); return; }
    if (!room || room.id !== p.id) { if (room) leave(); if (collabAuth()) join(p); return; }
    // Local edits → patches (remote ones are applied with `applying` set, and skipped here).
    if (p !== prev.project && !applying) {
      const all = diff(room.last, p);
      // Viewers only ever send their comments.
      const ops = room.viewer ? all.filter((o) => o.p[0] === "comments") : all;
      room.last = p;
      if (ops.length) { room.queue.push(...ops); if (!room.timer) room.timer = setTimeout(flush, 60); }
    } else if (p !== prev.project) room.last = p;
    // Presence: page + selection, throttled.
    const pres = `${s.pageId}|${s.selectedId ?? ""}`;
    if (pres !== lastPresence && useCollab.getState().status === "live") {
      lastPresence = pres;
      if (presTimer) clearTimeout(presTimer);
      presTimer = setTimeout(() => void post({ type: "presence", page: s.pageId, selected: s.selectedId ?? null }), 120);
    }
  });
  window.addEventListener("beforeunload", () => flush());
}
