export function trySaveProjects(storage: Pick<Storage, "setItem">, key: string, projects: unknown[]): boolean {
  try { storage.setItem(key, JSON.stringify(projects)); return true; }
  catch { return false; }
}
