import { useEffect, useMemo } from "react";
import { create } from "zustand";
import { ASSET_PREFIX, MAX_ASSET_BYTES, addAsset, addCustomFont, assetIdOf, assetKindFor, collectAssetRefs, customFontFaces, fontFromFileName, formatBytes, isAssetRef, replaceAssetRefs, svgSize,
  type Asset, type Project } from "../../../packages/core/src/index.ts";
import { newId } from "../../../packages/core/src/walk.ts";
import { blobKeys, allVersions, deleteBlob, getBlob, putBlob } from "./db.ts";
import { projectRecovery } from "./project-recovery.ts";

/** Uploaded files in the studio: object URLs for the canvas, uploads, and cleanup. Bytes live in IndexedDB (db.ts). */

interface AssetUrls { urls: Record<string, string>; missing: Record<string, true> }
export const useAssetUrls = create<AssetUrls>(() => ({ urls: {}, missing: {} }));

const loading = new Set<string>();

/** Make object URLs for these assets (once). */
export async function ensureAssetUrls(ids: string[]): Promise<void> {
  const { urls, missing } = useAssetUrls.getState();
  const todo = ids.filter((id) => !urls[id] && !missing[id] && !loading.has(id));
  if (!todo.length) return;
  todo.forEach((id) => loading.add(id));
  const found: Record<string, string> = {};
  const gone: Record<string, true> = {};
  await Promise.all(todo.map(async (id) => {
    try { const b = await getBlob(id); if (b) found[id] = URL.createObjectURL(b); else gone[id] = true; } catch { gone[id] = true; }
    loading.delete(id);
  }));
  useAssetUrls.setState((s) => ({ urls: { ...s.urls, ...found }, missing: { ...s.missing, ...gone } }));
}

/** Load every asset of the open project. */
export function useAssetLoader(p: Project | null) {
  const ids = (p?.assets ?? []).map((a) => a.id).join(",");
  useEffect(() => { if (ids) void ensureAssetUrls(ids.split(",")); }, [ids]);
}

/** A displayable URL for a prop value: "asset:<id>" → object URL ("" while loading), anything else as-is. */
export function assetSrc(v: unknown): string {
  const id = assetIdOf(v);
  if (!id) return v === undefined || v === null ? "" : String(v);
  return useAssetUrls.getState().urls[id] ?? "";
}
export function useAssetSrc(v: unknown): string {
  const id = assetIdOf(v);
  const url = useAssetUrls((s) => (id ? s.urls[id] : undefined));
  return id ? url ?? "" : v === undefined || v === null ? "" : String(v);
}

/** The project with every asset ref swapped for its object URL (structural sharing keeps this cheap). */
export function useResolvedProject<T extends Project | null>(p: T): T {
  const urls = useAssetUrls((s) => s.urls);
  return useMemo(() => (p && p.assets?.length ? replaceAssetRefs(p, (id) => urls[id]) : p), [p, urls]);
}

/** @font-face rules for uploaded fonts on the canvas. */
export function useCustomFontCss(p: Project | null): string {
  const urls = useAssetUrls((s) => s.urls);
  return useMemo(() => (p?.fonts?.length ? customFontFaces(p, (id) => urls[id]) : ""), [p?.fonts, p?.assets, urls]); // eslint-disable-line
}

async function imageSize(file: Blob): Promise<{ width: number; height: number } | null> {
  try {
    if (typeof createImageBitmap === "function") { const bmp = await createImageBitmap(file); const out = { width: bmp.width, height: bmp.height }; bmp.close?.(); return out; }
  } catch { /* fall through */ }
  return new Promise((resolve) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => { resolve({ width: img.naturalWidth, height: img.naturalHeight }); URL.revokeObjectURL(url); };
    img.onerror = () => { resolve(null); URL.revokeObjectURL(url); };
    img.src = url;
  });
}

export interface UploadResult { ids: string[]; skipped: string[]; fonts: number }

/**
 * Store files and add them to the project in one undo step. Fonts also become font families.
 * `commit` is the studio's commit (passed in to avoid an import cycle).
 */
export async function uploadAssets(files: File[], commit: (fn: (p: Project) => Project) => boolean, opts: { folder?: string } = {}): Promise<UploadResult> {
  const ready: { asset: Omit<Asset, "created"> & { created: number }; font?: ReturnType<typeof fontFromFileName> }[] = [];
  const skipped: string[] = [];
  let stamp = Date.now();
  for (const f of files) {
    const kind = assetKindFor(f.type, f.name);
    if (!kind) { skipped.push(`${f.name} (type not supported)`); continue; }
    if (f.size > MAX_ASSET_BYTES) { skipped.push(`${f.name} (over ${formatBytes(MAX_ASSET_BYTES)})`); continue; }
    const id = newId("ast");
    let size: { width: number; height: number } | null = null;
    if (kind === "image") size = await imageSize(f);
    if (kind === "svg") { try { size = svgSize(await f.text()); } catch { size = null; } }
    try { await putBlob(id, f); } catch (e) { skipped.push(`${f.name} (${(e as Error).message || "storage full"})`); continue; }
    useAssetUrls.setState((s) => ({ urls: { ...s.urls, [id]: URL.createObjectURL(f) } }));
    ready.push({
      asset: { id, name: f.name, kind, mime: f.type || (kind === "svg" ? "image/svg+xml" : kind === "font" ? `font/${f.name.split(".").pop()}` : "application/octet-stream"), size: f.size, ...(size ? { width: Math.round(size.width), height: Math.round(size.height) } : {}), ...(opts.folder ? { folder: opts.folder } : {}), created: stamp++ },
      ...(kind === "font" ? { font: fontFromFileName(f.name) } : {}),
    });
  }
  if (ready.length) {
    commit((p) => ready.reduce((q, r) => {
      const next = addAsset(q, r.asset).project;
      return r.font ? addCustomFont(next, { family: r.font.family, asset: r.asset.id, weight: r.font.weight, style: r.font.style }).project : next;
    }, p));
  }
  return { ids: ready.map((r) => r.asset.id), skipped, fonts: ready.filter((r) => r.font).length };
}

/** SVG source of an uploaded SVG (for the SVG element). */
export async function assetText(id: string): Promise<string> {
  const b = await getBlob(id);
  return b ? await b.text() : "";
}

/**
 * Delete stored files no project or saved version points at anymore. Runs in the background on start;
 * deleting an asset in the studio never removes bytes right away, so undo always works.
 */
export async function gcAssetBlobs(projects: Project[]): Promise<number> {
  try {
    const keep = new Set<string>();
    const mark = (p: Project) => { for (const a of p.assets ?? []) keep.add(a.id); for (const id of collectAssetRefs(p)) keep.add(id); };
    projects.forEach(mark);
    (await allVersions()).forEach((v) => mark(v.project));
    projectRecovery.state.getState().copies.forEach((copy) => mark(copy.project));
    let n = 0;
    for (const k of await blobKeys()) if (typeof k === "string" && !keep.has(k)) { await deleteBlob(k); n++; }
    return n;
  } catch { return 0; }
}

export const isAsset = (v: unknown) => isAssetRef(v);
export const ASSET_REF_PREFIX = ASSET_PREFIX;
