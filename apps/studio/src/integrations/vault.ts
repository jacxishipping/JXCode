import { useEffect, useState } from "react";

/**
 * Secrets for connections (API keys, tokens, OAuth tokens), kept on this device only: AES-GCM encrypted in
 * localStorage with a non-extractable key held in IndexedDB. Never part of the project, its exports, backups or
 * saved versions. Exported apps read the same secrets from env vars instead.
 */

const LS = (projectId: string) => `wren.vault.${projectId}`;
type Box = Record<string, Record<string, string>>;
let keyP: Promise<CryptoKey | null> | null = null;
const listeners = new Set<() => void>();
const cache = new Map<string, Box>();

const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

function idb<T>(fn: (store: IDBObjectStore) => IDBRequest<T>, mode: IDBTransactionMode): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open("wren-vault", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("keys");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction("keys", mode);
      const req = fn(tx.objectStore("keys"));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    };
  });
}

function deviceKey(): Promise<CryptoKey | null> {
  if (!globalThis.crypto?.subtle || !globalThis.indexedDB) return Promise.resolve(null);
  keyP ??= (async () => {
    const have = await idb<CryptoKey | undefined>((s) => s.get("device") as IDBRequest<CryptoKey | undefined>, "readonly");
    if (have) return have;
    const k = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
    await idb((s) => s.put(k, "device"), "readwrite");
    return k;
  })().catch(() => null);
  return keyP;
}

async function readAll(projectId: string): Promise<Box> {
  const hit = cache.get(projectId);
  if (hit) return hit;
  let box: Box = {};
  const raw = localStorage.getItem(LS(projectId));
  if (raw) {
    try {
      const o = JSON.parse(raw) as { iv?: string; data?: string; plain?: string };
      if (o.plain) box = JSON.parse(decodeURIComponent(escape(atob(o.plain)))) as Box;
      else {
        const key = await deviceKey();
        if (key && o.iv && o.data) box = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(o.iv) }, key, unb64(o.data)))) as Box;
      }
    } catch { box = {}; }
  }
  cache.set(projectId, box);
  return box;
}

async function writeAll(projectId: string, box: Box): Promise<void> {
  cache.set(projectId, box);
  const key = await deviceKey();
  if (!Object.keys(box).length) localStorage.removeItem(LS(projectId));
  else if (key) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const data = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(JSON.stringify(box))));
    localStorage.setItem(LS(projectId), JSON.stringify({ v: 1, iv: b64(iv), data: b64(data) }));
  } else localStorage.setItem(LS(projectId), JSON.stringify({ v: 1, plain: btoa(unescape(encodeURIComponent(JSON.stringify(box)))) }));
  listeners.forEach((l) => l());
}

/** v2.5d every connection's secrets of a project (account deletion revokes their one-click keys). */
export async function vaultGetAll(projectId: string): Promise<Box> { return { ...(await readAll(projectId)) }; }
export async function vaultGet(projectId: string, connId: string): Promise<Record<string, string>> {
  return { ...((await readAll(projectId))[connId] ?? {}) };
}
/** Undefined / empty values delete that field. */
export async function vaultSet(projectId: string, connId: string, patch: Record<string, string | undefined>): Promise<void> {
  const box = { ...(await readAll(projectId)) };
  const next = { ...(box[connId] ?? {}) };
  for (const [k, v] of Object.entries(patch)) { if (v) next[k] = v; else delete next[k]; }
  if (Object.keys(next).length) box[connId] = next; else delete box[connId];
  await writeAll(projectId, box);
}
export async function vaultForget(projectId: string, connId: string): Promise<void> {
  const box = { ...(await readAll(projectId)) };
  delete box[connId];
  await writeAll(projectId, box);
}

/** Live view of one connection's secrets (null while loading). */
export function useVault(projectId: string, connId: string): Record<string, string> | null {
  const [v, setV] = useState<Record<string, string> | null>(null);
  useEffect(() => {
    let live = true;
    const load = () => void vaultGet(projectId, connId).then((x) => { if (live) setV(x); });
    load();
    listeners.add(load);
    return () => { live = false; listeners.delete(load); };
  }, [projectId, connId]);
  return v;
}
