import { strToU8, zipSync } from "fflate";
import type { Project } from "../../../packages/core/src/index.ts";
import { getBlob } from "./db.ts";

export async function buildProjectBackup(project: Project, readBlob: (id: string) => Promise<Blob | undefined> = getBlob): Promise<{ zip: Uint8Array; missing: string[] }> {
  const files: Record<string, Uint8Array> = { "builder.project.json": strToU8(JSON.stringify(project, null, 2)) };
  const missing: string[] = [];
  for (const asset of project.assets ?? []) {
    try {
      const blob = await readBlob(asset.id);
      if (!blob) { missing.push(asset.name); continue; }
      files[`public/.jxcode-backup/${encodeURIComponent(asset.id)}`] = new Uint8Array(await blob.arrayBuffer());
    } catch { missing.push(asset.name); }
  }
  files["BACKUP.txt"] = strToU8([
    "JXCode project backup", "Restore using Import > Zip file on the Projects screen.",
    "Connection credentials are not included. Reconnect integrations after restoring.",
    ...(missing.length ? ["", "Uploaded files unavailable when this backup was made:", ...missing] : []), "",
  ].join("\n"));
  return { zip: zipSync(files, { level: 6 }), missing };
}
