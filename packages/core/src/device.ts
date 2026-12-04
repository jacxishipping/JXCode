import type { DevicePermission, OfflineConfig, Project, Step } from "./types.ts";
import { pushOn } from "./push.ts";

/**
 * v1.1k device features: which ones a project uses (so apps only ask for the permissions + libraries they need)
 * and the words iOS / Android show when asking.
 */
export const HAPTIC_STYLES: { id: import("./types.ts").HapticStyle; label: string }[] = [
  { id: "light", label: "Light tap" }, { id: "medium", label: "Medium tap" }, { id: "heavy", label: "Firm tap" },
  { id: "selection", label: "Selection tick" }, { id: "success", label: "Success" }, { id: "warning", label: "Warning" }, { id: "error", label: "Error" },
];
export const DEVICE_STEP_KINDS = new Set(["takePhoto", "getLocation", "haptic", "biometric", "sendNotification", "share"]);

export interface DeviceUse { camera: boolean; library: boolean; location: boolean; haptics: boolean; biometric: boolean; notifications: boolean; share: boolean }
export function deviceUse(p: Project): DeviceUse {
  const u: DeviceUse = { camera: false, library: false, location: false, haptics: false, biometric: false, notifications: false, share: false };
  const walk = (steps: Step[] | undefined) => {
    for (const s of steps ?? []) {
      switch (s.kind) {
        case "takePhoto": if (s.source === "library") u.library = true; else u.camera = true; walk(s.onError); break;
        case "getLocation": u.location = true; walk(s.onError); break;
        case "haptic": u.haptics = true; break;
        case "biometric": u.biometric = true; walk(s.then); walk(s.else); break;
        case "sendNotification": u.notifications = true; break;
        case "share": u.share = true; break;
        case "if": walk(s.then); walk(s.else); break;
        case "repeat": walk(s.steps); break;
        case "apiRequest": case "mcpTool": case "checkout": walk(s.onError); break;
      }
    }
  };
  for (const a of p.logic.actions) walk(a.steps);
  return u;
}

export const PERMISSION_LABEL: Record<DevicePermission, string> = { camera: "Camera", photos: "Photo library", location: "Location", faceId: "Face ID", notifications: "Notifications" };
/** The sentence shown in the permission prompt (your words, or a clear default). */
export function permissionText(p: Pick<Project, "name" | "permissions">, what: DevicePermission): string {
  const own = p.permissions?.[what]?.trim();
  if (own) return own;
  const n = p.name || "This app";
  switch (what) {
    case "camera": return `${n} uses the camera so you can take photos.`;
    case "photos": return `${n} lets you pick photos from your library.`;
    case "location": return `${n} uses your location while you're using the app.`;
    case "faceId": return `${n} uses Face ID to check it's you.`;
    case "notifications": return `${n} sends you notifications you ask for.`;
  }
}
/** Permissions this project needs, in prompt order. */
export function permissionsNeeded(p: Project): DevicePermission[] {
  const u = deviceUse(p);
  return ([["camera", u.camera], ["photos", u.camera || u.library], ["location", u.location], ["faceId", u.biometric], ["notifications", u.notifications || pushOn(p)]] as [DevicePermission, boolean][]).filter(([, on]) => on).map(([k]) => k);
}
export function setPermissionText(p: Project, what: DevicePermission, text: string): Project {
  const permissions = { ...(p.permissions ?? {}) };
  if (text.trim()) permissions[what] = text; else delete permissions[what];
  return { ...p, permissions };
}

// ---------- offline mode ----------
export const offlineOf = (p: Pick<Project, "offline">): OfflineConfig => ({ cache: false, queue: false, ...(p.offline ?? {}) });
export function setOffline(p: Project, patch: Partial<OfflineConfig>): Project { return { ...p, offline: { ...offlineOf(p), ...patch } }; }
/** Saved requests that only read (GET): their replies are remembered for offline use. Keys are "connection/endpoint". */
export function offlineReads(p: Project): string[] {
  const out: string[] = [];
  for (const c of p.integrations ?? []) for (const e of c.api?.endpoints ?? []) if ((e.method ?? "GET") === "GET") out.push(`${c.id}/${e.id}`);
  return out;
}
/** What the native engine needs to know (inside wren-bundle.json). */
export function offlineBundle(p: Project): { cache: boolean; queue: boolean; reads: string[] } | undefined {
  const o = offlineOf(p);
  return o.cache || o.queue ? { ...o, reads: offlineReads(p) } : undefined;
}
