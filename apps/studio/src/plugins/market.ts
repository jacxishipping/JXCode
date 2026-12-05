import { parsePlugin, compareVersions, type PluginManifest } from "../../../../packages/core/src/index.ts";
import { marketBase, pluginsApi } from "../account/cloud.ts";
import { usePlugins } from "./plugins.ts";

/** v1.0p: browse, install, publish and manage plugins on the Wren plugin marketplace (the Connect server's registry). */

export interface Listing {
  id: string; name: string; description: string; author: string; icon: string; color: string; homepage: string;
  version: string; permissions: string[]; adds: Record<string, number>; downloads: number; created: number; updated: number; official: boolean; hidden?: boolean;
}
export interface ListingFull extends Listing { versions: { version: string; sha256: string; size: number; notes: string; created: number; yanked: boolean }[] }

export const marketList = (q = "", sort: "popular" | "new" = "popular") => pluginsApi<{ plugins: Listing[]; total: number }>(`?q=${encodeURIComponent(q)}&sort=${sort}`);
export const marketGet = (id: string) => pluginsApi<ListingFull>(`/${encodeURIComponent(id)}`);
export const myPlugins = () => pluginsApi<{ plugins: Listing[] }>("/~mine", { auth: true });
export const publishPlugin = (m: PluginManifest, notes: string) => pluginsApi<{ id: string; version: string; sha256: string; created: boolean }>("", { method: "POST", auth: true, body: { manifest: JSON.stringify(m), notes } });
export const yankVersion = (id: string, version: string, yank = true) => pluginsApi<{ ok: boolean; latest: string | null }>(`/${encodeURIComponent(id)}/${yank ? "yank" : "unyank"}`, { method: "POST", auth: true, body: { version } });
export const removeFromMarket = (id: string) => pluginsApi<{ ok: boolean }>(`/${encodeURIComponent(id)}`, { method: "DELETE", auth: true });
export const reportPlugin = (id: string, reason: string) => pluginsApi<{ ok: boolean }>(`/${encodeURIComponent(id)}/report`, { method: "POST", auth: true, body: { reason } });
export const latestUrl = (id: string) => `${marketBase()}/plugins/${encodeURIComponent(id)}/latest`;

async function sha256(text: string) {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  return [...d].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Download a plugin from the marketplace and check it matches the registry's SHA-256. */
export async function marketFetch(id: string, version = "latest"): Promise<{ manifest?: PluginManifest; problems: string[]; url: string }> {
  const url = version === "latest" ? latestUrl(id) : `${marketBase()}/plugins/${encodeURIComponent(id)}/${encodeURIComponent(version)}.wrenplugin`;
  try {
    const r = await fetch(url, { credentials: "omit", referrerPolicy: "no-referrer" });
    if (!r.ok) return { problems: [((await r.json().catch(() => ({}))) as { message?: string }).message ?? `The marketplace answered ${r.status}`], url };
    const text = await r.text();
    const want = r.headers.get("X-JXCode-Sha256");
    if (!want || want !== (await sha256(text))) return { problems: ["The download doesn't match the marketplace's fingerprint, so it wasn't installed"], url };
    const out = parsePlugin(text);
    if (out.manifest && out.manifest.id !== id) return { problems: ["The marketplace sent a different plugin"], url };
    return { ...out, url };
  } catch (e) { return { problems: [`Couldn't reach the marketplace: ${(e as Error).message}`], url }; }
}

/** Newer versions for plugins installed from the marketplace. */
export async function checkMarketUpdates(): Promise<Record<string, string>> {
  const mine = usePlugins.getState().installed.filter((x) => x.source === "market");
  const updates: Record<string, string> = {};
  await Promise.all(mine.map(async (x) => {
    try { const l = await marketGet(x.manifest.id); if (compareVersions(l.version, x.manifest.version) > 0) updates[x.manifest.id] = l.version; } catch { /* offline or removed */ }
  }));
  usePlugins.setState({ updates });
  return updates;
}
