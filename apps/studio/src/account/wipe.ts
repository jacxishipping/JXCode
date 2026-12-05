/**
 * v2.5d Deleting a JXCode account deletes everything, on the server and on this device: every project (open, recent,
 * branches, versions, files), the profile, the agent's chats + settings + model keys, sharing links, and every
 * connected service (its one-click key is revoked on JXCode Connect, its secrets are wiped here).
 */

const KEY = /\bwk_[A-Za-z0-9_-]{16,128}\b/g;
/** Device settings that aren't account data: light / dark, and which JXCode Connect server this device uses. */
const KEEP = new Set(["nb.prefs.v1", "nb.connectServer"]);
const OURS = (k: string) => /^(nb\.|jxcode)/.test(k);

/** Every one-click connection key this device holds (in connection secrets, Git + Google sign-ins, anything else). */
export async function deviceVaultKeys(): Promise<string[]> {
  const keys = new Set<string>();
  const grab = (s: string | null | undefined) => { for (const m of String(s ?? "").matchAll(KEY)) keys.add(m[0]); };
  const { vaultGetAll } = await import("../integrations/vault.ts");
  for (const k of Object.keys(localStorage)) {
    if (!OURS(k)) continue;
    grab(localStorage.getItem(k));
    const m = /^jxcode\.vault\.(.+)$/.exec(k);
    if (m) grab(JSON.stringify(await vaultGetAll(m[1]!).catch(() => ({}))));
  }
  return [...keys];
}

function clearDb(name: string): Promise<void> {
  return new Promise((done) => {
    let req: IDBOpenDBRequest;
    try { req = indexedDB.open(name); } catch { return done(); }
    req.onerror = () => done();
    req.onupgradeneeded = () => { /* didn't exist: nothing to clear */ };
    req.onsuccess = () => {
      const db = req.result;
      const names = [...db.objectStoreNames];
      if (!names.length) { db.close(); try { indexedDB.deleteDatabase(name); } catch { /* fine */ } return done(); }
      const tx = db.transaction(names, "readwrite");
      for (const n of names) tx.objectStore(n).clear();
      tx.oncomplete = tx.onerror = tx.onabort = () => { db.close(); try { indexedDB.deleteDatabase(name); } catch { /* fine */ } done(); };
    };
  });
}

/** Everything JXCode keeps in this browser goes (except light / dark and the Connect server address). */
export async function wipeDevice(): Promise<void> {
  let prefs: string | null = null;
  try { const p = JSON.parse(localStorage.getItem("nb.prefs.v1") || "{}") as { appearance?: string }; prefs = p.appearance ? JSON.stringify({ appearance: p.appearance }) : null; } catch { /* none */ }
  for (const k of Object.keys(localStorage)) if (OURS(k) && !KEEP.has(k)) localStorage.removeItem(k);
  localStorage.removeItem("nb.prefs.v1");
  if (prefs) localStorage.setItem("nb.prefs.v1", prefs);
  for (const k of Object.keys(sessionStorage)) if (OURS(k)) sessionStorage.removeItem(k);
  const names = new Set(["nb.store.v1", "jxcode-agent", "jxcode-vault"]);
  try { for (const d of (await indexedDB.databases?.()) ?? []) if (d.name && OURS(d.name)) names.add(d.name); } catch { /* older browsers: the known ones */ }
  await Promise.all([...names].map(clearDb));
  try { for (const c of await caches.keys()) if (OURS(c)) await caches.delete(c); } catch { /* no CacheStorage */ }
}
