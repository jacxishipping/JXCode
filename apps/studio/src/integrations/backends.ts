import { PUSH_SQL, pushOn, brokerRoute, brokered, connectionById, oneClickConn, setAuthConfigValue, storeSql, updateAuth, updateConnection, type AuthProviderId, type IntegrationRef, type Project } from "../../../../packages/core/src/index.ts";
import { connectBase, vaultCall } from "./oneclick.ts";
import { vaultGet } from "./vault.ts";

/**
 * v1.0f one-click backends. After "Connect Supabase" / "Connect Firebase", Wren lists your projects; you pick one and
 * Wren fills in the public client settings itself (project URL + anon key, or the Firebase web app config), creates
 * the web app when there isn't one, and sets up the store's order + stock tables. Nothing to copy from a dashboard.
 * Everything runs through Wren Connect's /vault/call with the connection's app key.
 */

export interface BackendProject { id: string; name: string; region?: string; status?: string }
type Commit = (fn: (p: Project) => Project) => void;

async function call(project: Project, c: IntegrationRef, url: string, method = "GET", body?: unknown): Promise<unknown> {
  const key = (await vaultGet(project.id, c.id)).WREN_KEY;
  if (!key) throw new Error(`Connect ${c.name ?? "it"} first`);
  const r = await vaultCall(c.config.connectUrl || connectBase(), key, { url, method, headers: { Accept: "application/json", ...(body !== undefined ? { "Content-Type": "application/json" } : {}) }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
  if (r.vaultError) throw new Error(r.vaultError);
  const text = await r.text();
  let data: unknown = text;
  try { data = text ? JSON.parse(text) : {}; } catch { /* text */ }
  if (!r.ok) {
    const msg = data && typeof data === "object" ? String((data as { message?: unknown; error?: { message?: unknown } }).message ?? (data as { error?: { message?: unknown } }).error?.message ?? "") : "";
    throw new Error(msg || `${new URL(url).host} answered ${r.status}`);
  }
  return data;
}

// ---------------------------------------------------------------- Supabase

const SB = "https://api.supabase.com/v1";

export async function supabaseProjects(project: Project, c: IntegrationRef): Promise<BackendProject[]> {
  const list = (await call(project, c, `${SB}/projects`)) as { id?: string; ref?: string; name?: string; region?: string; status?: string }[];
  return (Array.isArray(list) ? list : []).map((x) => ({ id: String(x.ref ?? x.id ?? ""), name: String(x.name ?? x.ref ?? x.id), ...(x.region ? { region: x.region } : {}), ...(x.status ? { status: x.status } : {}) })).filter((x) => /^[a-z0-9]{10,40}$/.test(x.id));
}

/** Supabase's keys: the browser-safe one (anon / publishable) and the server one (service_role / secret). */
async function supabaseKeys(project: Project, c: IntegrationRef, ref: string): Promise<{ anon: string; service?: string }> {
  const keys = (await call(project, c, `${SB}/projects/${ref}/api-keys?reveal=true`)) as { name?: string; type?: string; api_key?: string }[];
  const pick = (...names: string[]) => keys.find((k) => names.includes(String(k.name)) || names.includes(String(k.type)))?.api_key;
  const anon = pick("anon", "publishable");
  if (!anon) throw new Error("That project has no public (anon) key yet");
  const service = pick("service_role", "secret");
  return { anon, ...(service ? { service } : {}) };
}

/** Use this Supabase project: sign-in settings filled in, email sign-in + redirect URLs set, store tables made. */
export async function useSupabaseProject(project: Project, c: IntegrationRef, p: BackendProject, commit: Commit, opts: { siteUrl?: string } = {}): Promise<string[]> {
  const done: string[] = [];
  const { anon } = await supabaseKeys(project, c, p.id);
  const url = `https://${p.id}.supabase.co`;
  commit((q) => {
    let n = updateConnection(q, c.id, { config: { ...(connectionById(q, c.id)?.config ?? {}), projectRef: p.id, projectName: p.name } });
    if (n.auth) n = setAuthConfigValue(setAuthConfigValue(updateAuth(n, { backend: "supabase" }), "url", url), "anonKey", anon);
    return n;
  });
  done.push(`signs in with ${p.name}`);
  const allow = [opts.siteUrl, "http://localhost:5173/**", `${location.origin}/**`].filter((x): x is string => !!x && /^https?:\/\//.test(x));
  try {
    await call(project, c, `${SB}/projects/${p.id}/config/auth`, "PATCH", { external_email_enabled: true, ...(opts.siteUrl ? { site_url: opts.siteUrl } : {}), uri_allow_list: allow.join(",") });
    done.push("email sign-in + redirect addresses set");
  } catch { /* optional: older plans / permissions */ }
  if (project.store?.enabled) { await setupStoreTables(project, { ...c, config: { ...c.config, projectRef: p.id } }); done.push("order + stock tables ready"); }
  if (project.auth) done.push(...(await setupWrenSignin({ ...project, auth: { ...project.auth, backend: "supabase" } }, { ...c, config: { ...c.config, projectRef: p.id } }, commit)));
  return done;
}

// ---------------------------------------------------------------- Wren Sign-in (v1.0g-2)

/** Wren's public client ids (Connect's /signin/clients). */
async function wrenClients(base: string): Promise<Record<string, string>> {
  const r = await fetch(`${base.replace(/\/+$/, "")}/signin/clients`);
  if (!r.ok) throw new Error("Wren Connect didn't answer");
  return ((await r.json()) as { clients?: Record<string, string> }).clients ?? {};
}
const SB_NAME: Partial<Record<AuthProviderId, string>> = { google: "google", microsoft: "azure" };
const addId = (list: unknown, id: string) => { const ids = String(list ?? "").split(",").map((x) => x.trim()).filter(Boolean); return ids.includes(id) ? ids.join(",") : [...ids, id].join(","); };

/**
 * Let the backend accept Wren's sign-ins for the buttons that are on: Supabase gets Wren's Google / Microsoft client
 * ids added to its allowed list (yours stay); Firebase gets Google switched on with Wren's client id when it isn't
 * set up yet. GitHub on Supabase needs nothing here (the app's server swaps the sign-in). Remembers what worked.
 */
export async function setupWrenSignin(project: Project, c: IntegrationRef, commit: Commit): Promise<string[]> {
  const a = project.auth;
  const ref = c.config.projectRef;
  if (!a || !ref) return [];
  const base = c.config.connectUrl || connectBase();
  // Google on the builder's own login (ownGoogle) isn't Wren's to set up.
  const wanted = a.providers.filter((id) => brokerRoute(a.backend, id) && !(id === "google" && a.config.ownGoogle && a.config.ownGoogleClient));
  const ok: AuthProviderId[] = [];
  let clients: Record<string, string> = {};
  try { clients = await wrenClients(base); } catch { return []; }
  if (a.backend === "supabase") {
    const patch: Record<string, unknown> = {};
    let cur: Record<string, unknown> = {};
    try { cur = (await call(project, c, `${SB}/projects/${ref}/config/auth`)) as Record<string, unknown>; } catch { /* patch anyway */ }
    for (const id of wanted) {
      if (brokerRoute("supabase", id) === "server") { ok.push(id); continue; }
      const n = SB_NAME[id], cid = clients[id];
      if (!n || !cid) continue;
      patch[`external_${n}_enabled`] = true;
      patch[`external_${n}_client_id`] = addId(cur[`external_${n}_client_id`], cid);
      ok.push(id);
    }
    if (Object.keys(patch).length) {
      try { await call(project, c, `${SB}/projects/${ref}/config/auth`, "PATCH", patch); }
      catch { return []; }
    }
  } else if (wanted.includes("google") && clients.google) {
    const url = `https://identitytoolkit.googleapis.com/admin/v2/projects/${ref}/defaultSupportedIdpConfigs`;
    let have: { enabled?: boolean; clientId?: string } | null = null;
    try { have = (await call(project, c, `${url}/google.com`)) as { enabled?: boolean; clientId?: string }; } catch { have = null; }
    if (have?.enabled && have.clientId && have.clientId !== clients.google) {
      // The project already has its own Google sign-in (its own name on the screen): keep using it.
    } else {
      try {
        if (have) await call(project, c, `${url}/google.com?updateMask=enabled,clientId`, "PATCH", { enabled: true, clientId: clients.google });
        else await call(project, c, `${url}?idpId=google.com`, "POST", { name: `projects/${ref}/defaultSupportedIdpConfigs/google.com`, enabled: true, clientId: clients.google, clientSecret: "wren-signin" });
        ok.push("google");
      } catch { /* left on Firebase's own Google setup */ }
    }
  }
  commit((q) => setAuthConfigValue(setAuthConfigValue(q, "connectUrl", base), "wrenSignin", ok.join(",") || "none"));
  return ok.length ? [`one-click sign-in with ${ok.map((x) => x[0]!.toUpperCase() + x.slice(1)).join(", ")}`] : [];
}

/** Run supabase/wren-store.sql in the connected project (safe to run again). */
export async function setupStoreTables(project: Project, c: IntegrationRef): Promise<void> {
  const ref = c.config.projectRef;
  if (!ref) throw new Error("Pick a Supabase project first");
  await call(project, c, `${SB}/projects/${ref}/database/query`, "POST", { query: storeSql(project.store!) });
}

/** For the export: the server key that saves orders (straight into .env.local, never into the project). */
export async function supabaseServerEnv(project: Project): Promise<string[]> {
  const c = oneClickConn(project, "supabase");
  const ref = c?.config.projectRef;
  const githubSwap = brokered(project).some((id) => project.auth && brokerRoute(project.auth.backend, id) === "server");
  if (!c || !ref || !(project.store?.enabled || githubSwap || pushOn(project))) return [];
  const { service } = await supabaseKeys(project, c, ref);
  return service ? [`SUPABASE_URL=https://${ref}.supabase.co`, `SUPABASE_SERVICE_ROLE_KEY=${service}`] : [];
}

// ---------------------------------------------------------------- Firebase

const FB = "https://firebase.googleapis.com/v1beta1";

export async function firebaseProjects(project: Project, c: IntegrationRef): Promise<BackendProject[]> {
  const r = (await call(project, c, `${FB}/projects?pageSize=100`)) as { results?: { projectId?: string; displayName?: string; state?: string }[] };
  return (r.results ?? []).filter((x) => x.projectId && x.state !== "DELETED").map((x) => ({ id: String(x.projectId), name: String(x.displayName ?? x.projectId) }));
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Use this Firebase project: finds (or makes) its web app, fills in the web config, switches on email sign-in. */
export async function useFirebaseProject(project: Project, c: IntegrationRef, p: BackendProject, commit: Commit): Promise<string[]> {
  const done: string[] = [];
  const list = async () => ((await call(project, c, `${FB}/projects/${p.id}/webApps`)) as { apps?: { appId?: string; displayName?: string; state?: string }[] }).apps?.filter((a) => a.appId && a.state !== "DELETED") ?? [];
  let apps = await list();
  if (!apps.length) {
    await call(project, c, `${FB}/projects/${p.id}/webApps`, "POST", { displayName: project.name.slice(0, 40) || "Wren app" });
    for (let i = 0; i < 10 && !apps.length; i++) { await sleep(1500); apps = await list(); }
    if (!apps.length) throw new Error("Firebase is still making the web app: try again in a minute");
    done.push("web app created");
  }
  const app = apps.find((a) => a.displayName === project.name) ?? apps[0]!;
  const cfg = (await call(project, c, `${FB}/projects/${p.id}/webApps/${app.appId}/config`)) as Record<string, string>;
  if (!cfg.apiKey || !cfg.projectId) throw new Error("Firebase didn't send the web app settings");
  commit((q) => {
    let n = updateConnection(q, c.id, { config: { ...(connectionById(q, c.id)?.config ?? {}), projectRef: p.id, projectName: p.name, appId: String(app.appId) } });
    if (n.auth) {
      n = updateAuth(n, { backend: "firebase" });
      for (const k of ["apiKey", "authDomain", "projectId", "appId"]) if (cfg[k]) n = setAuthConfigValue(n, k, cfg[k]!);
    }
    return n;
  });
  done.push(`signs in with ${p.name}`);
  try {
    await call(project, c, `https://identitytoolkit.googleapis.com/admin/v2/projects/${p.id}/config?updateMask=signIn.email.enabled,signIn.email.passwordRequired`, "PATCH", { signIn: { email: { enabled: true, passwordRequired: true } } });
    done.push("email sign-in on");
  } catch { /* Authentication not started in this project yet: the README says where to switch it on */ }
  if (project.auth) done.push(...(await setupWrenSignin({ ...project, auth: { ...project.auth, backend: "firebase" } }, { ...c, config: { ...c.config, projectRef: p.id } }, commit)));
  return done;
}

/** v1.1k-3: the push token table in the connected Supabase project (safe to run again). */
export async function setupPushTable(project: Project): Promise<boolean> {
  const c = oneClickConn(project, "supabase");
  const ref = c?.config.projectRef;
  if (!c || !ref) return false;
  await call(project, c, `${SB}/projects/${ref}/database/query`, "POST", { query: PUSH_SQL });
  return true;
}

/** v1.1k-3: Android's google-services.json from the connected Firebase project (makes the Android app there when it's missing). */
export async function firebaseAndroidConfig(project: Project, packageName: string): Promise<string | null> {
  const c = oneClickConn(project, "firebase");
  const ref = c?.config.projectRef;
  if (!c || !ref) return null;
  const list = async () => ((await call(project, c, `${FB}/projects/${ref}/androidApps`)) as { apps?: { appId?: string; packageName?: string; state?: string }[] }).apps?.filter((a) => a.appId && a.state !== "DELETED") ?? [];
  let app = (await list()).find((a) => a.packageName === packageName);
  if (!app) {
    await call(project, c, `${FB}/projects/${ref}/androidApps`, "POST", { packageName, displayName: project.name.slice(0, 40) || "Wren app" });
    for (let i = 0; i < 10 && !app; i++) { await sleep(1500); app = (await list()).find((a) => a.packageName === packageName); }
    if (!app) throw new Error("Firebase is still making the Android app: export again in a minute");
  }
  const cfg = (await call(project, c, `${FB}/projects/${ref}/androidApps/${app.appId}/config`)) as { configFileContents?: string };
  if (!cfg.configFileContents) throw new Error("Firebase didn't send google-services.json");
  const bin = atob(cfg.configFileContents);
  return new TextDecoder().decode(Uint8Array.from(bin, (ch) => ch.charCodeAt(0)));
}
