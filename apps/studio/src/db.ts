import type { Project } from "../../../packages/core/src/index.ts";

/** On-device storage for things too big for localStorage: uploaded files (blobs) and saved versions. IndexedDB, works offline, in Electron and the Android app. */

const NAME = "nb.store.v1";
let dbp: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  if (!dbp) {
    dbp = new Promise((resolve, reject) => {
      if (typeof indexedDB === "undefined") { reject(new Error("This device can't store files")); return; }
      const req = indexedDB.open(NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains("blobs")) db.createObjectStore("blobs");
        if (!db.objectStoreNames.contains("versions")) db.createObjectStore("versions", { keyPath: "id" }).createIndex("project", "projectId");
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error("Storage is unavailable"));
    });
    dbp.catch(() => { dbp = null; });
  }
  return dbp;
}

async function run<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  const db = await open();
  return new Promise<T>((resolve, reject) => {
    const t = db.transaction(store, mode);
    const req = fn(t.objectStore(store));
    t.oncomplete = () => resolve(req.result as T);
    t.onerror = () => reject(t.error ?? req.error ?? new Error("Storage error"));
    t.onabort = () => reject(t.error ?? new Error("Storage is full"));
  });
}

export const putBlob = (id: string, blob: Blob) => run<IDBValidKey>("blobs", "readwrite", (s) => s.put(blob, id));
export const getBlob = (id: string) => run<Blob | undefined>("blobs", "readonly", (s) => s.get(id));
export const deleteBlob = (id: string) => run<undefined>("blobs", "readwrite", (s) => s.delete(id));
export const blobKeys = () => run<IDBValidKey[]>("blobs", "readonly", (s) => s.getAllKeys());

export interface VersionRec {
  id: string;
  projectId: string;
  created: number;
  /** Named versions are kept forever; automatic ones rotate. */
  label?: string;
  auto: boolean;
  pages: number;
  size: number;
  projectVersion: number;
  project: Project;
}

export const putVersion = (v: VersionRec) => run<IDBValidKey>("versions", "readwrite", (s) => s.put(v));
export const deleteVersion = (id: string) => run<undefined>("versions", "readwrite", (s) => s.delete(id));
export const getVersion = (id: string) => run<VersionRec | undefined>("versions", "readonly", (s) => s.get(id));
export async function listVersions(projectId: string): Promise<VersionRec[]> {
  const all = await run<VersionRec[]>("versions", "readonly", (s) => s.index("project").getAll(projectId));
  return all.sort((a, b) => b.created - a.created);
}
export const allVersions = () => run<VersionRec[]>("versions", "readonly", (s) => s.getAll());
