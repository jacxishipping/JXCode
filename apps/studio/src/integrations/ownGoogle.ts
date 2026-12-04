import { oneClickConn, ownGoogle, setAuthConfigValue, siteOf, type Project } from "../../../../packages/core/src/index.ts";
import { connectBase, oneClickSignIn, post, vaultCall } from "./oneclick.ts";
import { setupWrenSignin } from "./backends.ts";
import { vaultGet } from "./vault.ts";

/**
 * "Use my own Google login" (v1.0h). Wren Sign-in borrows Wren's Google login, so visitors see "Wren" on Google's
 * screen. This gives the app its own: Google lets no app create a login by API, but Firebase makes one (with the
 * app's name on the consent screen) the moment Google sign-in is switched on in its console. So Wren:
 *   1. gets a Google project ready: the app's Firebase project, or a new "<App> login" project with Firebase added
 *      (Supabase apps), and clears Wren's client id from it;
 *   2. opens Firebase's Google sign-in page; the builder flips Enable, types the app's name, saves (the one screen);
 *   3. notices it (polling), then points the app at that login: Firebase apps sign in natively; Supabase gets the
 *      new client id + secret, plus one redirect address the builder pastes into the login (Google has no API for it).
 * The Google connection used for this is temporary and disconnected at the end.
 */

const CRM = "https://cloudresourcemanager.googleapis.com/v3";
const FB = "https://firebase.googleapis.com/v1beta1";
const IDT = "https://identitytoolkit.googleapis.com/admin/v2";
const G = "https://www.googleapis.com/auth/";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
type Commit = (fn: (p: Project) => Project) => void;

export interface OwnGoogleSession { url: string; key: string; projectId: string; backend: "firebase" | "supabase"; wrenClient: string; firebaseUrl: string }
export interface OwnGoogleDone { client: string; redirect?: string; clientsUrl?: string }

async function caller(url: string, key: string) {
  return async (u: string, method = "GET", body?: unknown): Promise<any> => {
    const r = await vaultCall(url, key, { url: u, method, headers: { Accept: "application/json", ...(body !== undefined ? { "Content-Type": "application/json" } : {}) }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
    if (r.vaultError) throw new Error(r.vaultError);
    const t = await r.text();
    let j: any = {};
    try { j = t ? JSON.parse(t) : {}; } catch { j = { message: t }; }
    if (!r.ok) throw Object.assign(new Error(j.error?.message ?? j.message ?? `Google answered ${r.status}`), { status: r.status });
    return j;
  };
}

/** A Google Cloud project id from the app's name: 6–30 chars, lowercase, starts with a letter. */
export function loginProjectId(name: string, rand = Math.random().toString(36).slice(2, 6)): string {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^[^a-z]+/, "").replace(/-+$/, "").slice(0, 18) || "app";
  return `${base}-login-${rand}`.replace(/--+/g, "-").slice(0, 30);
}

/** Step 1 (from a click): sign in to Google for this, get the project ready, clear Wren's client id from it. */
export async function startOwnGoogle(project: Project): Promise<OwnGoogleSession> {
  const a = project.auth;
  if (!a || (a.backend !== "firebase" && a.backend !== "supabase")) throw new Error("Pick Supabase or Firebase first");
  const backend = a.backend;
  const fbConn = oneClickConn(project, "firebase");
  if (backend === "firebase" && !fbConn?.config.projectRef) throw new Error("Pick your Firebase project first");
  const g = await oneClickSignIn({ provider: "google", scopes: ["openid", "email", `${G}cloud-platform`, `${G}firebase`], label: `Own Google login: ${project.name}`, name: "Google" });
  const call = await caller(g.url, g.key);
  let projectId = backend === "firebase" ? fbConn!.config.projectRef! : a.config.ownGoogle ?? "";
  if (!projectId) {
    // Supabase: a small Google project just for the app's login, with Firebase added (Firebase makes the login).
    projectId = loginProjectId(project.name);
    let op = await call(`${CRM}/projects`, "POST", { projectId, displayName: `${project.name} login`.slice(0, 30) });
    for (let i = 0; i < 40 && !op.done; i++) { await sleep(2000); op = await call(`${CRM}/${op.name}`); }
    if (op.error) throw new Error(op.error.message ?? "Google Cloud didn't make the project");
    let f = await call(`${FB}/projects/${projectId}:addFirebase`, "POST", {});
    for (let i = 0; i < 40 && f.name && !f.done; i++) { await sleep(2000); f = await call(`${FB}/${f.name}`); }
    if (f.error) throw new Error(`Firebase: ${f.error.message}`);
  }
  // Wren Sign-in may have put Wren's client id here: clear it, or Firebase won't make the app its own login.
  const wrenClient = ((await (await fetch(`${g.url}/signin/clients`)).json().catch(() => ({}))) as { clients?: Record<string, string> }).clients?.google ?? "";
  try {
    const have = await call(`${IDT}/projects/${projectId}/defaultSupportedIdpConfigs/google.com`);
    if (have.clientId && have.clientId === wrenClient) await call(`${IDT}/projects/${projectId}/defaultSupportedIdpConfigs/google.com`, "DELETE");
  } catch { /* not there yet: fine */ }
  return { url: g.url, key: g.key, projectId, backend, wrenClient, firebaseUrl: `https://console.firebase.google.com/project/${projectId}/authentication/providers` };
}

/** Step 2 runs in Firebase's console. Step 3: wait for the new login, then point the app at it. */
export async function finishOwnGoogle(project: Project, s: OwnGoogleSession, commit: Commit, o: { signal?: AbortSignal; every?: number; tries?: number } = {}): Promise<OwnGoogleDone> {
  const call = await caller(s.url, s.key);
  let cfg: { enabled?: boolean; clientId?: string; clientSecret?: string } | null = null;
  for (let i = 0; i < (o.tries ?? 300); i++) {
    if (o.signal?.aborted) throw new Error("Stopped");
    try { cfg = await call(`${IDT}/projects/${s.projectId}/defaultSupportedIdpConfigs/google.com`); } catch { cfg = null; }
    if (cfg?.enabled && cfg.clientId && cfg.clientId !== s.wrenClient) break;
    cfg = null;
    await sleep(o.every ?? 3000);
  }
  if (!cfg?.clientId) throw new Error("Didn't see Google switched on yet. Flip Enable in Firebase, then Save.");
  const out: OwnGoogleDone = { client: cfg.clientId };
  const host = (() => { try { return new URL(siteOf(project).url ?? "").hostname; } catch { return ""; } })();
  if (s.backend === "firebase") {
    // Native Firebase sign-in from the app's own address needs it on Firebase's allowed list.
    if (host) {
      try {
        const conf = await call(`${IDT}/projects/${s.projectId}/config`);
        const domains: string[] = conf.authorizedDomains ?? [];
        if (!domains.includes(host)) await call(`${IDT}/projects/${s.projectId}/config?updateMask=authorizedDomains`, "PATCH", { authorizedDomains: [...domains, host] });
      } catch { /* the README names it */ }
    }
  } else {
    // Supabase signs in with the new login: its client id + secret, and Supabase's callback on the login.
    const sb = oneClickConn(project, "supabase");
    const ref = sb?.config.projectRef;
    if (!sb || !ref) throw new Error("Pick your Supabase project first");
    if (!cfg.clientSecret) throw new Error("Firebase didn't share the login's secret");
    const sbKey = (await vaultGet(project.id, sb.id)).WREN_KEY;
    if (!sbKey) throw new Error("Connect Supabase again");
    const r = await vaultCall(sb.config.connectUrl || connectBase(), sbKey, { url: `https://api.supabase.com/v1/projects/${ref}/config/auth`, method: "PATCH", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ external_google_enabled: true, external_google_client_id: cfg.clientId, external_google_secret: cfg.clientSecret }) });
    if (!r.ok) throw new Error(`Supabase answered ${r.status}`);
    out.redirect = `https://${ref}.supabase.co/auth/v1/callback`;
    out.clientsUrl = `https://console.cloud.google.com/auth/clients?project=${s.projectId}`;
  }
  commit((q) => setAuthConfigValue(setAuthConfigValue(q, "ownGoogle", s.projectId), "ownGoogleClient", cfg!.clientId!));
  // The Google connection was only for this setup.
  await post(`${s.url}/vault/revoke`, { key: s.key }).catch(() => undefined);
  return out;
}

/** Go back to Wren's login (one click, no setup) for Google. */
export async function useWrensGoogle(project: Project, commit: Commit): Promise<void> {
  commit((q) => setAuthConfigValue(setAuthConfigValue(q, "ownGoogle", ""), "ownGoogleClient", ""));
  const a = project.auth;
  const c = a ? oneClickConn(project, a.backend) : undefined;
  if (c && a && ownGoogle(project)) {
    // Supabase keeps the builder's login id first; Wren's id goes back on the allowed list.
    await setupWrenSignin({ ...project, auth: { ...a, config: { ...a.config, ownGoogle: "", ownGoogleClient: "" } } }, c, commit).catch(() => undefined);
  }
}
