/**
 * POST /api/wren-signin (v1.0g-2): GitHub sign-in for Supabase apps through Wren Sign-in. GitHub has no ID tokens
 * Supabase could take, so Wren Connect sends this page a short-lived Wren identity token (ES256, aud = this site).
 * This function checks it against Wren's public keys and asks Supabase (server key) for a one-time sign-in token
 * for that verified email; the browser swaps it for a session. Env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY,
 * optional WREN_CONNECT_URL and SITE_URL.
 */
export type Env = Record<string, string | undefined>;
type Fetch = (input: string, init?: { method?: string; headers?: Record<string, string>; body?: string }) => Promise<Response>;

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
const fromB64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
let keys: { at: number; list: JsonWebKey[] } | null = null;

/** Check a Wren identity token: Wren's signature, this site as audience, not expired. */
export async function verifyIdentity(token: string, o: { connectUrl: string; audience: string; f?: Fetch; now?: number }): Promise<Record<string, unknown>> {
  const [h, p, sig] = token.split(".");
  if (!h || !p || !sig) throw new Error("Not a sign-in token");
  const head = JSON.parse(new TextDecoder().decode(fromB64u(h))) as { alg?: string; kid?: string };
  const claims = JSON.parse(new TextDecoder().decode(fromB64u(p))) as Record<string, unknown>;
  if (head.alg !== "ES256") throw new Error("Unexpected token type");
  const base = o.connectUrl.replace(/\/+$/, "");
  if (!keys || Date.now() - keys.at > 3_600_000) {
    const r = await (o.f ?? fetch)(`${base}/signin/jwks`, { method: "GET" });
    keys = { at: Date.now(), list: ((await r.json()) as { keys: JsonWebKey[] }).keys ?? [] };
  }
  const jwk = keys.list.find((k) => (k as { kid?: string }).kid === head.kid) ?? keys.list[0];
  if (!jwk) throw new Error("No Wren keys");
  const key = await crypto.subtle.importKey("jwk", { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y } as JsonWebKey, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
  const ok = await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, key, fromB64u(sig), new TextEncoder().encode(`${h}.${p}`));
  if (!ok) throw new Error("Bad signature");
  const now = Math.floor((o.now ?? Date.now()) / 1000);
  if (claims.iss !== base) throw new Error("Not from Wren");
  if (claims.aud !== o.audience) throw new Error("Not for this site");
  if (typeof claims.exp !== "number" || claims.exp < now) throw new Error("Sign-in expired. Try again.");
  if (claims.email_verified !== true || typeof claims.email !== "string") throw new Error("Email not verified");
  return claims;
}

export async function handleWrenSignin(req: Request, o: { connectUrl: string }, env: Env, f: Fetch = fetch): Promise<Response> {
  if (req.method !== "POST") return json(405, { error: "Use POST" });
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return json(500, { error: "Server is missing SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY" });
  let b: { identity?: string };
  try { b = JSON.parse(await req.text()) as { identity?: string }; } catch { return json(400, { error: "Send JSON" }); }
  const site = (env.SITE_URL || new URL(req.url).origin).replace(/\/+$/, "");
  let who: Record<string, unknown>;
  try { who = await verifyIdentity(String(b.identity ?? ""), { connectUrl: env.WREN_CONNECT_URL || o.connectUrl, audience: site, f }); }
  catch (e) { return json(401, { error: (e as Error).message }); }
  const sb = env.SUPABASE_URL.replace(/\/+$/, "");
  const r = await f(`${sb}/auth/v1/admin/generate_link`, {
    method: "POST",
    headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ type: "magiclink", email: who.email, data: { full_name: who.name ?? "", avatar_url: who.picture ?? "", provider: who.provider } }),
  });
  const d = (await r.json().catch(() => ({}))) as { hashed_token?: string; properties?: { hashed_token?: string }; msg?: string };
  const token_hash = d.hashed_token ?? d.properties?.hashed_token;
  if (!r.ok || !token_hash) return json(502, { error: d.msg ?? `Supabase answered ${r.status}` });
  return json(200, { token_hash });
}
