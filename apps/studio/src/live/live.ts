import { create } from "zustand";
import type { Project } from "../../../../packages/core/src/index.ts";
import { useStudio } from "../state.ts";
import { getBlob } from "../db.ts";
import { connectBase } from "../integrations/oneclick.ts";

/**
 * v1.1m live preview on a real phone. Starting a session asks Wren Connect for an id + secret key, then every edit
 * (debounced) goes up with the page you're on, and each uploaded file goes up once. Phones that scan the QR open
 * <connect>/live/<id>: the studio in player mode, following along. Stopping (or closing the project) ends it.
 */
export type LiveStatus = "off" | "starting" | "on" | "error" | "ended";
interface LiveState {
  status: LiveStatus;
  id: string;
  key: string;
  base: string;
  url: string;
  phones: number;
  error: string;
  /** Last time the phones got the newest version. */
  synced: number;
  /** The project the session belongs to. Opening another project ends it. */
  projectId: string;
}
export const useLive = create<LiveState>(() => ({ status: "off", id: "", key: "", base: "", url: "", phones: 0, error: "", synced: 0, projectId: "" }));

let unsub: (() => void) | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let sending: Promise<void> | null = null;
let again = false;
let sent = new Set<string>();
let rev = 0;
let lastPage = "";
let poll: ReturnType<typeof setInterval> | null = null;

const auth = () => ({ Authorization: `Bearer ${useLive.getState().key}` });
async function reply(r: Response): Promise<Record<string, unknown>> {
  const j = (await r.json().catch(() => ({}))) as Record<string, unknown>;
  if (!r.ok) throw Object.assign(new Error(String(j.message ?? `JXCode Connect said ${r.status}`)), { status: r.status, code: j.error });
  return j;
}

/** The page the phone should show: the one you're editing (components → the page you came from). */
function pageFor(): string {
  const s = useStudio.getState();
  if (s.pageId && !s.pageId.startsWith("cmp:")) lastPage = s.pageId;
  else if (s.returnPageId) lastPage = s.returnPageId;
  return lastPage || s.project?.pages[0]?.id || "";
}

/** Files the project uses that the phone doesn't have yet (uploaded first, so the new version never shows a hole). */
async function sendAssets(p: Project) {
  const { base, id } = useLive.getState();
  for (const a of p.assets ?? []) {
    if (sent.has(a.id)) continue;
    const blob = await getBlob(a.id).catch(() => undefined);
    if (!blob) { sent.add(a.id); continue; }
    await reply(await fetch(`${base}/live/${id}/asset/${encodeURIComponent(a.id)}`, { method: "PUT", headers: { ...auth(), "Content-Type": blob.type || a.mime || "application/octet-stream" }, body: blob }));
    sent.add(a.id);
  }
}

async function push() {
  const p = useStudio.getState().project;
  const l = useLive.getState();
  if (!p || l.status !== "on" || p.id !== l.projectId) return;
  try {
    await sendAssets(p);
    const j = await reply(await fetch(`${l.base}/live/${l.id}`, { method: "PUT", headers: { ...auth(), "Content-Type": "application/json" }, body: JSON.stringify({ rev: ++rev, page: pageFor(), project: p }) }));
    useLive.setState({ phones: Number(j.phones) || 0, synced: Date.now(), error: "" });
  } catch (e) {
    const st = (e as { status?: number }).status;
    if (st === 404 || st === 401) { end("ended"); return; }
    useLive.setState({ error: (e as Error).message || "Couldn't reach JXCode Connect" });
  }
}

/** Send now (or right after the send in flight). */
export function syncLive(): Promise<void> {
  if (sending) { again = true; return sending; }
  sending = push().finally(() => { sending = null; if (again) { again = false; void syncLive(); } });
  return sending;
}
const soon = (ms = 250) => { if (timer) clearTimeout(timer); timer = setTimeout(() => { timer = null; void syncLive(); }, ms); };

export async function startLive(): Promise<void> {
  const p = useStudio.getState().project;
  if (!p) return;
  const cur = useLive.getState();
  if ((cur.status === "on" || cur.status === "starting") && cur.projectId === p.id) return;
  if (cur.status === "on") await stopLive();
  const base = connectBase();
  useLive.setState({ status: "starting", error: "", base, phones: 0, projectId: p.id });
  try {
    const j = await reply(await fetch(`${base}/live/start`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }));
    const id = String(j.id), key = String(j.key);
    sent = new Set(); rev = 0; lastPage = "";
    useLive.setState({ status: "on", id, key, url: `${base}/live/${id}` });
    unsub?.();
    unsub = useStudio.subscribe((s, prev) => {
      const l = useLive.getState();
      if (l.status !== "on") return;
      if (s.screen !== "editor" || !s.project || s.project.id !== l.projectId) { void stopLive(); return; }
      if (s.project !== prev.project || s.pageId !== prev.pageId) soon();
    });
    if (poll) clearInterval(poll);
    poll = setInterval(() => { void countPhones(); }, 3000);
    await syncLive();
  } catch (e) {
    const offline = e instanceof TypeError;
    useLive.setState({ status: "error", error: offline ? `Couldn't reach JXCode Connect (${base.replace(/^https?:\/\//, "")}). Check your connection and the server address in Agents.` : (e as Error).message });
  }
}

/** Phones that opened the link since the last edit (the studio asks Connect every few seconds). */
export async function countPhones(): Promise<void> {
  const l = useLive.getState();
  if (l.status !== "on") return;
  try {
    const j = await reply(await fetch(`${l.base}/live/${l.id}/phones`, { headers: auth() }));
    if (useLive.getState().id === l.id) useLive.setState({ phones: Number(j.phones) || 0 });
  } catch (e) { const st = (e as { status?: number }).status; if (st === 404 || st === 401) end("ended"); }
}

function end(status: LiveStatus) {
  unsub?.(); unsub = null;
  if (poll) { clearInterval(poll); poll = null; }
  if (timer) { clearTimeout(timer); timer = null; }
  useLive.setState({ status, phones: 0, key: "" });
}

export async function stopLive(): Promise<void> {
  const { status, base, id, key } = useLive.getState();
  if (status !== "on") { end("off"); return; }
  end("off");
  try { await fetch(`${base}/live/${id}`, { method: "DELETE", headers: { Authorization: `Bearer ${key}` }, keepalive: true }); } catch { /* it ends by itself after 12 idle hours */ }
}

if (typeof window !== "undefined") {
  window.addEventListener("pagehide", () => { const { status, base, id, key } = useLive.getState(); if (status === "on") { try { void fetch(`${base}/live/${id}`, { method: "DELETE", headers: { Authorization: `Bearer ${key}` }, keepalive: true }); } catch { /* */ } } });
  (window as unknown as { __wrenLive?: typeof useLive }).__wrenLive = useLive;
}

/** /live/<id> on a Connect server: this page is a phone following a studio. */
export function livePlayerId(loc: Location = window.location): string | null {
  const m = /^\/live\/([A-Za-z0-9_-]{12})\/?$/.exec(loc.pathname);
  return m ? m[1]! : null;
}
