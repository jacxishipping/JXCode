import { pushOf, pushOn, setPush, type Project, type PushMessage } from "../../../../packages/core/src/index.ts";
import { hostApi, mintPushKey, signedInBase } from "../account/cloud.ts";
import { connectBase } from "./oneclick.ts";
import { vaultGet, vaultSet } from "./vault.ts";

/**
 * v1.1k-3 push secrets, made once per project and kept in the studio's vault (never in the project):
 * PUSH_ADMIN_TOKEN (who may send), the Web Push key pair (public half goes into the project as push.webKey)
 * and the Wren Connect push key (token store for apps without their own database).
 */
const VAULT_ID = "push";
const b64u = (u: Uint8Array) => { let s = ""; for (const b of u) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };

export async function ensurePushSecrets(project: Project, commit?: (fn: (p: Project) => Project) => void): Promise<{ project: Project; admin: string; vapid: string }> {
  const v = await vaultGet(project.id, VAULT_ID);
  let admin = v.ADMIN ?? "", vapid = v.VAPID ?? "", pub = v.VAPID_PUBLIC ?? "";
  if (!admin) admin = b64u(crypto.getRandomValues(new Uint8Array(32)));
  if (!vapid || !pub) {
    const kp = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
    vapid = (await crypto.subtle.exportKey("jwk", kp.privateKey)).d!;
    pub = b64u(new Uint8Array(await crypto.subtle.exportKey("raw", kp.publicKey)));
  }
  if (admin !== v.ADMIN || vapid !== v.VAPID || pub !== v.VAPID_PUBLIC) await vaultSet(project.id, VAULT_ID, { ADMIN: admin, VAPID: vapid, VAPID_PUBLIC: pub });
  let next = project;
  if (pushOf(project).webKey !== pub) { next = setPush(project, { webKey: pub }); commit?.((p) => setPush(p, { webKey: pub })); }
  return { project: next, admin, vapid };
}

/** .env.local lines for the export (and JXCode Hosting). Notes say what couldn't be filled in. */
export async function pushEnv(project: Project, notes: string[]): Promise<string[]> {
  if (!pushOn(project)) return [];
  const { admin, vapid } = await ensurePushSecrets(project);
  const out = [`PUSH_ADMIN_TOKEN=${admin}`, ...(pushOf(project).web ? [`VAPID_PRIVATE_KEY=${vapid}`] : [])];
  const v = await vaultGet(project.id, VAULT_ID);
  let key = v.CONNECT_KEY ?? "";
  if (!key) {
    try { key = await mintPushKey(project.id); await vaultSet(project.id, VAULT_ID, { CONNECT_KEY: key }); }
    catch (e) { notes.push(`Push tokens: ${(e as Error).message} (or connect Supabase)`); }
  }
  if (key) out.push(`WREN_PUSH_KEY=${key}`);
  return out;
}

export const pushConnectUrl = () => (signedInBase() || connectBase()).replace(/\/+$/, "");

/** The published site that sends this project's pushes ("" when it isn't published yet). */
export async function pushSiteUrl(project: Project): Promise<string> {
  try {
    const r = await hostApi<{ sites: { url: string; live: string | null; primary?: string | null }[] }>(`/sites?project=${encodeURIComponent(project.id)}`);
    const site = r.sites.find((x) => x.live);
    return site ? (site.primary ? `https://${site.primary}` : site.url).replace(/\/+$/, "") : "";
  } catch { return ""; }
}

export interface SendOutcome { devices: number; sent: number; failed: number; removed: number; errors: string[] }
/** Send through the published site's api/push/send (the studio holds its admin token). */
export async function sendPushNow(project: Project, m: PushMessage, siteUrl?: string): Promise<SendOutcome> {
  const url = siteUrl || (await pushSiteUrl(project));
  if (!url) throw new Error("Publish the site first: pushes are sent by its server");
  const { admin } = await ensurePushSecrets(project);
  const r = await fetch(`${url}/api/push/send`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${admin}` }, body: JSON.stringify(m) });
  const j = (await r.json().catch(() => ({}))) as SendOutcome & { error?: string; message?: string };
  if (r.status === 404) throw new Error("The live site doesn't have push yet: publish again");
  if (!r.ok) throw new Error(j.message || j.error || `The site answered ${r.status}`);
  return j;
}
