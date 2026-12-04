/**
 * Wren Sign-in (v1.0g-2): "Sign in with Google / Microsoft / GitHub" for apps people build with Wren, with
 * no provider setup on their side. Wren's own OAuth apps sign the visitor in here; Connect hands the result only to
 * the app's own origin (postMessage target) and keeps nothing:
 *   - the provider's ID token (Google, Microsoft) for backends that accept outside ID tokens
 *     (Supabase signInWithIdToken, Firebase signInWithCredential), with the app's nonce inside;
 *   - a short-lived Wren identity token (ES256 JWT, aud = the app's origin, keys at /signin/jwks) the app's own
 *     server can check, used for GitHub (no ID tokens) and any custom backend.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const SIGNIN_PROVIDERS = ["google", "microsoft", "github"] as const;
export type SigninProvider = (typeof SIGNIN_PROVIDERS)[number];
export const isSigninProvider = (x: string): x is SigninProvider => (SIGNIN_PROVIDERS as readonly string[]).includes(x);

/** Scopes + authorize extras for signing a visitor in (not the integration scopes). */
export const SIGNIN_AUTH: Record<SigninProvider, { scopes: string[]; extra: Record<string, string> }> = {
  google: { scopes: ["openid", "email", "profile"], extra: { prompt: "select_account" } },
  microsoft: { scopes: ["openid", "email", "profile"], extra: { prompt: "select_account" } },
  github: { scopes: ["read:user", "user:email"], extra: { allow_signup: "true" } },
};

export interface Identity {
  provider: SigninProvider;
  /** The provider's own user id. */
  id: string;
  email: string;
  email_verified: boolean;
  name?: string;
  picture?: string;
}

const enc = new TextEncoder();
export const b64u = (b: Uint8Array | string) => Buffer.from(typeof b === "string" ? enc.encode(b) : b).toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
const fromB64u = (s: string) => Buffer.from(s.replace(/-/g, "+").replace(/_/g, "/"), "base64");

/** Payload of a JWT, unchecked (only for tokens Connect just got straight from the provider over TLS). */
export function jwtPayload(token: string): Record<string, unknown> {
  try { return JSON.parse(fromB64u(token.split(".")[1] ?? "").toString("utf8")) as Record<string, unknown>; } catch { return {}; }
}

/** ES256 signature of header.payload with a P-256 private key (raw r||s, as JWS wants). */
async function es256(key: CryptoKey, header: Record<string, unknown>, payload: Record<string, unknown>): Promise<string> {
  const head = `${b64u(JSON.stringify(header))}.${b64u(JSON.stringify(payload))}`;
  const sig = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, enc.encode(head)));
  return `${head}.${b64u(sig)}`;
}

export interface Signin {
  /** Public keys apps check identity tokens with. */
  jwks(): Promise<{ keys: Record<string, unknown>[] }>;
  /** Wren identity token for one app origin (5 minutes). */
  issue(who: Identity, aud: string, nonce: string): Promise<string>;
  /** v2.4a: check a Wren identity token this server issued (signature, issuer, expiry); its claims, or null. */
  verify(token: string): Promise<Record<string, unknown> | null>;
}

/** Signing key in DATA_DIR/signin-key.json (made on first use, kept so tokens stay checkable across restarts). */
export async function createSignin(o: { dir: string; issuer: string }): Promise<Signin> {
  mkdirSync(o.dir, { recursive: true });
  const file = join(o.dir, "signin-key.json");
  let jwk: JsonWebKey & { kid?: string };
  if (existsSync(file)) jwk = JSON.parse(readFileSync(file, "utf8")) as JsonWebKey & { kid?: string };
  else {
    const pair = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
    jwk = { ...((await crypto.subtle.exportKey("jwk", pair.privateKey)) as JsonWebKey), kid: `w${Date.now().toString(36)}` };
    writeFileSync(`${file}.tmp`, JSON.stringify(jwk), { mode: 0o600 });
    renameSync(`${file}.tmp`, file);
  }
  const kid = jwk.kid ?? "w1";
  const priv = await crypto.subtle.importKey("jwk", { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y, d: jwk.d } as JsonWebKey, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const pub = { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y, kid, alg: "ES256", use: "sig" };
  const verifyKey = await crypto.subtle.importKey("jwk", { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y } as JsonWebKey, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
  return {
    async jwks() { return { keys: [pub] }; },
    async verify(token) {
      const [h, p, sig] = String(token).split(".");
      if (!h || !p || !sig) return null;
      const ok = await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, verifyKey, fromB64u(sig), enc.encode(`${h}.${p}`)).catch(() => false);
      if (!ok) return null;
      const c = jwtPayload(token);
      return c.iss === o.issuer && Number(c.exp) > Date.now() / 1000 ? c : null;
    },
    async issue(who, aud, nonce) {
      const now = Math.floor(Date.now() / 1000);
      return es256(priv, { alg: "ES256", typ: "JWT", kid }, {
        iss: o.issuer, aud, sub: `${who.provider}|${who.id}`, iat: now, exp: now + 300,
        email: who.email, email_verified: who.email_verified, provider: who.provider,
        ...(who.name ? { name: who.name } : {}), ...(who.picture ? { picture: who.picture } : {}), ...(nonce ? { nonce } : {}),
      });
    },
  };
}

/** Who signed in, from the provider's answer (ID token claims, or GitHub's API). */
export async function identityOf(provider: SigninProvider, tokens: { access_token: string; id_token?: string }, extra: { githubApi?: string } = {}): Promise<Identity> {
  if (provider === "github") {
    const api = extra.githubApi ?? "https://api.github.com";
    const h = { Authorization: `Bearer ${tokens.access_token}`, Accept: "application/vnd.github+json", "User-Agent": "wren-connect" };
    const u = (await (await fetch(`${api}/user`, { headers: h, signal: AbortSignal.timeout(10_000) })).json()) as { id?: number; login?: string; name?: string; avatar_url?: string };
    const emails = (await (await fetch(`${api}/user/emails`, { headers: h, signal: AbortSignal.timeout(10_000) })).json().catch(() => [])) as { email: string; primary: boolean; verified: boolean }[];
    const e = (Array.isArray(emails) ? emails : []).find((x) => x.primary && x.verified) ?? (Array.isArray(emails) ? emails : []).find((x) => x.verified);
    if (!u.id || !e) throw Object.assign(new Error("Your GitHub account needs a verified email"), { status: 403 });
    return { provider, id: String(u.id), email: e.email, email_verified: true, ...(u.name || u.login ? { name: String(u.name || u.login) } : {}), ...(u.avatar_url ? { picture: u.avatar_url } : {}) };
  }
  if (!tokens.id_token) throw Object.assign(new Error(`${provider} didn't send an ID token`), { status: 502 });
  const c = jwtPayload(tokens.id_token);
  const email = String(c.email ?? c.preferred_username ?? "");
  const name = typeof c.name === "string" ? c.name : undefined;
  // Microsoft personal accounts don't send email_verified; their sign-in email is the account itself.
  const verified = c.email_verified === true || c.email_verified === "true" || (provider === "microsoft" && !!email && c.email_verified === undefined);
  if (!c.sub || !email) throw Object.assign(new Error("The account didn't share an email"), { status: 403 });
  return { provider, id: String(c.sub), email, email_verified: verified, ...(name ? { name } : {}), ...(typeof c.picture === "string" ? { picture: c.picture } : {}) };
}

/** Is this a web origin an app can be on (https anywhere, http only on this computer)? */
export function appOrigin(v: string | null): string | null {
  if (!v) return null;
  try {
    const u = new URL(v);
    if (u.origin !== v.replace(/\/+$/, "")) return null;
    if (u.protocol === "https:") return u.origin;
    if (u.protocol === "http:" && /^(127\.0\.0\.1|localhost|\[::1\])$/.test(u.hostname)) return u.origin;
    return null;
  } catch { return null; }
}
