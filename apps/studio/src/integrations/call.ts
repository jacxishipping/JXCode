import { connSpec, connectionById, connectionName, type Project } from "../../../../packages/core/src/index.ts";
import { buildRequest, readReply, shapeReply } from "../../../../packages/compiler-react/runtime/connect.ts";
import { native, refreshOAuth, type OAuthApp } from "./oauth.ts";
import { vaultGet, vaultSet } from "./vault.ts";
import { connectBase, vaultCall } from "./oneclick.ts";

/**
 * Run a saved request from the studio (Test button + Preview). Same request builder as exported apps; secrets
 * come from the on-device vault. The desktop app calls without browser CORS limits.
 */

export interface CallResult { status: number; ok: boolean; ms: number; reply: unknown }

export const oauthAppOf = (project: Project, connId: string, secrets: Record<string, string>): OAuthApp | null => {
  const o = connectionById(project, connId)?.api?.oauth;
  return o ? { ...o, ...(secrets.CLIENT_SECRET ? { clientSecret: secrets.CLIENT_SECRET } : {}) } : null;
};

export async function callSaved(project: Project, connId: string, epId: string, inputs: Record<string, unknown>): Promise<CallResult> {
  const c = connectionById(project, connId);
  const spec = c ? connSpec(project, c) : null;
  if (!c || !spec) throw new Error("That connection was removed");
  let secrets = await vaultGet(project.id, connId);
  if (c.api?.auth === "connect") {
    // One-click: Connect adds the token and makes the call, so the studio never holds one.
    if (!secrets.WREN_KEY) throw new Error(`Connect ${connectionName(c)} first (one click, no keys)`);
    const r = buildRequest(spec, epId, inputs, (f) => (f === "ACCESS_TOKEN" ? "via-connect" : undefined));
    const { Authorization: _drop, ...headers } = r.headers;
    const t0 = performance.now();
    const res = await vaultCall(c.config.connectUrl || connectBase(), secrets.WREN_KEY, { url: r.url, method: r.method, headers, ...(r.body !== undefined ? { body: r.body } : {}) });
    if (res.vaultError) throw new Error(res.status === 401 ? `${connectionName(c)} needs signing in again: ${res.vaultError}` : res.vaultError);
    const raw = await readReply(res);
    const reply = res.ok ? shapeReply(spec.endpoints[epId]?.shape, raw) : raw;
    return { status: res.status, ok: res.ok, ms: Math.round(performance.now() - t0), reply };
  }
  const app = c.api?.auth === "oauth2" ? oauthAppOf(project, connId, secrets) : null;
  const renew = async () => {
    if (!app || !secrets.REFRESH_TOKEN) return false;
    const t = await refreshOAuth(app, secrets.REFRESH_TOKEN);
    await vaultSet(project.id, connId, { ...t });
    secrets = { ...secrets, ...t };
    return true;
  };
  if (app && secrets.EXPIRES_AT && Number(secrets.EXPIRES_AT) < Date.now() + 30_000) await renew().catch(() => false);
  const send = async () => {
    const r = buildRequest(spec, epId, inputs, (f) => secrets[f]);
    const init = { method: r.method, headers: { Accept: "application/json", ...r.headers }, ...(r.body !== undefined ? { body: r.body } : {}) };
    const n = native();
    if (n?.fetch) { const x = await n.fetch(r.url, init); return { status: x.status, ok: x.status < 400, text: async () => x.text }; }
    try { const res = await fetch(r.url, init); return { status: res.status, ok: res.ok, text: () => res.text() }; }
    catch { throw new Error("The API didn't answer, or it blocks calls from browsers (CORS). It still works in the exported app (through its server) and in the Wren desktop app."); }
  };
  const t0 = performance.now();
  let res = await send();
  if (res.status === 401 && app && (await renew().catch(() => false))) res = await send();
  const raw = await readReply(res);
  const reply = res.ok ? shapeReply(spec.endpoints[epId]?.shape, raw) : raw;
  return { status: res.status, ok: res.ok, ms: Math.round(performance.now() - t0), reply };
}
