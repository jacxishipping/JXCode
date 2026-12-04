// expo-document-picker for the DOM shim: tests queue files in window.__pick.
export async function getDocumentAsync(opts: any) {
  const w = window as any; (w.__pickOpts ??= []).push(opts);
  const next = (w.__pick ?? []).shift();
  return next ? { canceled: false, assets: next } : { canceled: true, assets: null };
}
