import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { join } from "node:path";
import { seal, unseal } from "./functions.ts";
import { PRESETS, providersFromEnv, type Provider } from "./providers.ts";

/**
 * v2.5g one-click sign-in apps saved from the admin page (instead of editing .env and restarting): each provider's
 * client ID / secret (+ optional scopes / extra), sealed on disk with this server's own key and applied live.
 * .env always wins: a provider set there can't be changed from the page.
 */
export interface SavedApp { clientId: string; clientSecret: string; scopes?: string; extra?: string; at: number; by: string }
const FIELDS = /^[A-Za-z0-9._~:/+=@|-]{1,4096}$/;

export function createOAuthApps(o: { dir: string; env: Record<string, string | undefined> }) {
  mkdirSync(o.dir, { recursive: true });
  const keyFile = join(o.dir, "oauth-apps.key"), file = join(o.dir, "oauth-apps.sealed");
  if (!existsSync(keyFile)) writeFileSync(keyFile, randomBytes(32).toString("base64url"), { mode: 0o600 });
  const key = readFileSync(keyFile, "utf8").trim();
  let apps: Record<string, SavedApp> = existsSync(file) ? unseal<Record<string, SavedApp>>(key, readFileSync(file, "utf8")) ?? {} : {};
  const added = new Set<string>(); // what apply() put in, so it only ever takes those back out
  const save = () => { writeFileSync(`${file}.tmp`, seal(key, apps), { mode: 0o600 }); renameSync(`${file}.tmp`, file); };
  const envName = (id: string) => `WREN_OAUTH_${id.toUpperCase().replace(/[^A-Z0-9]/g, "_")}_`;
  const fromEnv = (id: string) => !!o.env[`${envName(id)}CLIENT_ID`]?.trim();
  /** The saved apps as env-style keys, so they go through exactly the same parsing as .env ones. */
  const asEnv = () => {
    const e: Record<string, string> = {};
    for (const [id, a] of Object.entries(apps)) {
      if (fromEnv(id)) continue;
      const P = envName(id);
      e[`${P}CLIENT_ID`] = a.clientId; e[`${P}CLIENT_SECRET`] = a.clientSecret;
      if (a.scopes !== undefined && a.scopes !== "") e[`${P}SCOPES`] = a.scopes;
      if (a.extra) e[`${P}EXTRA`] = a.extra;
    }
    return e;
  };
  return {
    /** Apply to the live provider table (env-configured ones untouched). */
    apply(into: Record<string, Provider>) {
      for (const id of added) delete into[id];
      added.clear();
      for (const [id, p] of Object.entries(providersFromEnv(asEnv()))) if (!into[id]) { into[id] = p; added.add(id); }
    },
    list() {
      return Object.entries(PRESETS).map(([id, p]) => ({ id, name: p.name, scopes: p.scopes ?? [], source: fromEnv(id) ? "env" as const : apps[id] ? "saved" as const : null, ...(apps[id] ? { savedAt: apps[id]!.at, by: apps[id]!.by, clientId: apps[id]!.clientId } : {}) }));
    },
    set(id: string, b: { clientId?: unknown; clientSecret?: unknown; scopes?: unknown; extra?: unknown }, by: string): void {
      if (!PRESETS[id]) throw Object.assign(new Error("Unknown provider"), { status: 404 });
      if (fromEnv(id)) throw Object.assign(new Error("This one is set in the server's .env: change it there"), { status: 409 });
      const clientId = String(b.clientId ?? "").trim(), clientSecret = String(b.clientSecret ?? "").trim();
      if (!FIELDS.test(clientId) || !FIELDS.test(clientSecret)) throw Object.assign(new Error("Paste the client ID and client secret exactly as the provider shows them"), { status: 400 });
      const scopes = b.scopes === undefined ? undefined : String(b.scopes).trim().slice(0, 2000);
      const extra = b.extra === undefined ? undefined : String(b.extra).trim().slice(0, 2000);
      apps = { ...apps, [id]: { clientId, clientSecret, ...(scopes !== undefined ? { scopes } : {}), ...(extra ? { extra } : {}), at: Date.now(), by } };
      save();
    },
    remove(id: string): boolean { if (!apps[id]) return false; const { [id]: _gone, ...rest } = apps; apps = rest; save(); return true; },
  };
}
export type OAuthApps = ReturnType<typeof createOAuthApps>;
