import { assetRef, updateAsset, type AssetCredit } from "../../../../packages/core/src/index.ts";
import { uploadAssets } from "../assets.ts";
import { useStudio } from "../state.ts";
import { connectBase } from "./oneclick.ts";

/** v1.0k stock photos through Wren Connect (Wren's keys live on the server; nothing to set up). */
export type StockSource = "unsplash" | "pexels" | "openverse";
export interface StockPhoto {
  id: string; source: StockSource; title: string; thumb: string; src: string; full: string; width: number; height: number;
  author: string; authorUrl?: string; link: string; license: string; licenseUrl?: string; hotlink?: boolean; track?: string;
}
export const SOURCE_NAME: Record<StockSource, string> = { unsplash: "Unsplash", pexels: "Pexels", openverse: "Openverse" };

async function get<T>(path: string): Promise<T> {
  const r = await fetch(`${connectBase()}${path}`, { headers: { Accept: "application/json" } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j as { message?: string }).message || `Stock photos answered ${r.status}`);
  return j as T;
}
export const stockSources = () => get<{ sources: StockSource[] }>("/stock/sources").then((r) => r.sources);
export const searchStock = (q: string, page = 1, source: StockSource | "all" = "all") =>
  get<{ results: StockPhoto[]; sources: StockSource[]; errors: string[] }>(`/stock/search?q=${encodeURIComponent(q)}&page=${page}&source=${source}`);

export const creditOf = (p: StockPhoto): AssetCredit => ({ author: p.author, ...(p.authorUrl ? { authorUrl: p.authorUrl } : {}), source: SOURCE_NAME[p.source], link: p.link, license: p.license, ...(p.licenseUrl ? { licenseUrl: p.licenseUrl } : {}) });
export const creditLine = (p: StockPhoto) => `Photo by ${p.author} on ${SOURCE_NAME[p.source]}`;
const fileName = (p: StockPhoto) => `${(p.title || "photo").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "photo"}-${p.source}.jpg`;

/**
 * Use a photo. Unsplash's rules: show it from their servers and ping their download link, so it stays a link.
 * Pexels + Openverse photos are saved into the project's assets (they ship with the export and work offline).
 * Returns what goes in an image's src: an asset ref ("asset:…") or the photo's https address.
 */
export async function useStockPhoto(p: StockPhoto): Promise<{ src: string; alt: string; saved: boolean }> {
  const alt = p.title && p.title !== "Photo" ? p.title : "";
  if (p.hotlink) {
    if (p.track) void fetch(`${connectBase()}/stock/track`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: p.track }) }).catch(() => undefined);
    return { src: p.src, alt, saved: false };
  }
  try {
    const r = await fetch(`${connectBase()}/stock/file?u=${encodeURIComponent(p.full || p.src)}`);
    if (!r.ok) throw new Error(String(r.status));
    const blob = await r.blob();
    const type = blob.type || "image/jpeg";
    const file = new File([blob], fileName(p).replace(/\.jpg$/, type === "image/png" ? ".png" : type === "image/webp" ? ".webp" : ".jpg"), { type });
    const st = useStudio.getState();
    const out = await uploadAssets([file], (fn) => st.commit(fn));
    const id = out.ids[0];
    if (!id) throw new Error(out.skipped[0] ?? "not saved");
    st.commit((q) => updateAsset(q, id, { credit: creditOf(p), ...(alt ? { alt } : {}) }));
    return { src: assetRef(id), alt, saved: true };
  } catch {
    // Couldn't copy it: link it instead (still credited in the flash).
    return { src: p.src, alt, saved: false };
  }
}
