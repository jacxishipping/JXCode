/**
 * POST /api/connect: runs one of the project's saved API requests with its secret added on the server.
 * The browser sends { connection, endpoint, inputs }; only requests saved in Wren can run (no open proxy) and
 * only their declared {params} are used. Secrets come from env vars: <PREFIX>_API_KEY, _TOKEN, _USERNAME,
 * _PASSWORD, or for OAuth 2 _CLIENT_ID, _CLIENT_SECRET, _REFRESH_TOKEN (+ optional _ACCESS_TOKEN).
 */
import { buildRequest, readReply, shapeReply, type ConnSpec, type Inputs } from "../src/runtime/connect";

export type Env = Record<string, string | undefined>;
type Fetch = (input: string, init?: { method?: string; headers?: Record<string, string>; body?: string; signal?: AbortSignal }) => Promise<Response>;

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
const MAX_REPLY = 2_000_000;
/** Fresh OAuth access tokens, per warm server instance. */
const tokens = new Map<string, { token: string; until: number }>();

async function refresh(c: ConnSpec, env: Env, f: Fetch): Promise<string | undefined> {
  const rt = env[`${c.env}_REFRESH_TOKEN`];
  if (!c.oauth || !rt) return undefined;
  const form = new URLSearchParams({ grant_type: "refresh_token", refresh_token: rt, client_id: env[`${c.env}_CLIENT_ID`] || c.oauth.clientId });
  const secret = env[`${c.env}_CLIENT_SECRET`];
  if (secret) form.set("client_secret", secret);
  const res = await f(c.oauth.tokenUrl, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" }, body: form.toString() });
  const body = (await readReply(res)) as { access_token?: string; expires_in?: number };
  if (!res.ok || !body.access_token) throw new Error(`OAuth refresh failed (${res.status})`);
  tokens.set(c.id, { token: body.access_token, until: Date.now() + Math.max(60, Number(body.expires_in ?? 3600) - 60) * 1000 });
  return body.access_token;
}

/** One-click connections: a fresh access token from Wren Connect's vault, using this connection's app key. */
async function vaultToken(c: ConnSpec, env: Env, f: Fetch): Promise<string> {
  const key = env[`${c.env}_WREN_KEY`];
  const base = (env.WREN_CONNECT_URL || c.connect?.url || "").replace(/\/+$/, "");
  if (!key) throw new Error(`Missing ${c.env}_WREN_KEY`);
  if (!base) throw new Error("Missing WREN_CONNECT_URL");
  const res = await f(`${base}/vault/token`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key }) });
  const body = (await readReply(res)) as { access_token?: string; expires_in?: number; message?: string };
  if (!res.ok || !body.access_token) throw new Error(`Wren Connect couldn't get a token (${res.status}${body.message ? `: ${body.message}` : ""})`);
  tokens.set(c.id, { token: body.access_token, until: Date.now() + Math.max(60, Number(body.expires_in ?? 3000) - 60) * 1000 });
  return body.access_token;
}

export async function handleConnect(req: Request, connections: Record<string, ConnSpec>, env: Env, f: Fetch = fetch): Promise<Response> {
  if (req.method !== "POST") return json(405, { error: "Use POST" });
  const raw = await req.text();
  if (raw.length > 64_000) return json(413, { error: "Too big" });
  let body: { connection?: unknown; endpoint?: unknown; inputs?: unknown };
  try { body = JSON.parse(raw) as typeof body; } catch { return json(400, { error: "Send JSON" }); }
  const c = connections[String(body.connection ?? "")];
  const ep = c?.endpoints[String(body.endpoint ?? "")];
  if (!c || !ep) return json(404, { error: "No such saved request" });
  // Only the declared params, as plain values.
  const given = body.inputs && typeof body.inputs === "object" ? (body.inputs as Record<string, unknown>) : {};
  const inputs: Inputs = Object.fromEntries(ep.params.filter((p) => p.key in given).map((p) => [p.key, given[p.key]]));
  const cached = () => { const t = tokens.get(c.id); return t && t.until > Date.now() ? t.token : undefined; };
  const secret = (field: string) => (field === "ACCESS_TOKEN" ? cached() ?? (c.auth === "connect" ? undefined : env[`${c.env}_ACCESS_TOKEN`]) : env[`${c.env}_${field}`]);
  const run = async () => {
    const r = buildRequest(c, String(body.endpoint), inputs, secret);
    return f(r.url, { method: r.method, headers: { Accept: "application/json", ...r.headers }, ...(r.body !== undefined ? { body: r.body } : {}), signal: AbortSignal.timeout(15_000) });
  };
  try {
    if (c.auth === "oauth2" && !secret("ACCESS_TOKEN")) await refresh(c, env, f);
    if (c.auth === "connect" && !cached()) await vaultToken(c, env, f);
    let res = await run();
    if (res.status === 401 && c.auth === "oauth2" && env[`${c.env}_REFRESH_TOKEN`]) { tokens.delete(c.id); await refresh(c, env, f); res = await run(); }
    if (res.status === 401 && c.auth === "connect") { tokens.delete(c.id); await vaultToken(c, env, f); res = await run(); }
    const text = await res.text();
    if (text.length > MAX_REPLY) return json(502, { error: "The API sent back more than 2 MB" });
    // Live data sources (v1.0j): sheet rows / Airtable / Notion / Firestore records come back as plain records.
    if (ep.shape && res.ok) { try { return json(res.status, shapeReply(ep.shape, JSON.parse(text))); } catch { /* not JSON: as is */ } }
    return new Response(text, { status: res.status, headers: { "Content-Type": res.headers.get("content-type") ?? "application/json", "Cache-Control": "no-store" } });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    // Missing secrets name the env var (never its value); everything else is a gateway error.
    if (msg.startsWith("Missing ")) return json(500, { error: `Server is missing ${msg.slice(8)}` });
    if (msg.includes("needs a value for")) return json(400, { error: msg });
    return json(502, { error: `The API call failed: ${msg}` });
  }
}
