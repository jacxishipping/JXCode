/**
 * v2.4b: JXCode Agent chats are kept on this device (IndexedDB), per project, so they survive reloads and you can go
 * back to an older one. What's shown (bubbles, pictures, tool rows) and what the model remembers (its history) are
 * saved together; pictures older than the last few turns are left out of the model's copy to keep it light.
 */
import type { Msg } from "./llm.ts";

export interface SavedChat<Item = unknown> {
  id: string; projectId: string; title: string; created: number; updated: number;
  items: Item[]; history: Msg[];
  usage: { input: number; output: number; cached: number };
}
const NAME = "jxcode-agent", STORE = "chats";
let dbp: Promise<IDBDatabase> | null = null;
function open(): Promise<IDBDatabase> {
  dbp ??= new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") { reject(new Error("No storage here")); return; }
    const r = indexedDB.open(NAME, 1);
    r.onupgradeneeded = () => { const s = r.result.createObjectStore(STORE, { keyPath: "id" }); s.createIndex("project", "projectId"); };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error ?? new Error("Storage is unavailable"));
  });
  dbp.catch(() => { dbp = null; });
  return dbp;
}
function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest | void): Promise<T> {
  return open().then((db) => new Promise<T>((resolve, reject) => {
    const t = db.transaction(STORE, mode); const req = fn(t.objectStore(STORE));
    t.oncomplete = () => resolve((req ? req.result : undefined) as T);
    t.onerror = () => reject(t.error ?? new Error("Storage error")); t.onabort = () => reject(t.error ?? new Error("Storage is full"));
  }));
}
/** The model's copy without old pictures (only the last 2 messages that carry pictures keep them). */
export function lighten(history: Msg[]): Msg[] {
  let keep = 2;
  const out = [...history];
  for (let i = out.length - 1; i >= 0; i--) {
    const m = out[i]!;
    if ((m.role === "tool" || m.role === "user" || m.role === "assistant") && "images" in m && m.images?.length) {
      if (keep > 0) { keep--; continue; }
      const { images: _drop, ...rest } = m as Msg & { images?: unknown };
      out[i] = { ...rest, text: `${m.text}${m.role === "tool" ? "\n(picture no longer kept)" : ""}` } as Msg;
    }
  }
  return out;
}
export async function saveChat<I>(c: SavedChat<I>): Promise<void> {
  try { await tx("readwrite", (s) => s.put({ ...c, history: lighten(c.history) })); } catch { /* storage full: the chat still works for now */ }
}
export async function chatsOf<I>(projectId: string): Promise<SavedChat<I>[]> {
  try {
    const all = await tx<SavedChat<I>[]>("readonly", (s) => s.index("project").getAll(projectId));
    return all.sort((a, b) => b.updated - a.updated);
  } catch { return []; }
}
export async function deleteChat(id: string): Promise<void> { try { await tx("readwrite", (s) => s.delete(id)); } catch { /* gone */ } }
export const titleFrom = (text: string) => { const t = text.replace(/\s+/g, " ").trim(); return t.length > 48 ? `${t.slice(0, 46)}…` : t || "New chat"; };
