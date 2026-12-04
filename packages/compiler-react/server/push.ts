/**
 * Push notifications for this app (api/push/register, api/push/unregister, api/push/send).
 * Phones and browsers register here; the server keeps their tokens (your Supabase project, or Wren Connect's
 * push store when there's no database) and sends through each platform's own service:
 *   Expo push (React Native apps), APNs (iOS apps), FCM (Android apps), Web Push (the website).
 * No SDKs: plain HTTPS (+ HTTP/2 for APNs) and Web Crypto, so it runs on any Node host.
 * Sending needs PUSH_ADMIN_TOKEN (Wren fills it in); registering doesn't, and a device can only add itself.
 */

export type Env = Record<string, string | undefined>;
type Fetch = (input: string, init?: { method?: string; headers?: Record<string, string>; body?: string | Uint8Array; signal?: AbortSignal }) => Promise<Response>;
export type PushKind = "expo" | "apns" | "fcm" | "web";
export interface WebSub { endpoint: string; keys: { p256dh: string; auth: string } }
export interface PushDevice { token: string; kind: PushKind; platform: string; user?: string; email?: string; topics: string[]; sandbox?: boolean; sub?: WebSub; updated?: string }
export interface PushSite {
  name: string;
  /** Topic ids people can join, and the ones every device joins. */
  topics: string[];
  auto: string[];
  store: "supabase" | "connect";
  connectUrl?: string;
  /** Sign-in, to tie a device to the signed-in person (public values only). */
  auth?: { backend: "supabase" | "firebase"; url?: string; anonKey?: string; apiKey?: string };
  apns?: { bundleId: string };
  fcm?: { project: string; wrenKeyEnv?: string };
  web?: { publicKey: string };
  orders?: { title: string; body: string };
}
export interface PushMessage { title: string; body?: string; url?: string; topic?: string; user?: string; email?: string; data?: Record<string, string> }
export interface SendResult { devices: number; sent: number; failed: number; removed: number; errors: string[] }
/** HTTP/2 POST (APNs only speaks HTTP/2). Swappable for tests. */
export type H2 = (origin: string, path: string, headers: Record<string, string>, body: string) => Promise<{ status: number; body: string }>;

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Content-Type, Authorization", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...CORS } });
const preflight = () => new Response(null, { status: 204, headers: CORS });
const enc = new TextEncoder();
const b64u = (u: Uint8Array) => { let s = ""; for (const b of u) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
const unb64u = (s: string) => { const t = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)); const u = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) u[i] = t.charCodeAt(i); return u; };
const cat = (...parts: Uint8Array[]) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };
const same = (a: string, b: string) => { if (!a || a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };
const pem = (s: string) => s.replace(/\\n/g, "\n");
const der = (p: string) => unb64u(pem(p).replace(/-----[^-]+-----/g, "").replace(/\s+/g, "").replace(/\+/g, "-").replace(/\//g, "_"));

async function readJson(req: Request, max = 20_000): Promise<Record<string, unknown> | null> {
  const raw = await req.text();
  if (raw.length > max) return null;
  try { const v = JSON.parse(raw) as unknown; return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null; } catch { return null; }
}

/* ------------------------------------------------------------------ signed JWTs */

async function jwt(alg: "ES256" | "RS256", header: Record<string, string>, claims: Record<string, unknown>, key: CryptoKey): Promise<string> {
  const head = b64u(enc.encode(JSON.stringify({ alg, typ: "JWT", ...header })));
  const body = b64u(enc.encode(JSON.stringify(claims)));
  const sig = alg === "ES256"
    ? await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, enc.encode(`${head}.${body}`))
    : await crypto.subtle.sign({ name: "RSASSA-PKCS1-v1_5" }, key, enc.encode(`${head}.${body}`));
  return `${head}.${body}.${b64u(new Uint8Array(sig))}`;
}
const keyCache = new Map<string, { value: string; until: number }>();
const cached = async (k: string, ms: number, make: () => Promise<string>) => { const c = keyCache.get(k); if (c && c.until > Date.now()) return c.value; const value = await make(); keyCache.set(k, { value, until: Date.now() + ms }); return value; };

/* ------------------------------------------------------------------ who's signed in */

async function whoIs(req: Request, site: PushSite, f: Fetch): Promise<{ id: string; email?: string } | null | "bad"> {
  const bearer = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  if (!bearer || !site.auth) return null;
  try {
    if (site.auth.backend === "supabase" && site.auth.url) {
      const r = await f(`${site.auth.url.replace(/\/+$/, "")}/auth/v1/user`, { headers: { apikey: site.auth.anonKey ?? "", Authorization: `Bearer ${bearer}` } });
      if (!r.ok) return "bad";
      const u = (await r.json()) as { id?: string; email?: string };
      return u.id ? { id: String(u.id), ...(u.email ? { email: String(u.email).toLowerCase() } : {}) } : "bad";
    }
    if (site.auth.backend === "firebase" && site.auth.apiKey) {
      const r = await f(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(site.auth.apiKey)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ idToken: bearer }) });
      if (!r.ok) return "bad";
      const u = ((await r.json()) as { users?: { localId?: string; email?: string }[] }).users?.[0];
      return u?.localId ? { id: u.localId, ...(u.email ? { email: u.email.toLowerCase() } : {}) } : "bad";
    }
  } catch { return "bad"; }
  return null;
}

/* ------------------------------------------------------------------ token stores */

export interface PushStore { put(d: PushDevice): Promise<void>; remove(tokens: string[]): Promise<void>; find(q: { topic?: string; user?: string; email?: string }): Promise<PushDevice[]> }

function supabaseStore(env: Env, f: Fetch): PushStore {
  const base = `${env.SUPABASE_URL!.replace(/\/+$/, "")}/rest/v1/wren_push_tokens`;
  const h = { apikey: env.SUPABASE_SERVICE_ROLE_KEY!, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY!}`, "Content-Type": "application/json" };
  const quote = (s: string) => `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
  const row = (r: Record<string, unknown>): PushDevice => ({ token: String(r.token), kind: r.kind as PushKind, platform: String(r.platform ?? ""), topics: (r.topics as string[] | null) ?? [], ...(r.user_id ? { user: String(r.user_id) } : {}), ...(r.email ? { email: String(r.email) } : {}), ...(r.sandbox ? { sandbox: true } : {}), ...(r.sub ? { sub: r.sub as WebSub } : {}) });
  return {
    async put(d) {
      const r = await f(`${base}?on_conflict=token`, { method: "POST", headers: { ...h, Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify({ token: d.token, kind: d.kind, platform: d.platform, user_id: d.user ?? null, email: d.email ?? null, topics: d.topics, sandbox: !!d.sandbox, sub: d.sub ?? null, updated_at: new Date().toISOString() }) });
      if (!r.ok) throw new Error(`Supabase said ${r.status} (run supabase/wren-push.sql once)`);
    },
    async remove(tokens) {
      for (let i = 0; i < tokens.length; i += 100) await f(`${base}?token=in.(${encodeURIComponent(tokens.slice(i, i + 100).map(quote).join(","))})`, { method: "DELETE", headers: h });
    },
    async find(q) {
      const where = q.user ? `user_id=eq.${encodeURIComponent(q.user)}` : q.email ? `email=eq.${encodeURIComponent(q.email.toLowerCase())}` : q.topic ? `topics=cs.${encodeURIComponent(`{${quote(q.topic)}}`)}` : "";
      const out: PushDevice[] = [];
      for (let from = 0; from < 100_000; from += 1000) {
        const r = await f(`${base}?select=*${where ? `&${where}` : ""}&order=token`, { headers: { ...h, Range: `${from}-${from + 999}` } });
        if (!r.ok) throw new Error(`Supabase said ${r.status}`);
        const rows = (await r.json()) as Record<string, unknown>[];
        out.push(...rows.map(row));
        if (rows.length < 1000) break;
      }
      return out;
    },
  };
}

/** No database of your own: Wren Connect keeps this app's tokens (the WREN_PUSH_KEY only works for this app). */
function connectStore(site: PushSite, env: Env, f: Fetch): PushStore {
  const base = (env.WREN_CONNECT_URL || site.connectUrl || "").replace(/\/+$/, "");
  const key = env.WREN_PUSH_KEY;
  const call = async (action: string, body: unknown) => {
    if (!key) throw new Error("Missing WREN_PUSH_KEY");
    if (!base) throw new Error("Missing WREN_CONNECT_URL");
    const r = await f(`${base}/push/${action}`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` }, body: JSON.stringify(body) });
    const out = (await r.json().catch(() => ({}))) as { devices?: PushDevice[]; message?: string };
    if (!r.ok) throw new Error(`Wren Connect said ${r.status}${out.message ? `: ${out.message}` : ""}`);
    return out;
  };
  return {
    async put(d) { await call("put", { device: d }); },
    async remove(tokens) { if (tokens.length) await call("remove", { tokens }); },
    async find(q) { return (await call("find", q)).devices ?? []; },
  };
}

export function storeFor(site: PushSite, env: Env, f: Fetch): PushStore {
  if (site.store === "supabase" && env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY) return supabaseStore(env, f);
  return connectStore(site, env, f);
}

/* ------------------------------------------------------------------ senders */

type Outcome = "sent" | "gone" | string;
const deepLink = (m: PushMessage) => ({ ...(m.data ?? {}), ...(m.url ? { url: m.url } : {}) });

async function sendExpo(devs: PushDevice[], m: PushMessage, env: Env, f: Fetch): Promise<Outcome[]> {
  const out: Outcome[] = [];
  for (let i = 0; i < devs.length; i += 100) {
    const chunk = devs.slice(i, i + 100);
    const r = await f("https://exp.host/--/api/v2/push/send", { method: "POST", headers: { Accept: "application/json", "Content-Type": "application/json", ...(env.EXPO_ACCESS_TOKEN ? { Authorization: `Bearer ${env.EXPO_ACCESS_TOKEN}` } : {}) }, body: JSON.stringify(chunk.map((d) => ({ to: d.token, title: m.title, ...(m.body ? { body: m.body } : {}), data: deepLink(m), sound: "default", priority: "high" }))) });
    const res = (await r.json().catch(() => ({}))) as { data?: { status?: string; message?: string; details?: { error?: string } }[] };
    chunk.forEach((_, j) => {
      const t = res.data?.[j];
      out.push(!r.ok ? `Expo said ${r.status}` : t?.status === "ok" ? "sent" : t?.details?.error === "DeviceNotRegistered" ? "gone" : t?.message || "Expo didn't take it");
    });
  }
  return out;
}

async function fcmToken(site: PushSite, env: Env, f: Fetch): Promise<{ token: string; project: string }> {
  if (env.FCM_SERVICE_ACCOUNT) {
    const sa = JSON.parse(env.FCM_SERVICE_ACCOUNT) as { client_email: string; private_key: string; project_id: string };
    const token = await cached(`fcm:${sa.client_email}`, 50 * 60_000, async () => {
      const key = await crypto.subtle.importKey("pkcs8", der(sa.private_key), { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
      const now = Math.floor(Date.now() / 1000);
      const assertion = await jwt("RS256", {}, { iss: sa.client_email, scope: "https://www.googleapis.com/auth/firebase.messaging", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 }, key);
      const r = await f("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: `grant_type=${encodeURIComponent("urn:ietf:params:oauth:grant-type:jwt-bearer")}&assertion=${assertion}` });
      const b = (await r.json().catch(() => ({}))) as { access_token?: string };
      if (!b.access_token) throw new Error(`Google didn't accept FCM_SERVICE_ACCOUNT (${r.status})`);
      return b.access_token;
    });
    return { token, project: site.fcm?.project || sa.project_id };
  }
  // One-click Firebase: the connection's Wren key gets a fresh token from Wren Connect's vault.
  const envName = site.fcm?.wrenKeyEnv;
  const key = envName ? env[envName] : undefined;
  if (!key || !site.fcm?.project) throw new Error("Android push needs Firebase: connect it in Wren (or set FCM_SERVICE_ACCOUNT)");
  const base = (env.WREN_CONNECT_URL || site.connectUrl || "").replace(/\/+$/, "");
  const token = await cached(`fcmv:${envName}`, 45 * 60_000, async () => {
    const r = await f(`${base}/vault/token`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key }) });
    const b = (await r.json().catch(() => ({}))) as { access_token?: string };
    if (!b.access_token) throw new Error(`Wren Connect couldn't get a Firebase token (${r.status}): connect Firebase again`);
    return b.access_token;
  });
  return { token, project: site.fcm.project };
}

async function pool<T, R>(items: T[], n: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (next < items.length) { const i = next++; out[i] = await fn(items[i]!); } }));
  return out;
}

async function sendFcm(devs: PushDevice[], m: PushMessage, site: PushSite, env: Env, f: Fetch): Promise<Outcome[]> {
  let auth: { token: string; project: string };
  try { auth = await fcmToken(site, env, f); } catch (e) { return devs.map(() => (e as Error).message); }
  return pool(devs, 20, async (d) => {
    const r = await f(`https://fcm.googleapis.com/v1/projects/${encodeURIComponent(auth.project)}/messages:send`, { method: "POST", headers: { Authorization: `Bearer ${auth.token}`, "Content-Type": "application/json" }, body: JSON.stringify({ message: { token: d.token, notification: { title: m.title, ...(m.body ? { body: m.body } : {}) }, data: deepLink(m), android: { priority: "high", notification: { sound: "default", channel_id: "wren_push" } } } }) });
    if (r.ok) return "sent";
    const t = await r.text();
    return r.status === 404 || /UNREGISTERED|registration token is not a valid/i.test(t) ? "gone" : `FCM said ${r.status}`;
  });
}

const nodeH2: H2 = async (origin, path, headers, body) => {
  const http2 = await import("node:http2");
  return new Promise((resolve, reject) => {
    const s = http2.connect(origin);
    s.on("error", reject);
    const req = s.request({ ":method": "POST", ":path": path, ...headers });
    let status = 0, text = "";
    req.setEncoding("utf8");
    req.on("response", (h: Record<string, unknown>) => { status = Number(h[":status"] ?? 0); });
    req.on("data", (c: string) => { text += c; });
    req.on("end", () => { s.close(); resolve({ status, body: text }); });
    req.on("error", (e: Error) => { s.close(); reject(e); });
    req.end(body);
  });
};

async function sendApns(devs: PushDevice[], m: PushMessage, site: PushSite, env: Env, h2: H2): Promise<Outcome[]> {
  if (!env.APNS_KEY || !env.APNS_KEY_ID || !env.APNS_TEAM_ID) return devs.map(() => "iPhone push needs your Apple push key: APNS_KEY, APNS_KEY_ID, APNS_TEAM_ID");
  const topic = env.APNS_BUNDLE_ID || site.apns?.bundleId || "";
  const token = await cached(`apns:${env.APNS_KEY_ID}`, 40 * 60_000, async () => {
    const key = await crypto.subtle.importKey("pkcs8", der(env.APNS_KEY!), { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
    return jwt("ES256", { kid: env.APNS_KEY_ID! }, { iss: env.APNS_TEAM_ID!, iat: Math.floor(Date.now() / 1000) }, key);
  });
  const payload = JSON.stringify({ aps: { alert: { title: m.title, ...(m.body ? { body: m.body } : {}) }, sound: "default" }, ...deepLink(m) });
  return pool(devs, 10, async (d) => {
    const origin = d.sandbox || env.APNS_SANDBOX === "1" ? "https://api.sandbox.push.apple.com" : "https://api.push.apple.com";
    try {
      const r = await h2(origin, `/3/device/${d.token}`, { authorization: `bearer ${token}`, "apns-topic": topic, "apns-push-type": "alert", "apns-priority": "10", "content-type": "application/json" }, payload);
      if (r.status === 200) return "sent";
      return r.status === 410 || /BadDeviceToken|Unregistered|DeviceTokenNotForTopic/.test(r.body) ? "gone" : `APNs said ${r.status} ${r.body.slice(0, 80)}`;
    } catch (e) { return `APNs: ${(e as Error).message}`; }
  });
}

/** RFC 8291 (aes128gcm) encryption of a Web Push payload for one browser subscription. */
export async function encryptWebPush(sub: WebSub, plain: Uint8Array, salt = crypto.getRandomValues(new Uint8Array(16)), server?: CryptoKeyPair): Promise<Uint8Array> {
  const uaPublic = unb64u(sub.keys.p256dh), authSecret = unb64u(sub.keys.auth);
  const as = server ?? ((await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"])) as CryptoKeyPair);
  const asPublic = new Uint8Array(await crypto.subtle.exportKey("raw", as.publicKey));
  const ua = await crypto.subtle.importKey("raw", uaPublic, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: ua }, as.privateKey, 256));
  const hkdf = async (salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, bytes: number) => new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]), bytes * 8));
  const ikm = await hkdf(authSecret, shared, cat(enc.encode("WebPush: info\0"), uaPublic, asPublic), 32);
  const cek = await hkdf(salt, ikm, enc.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, enc.encode("Content-Encoding: nonce\0"), 12);
  const key = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, key, cat(plain, new Uint8Array([2]))));
  const rs = new Uint8Array([0, 0, 16, 0]);
  return cat(salt, rs, new Uint8Array([asPublic.length]), asPublic, sealed);
}

async function vapidKey(site: PushSite, env: Env): Promise<CryptoKey> {
  const pub = unb64u(site.web!.publicKey);
  return crypto.subtle.importKey("jwk", { kty: "EC", crv: "P-256", d: env.VAPID_PRIVATE_KEY!, x: b64u(pub.slice(1, 33)), y: b64u(pub.slice(33, 65)), ext: true }, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
}

async function sendWeb(devs: PushDevice[], m: PushMessage, site: PushSite, env: Env, f: Fetch): Promise<Outcome[]> {
  if (!site.web?.publicKey || !env.VAPID_PRIVATE_KEY) return devs.map(() => "Web push needs VAPID_PRIVATE_KEY (Wren fills it in)");
  const key = await vapidKey(site, env);
  const subject = env.VAPID_SUBJECT || (env.SITE_URL || env.WREN_SITE_URL ? String(env.SITE_URL || env.WREN_SITE_URL) : "mailto:push@wren.app");
  const body = enc.encode(JSON.stringify({ title: m.title, body: m.body ?? "", data: deepLink(m) }));
  return pool(devs, 20, async (d) => {
    if (!d.sub) return "gone";
    try {
      const aud = new URL(d.sub.endpoint).origin;
      const t = await cached(`vapid:${aud}`, 6 * 3600_000, () => jwt("ES256", {}, { aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: subject }, key));
      const r = await f(d.sub.endpoint, { method: "POST", headers: { Authorization: `vapid t=${t}, k=${site.web!.publicKey}`, TTL: "86400", Urgency: "high", "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream" }, body: await encryptWebPush(d.sub, body) });
      return r.status >= 200 && r.status < 300 ? "sent" : r.status === 404 || r.status === 410 ? "gone" : `Push service said ${r.status}`;
    } catch (e) { return (e as Error).message; }
  });
}

/** Send one message to everyone it's for (a topic, a signed-in person, an email, or every device). */
export async function sendPush(site: PushSite, m: PushMessage, env: Env, f: Fetch = fetch as Fetch, h2: H2 = nodeH2): Promise<SendResult> {
  const store = storeFor(site, env, f);
  const devs = await store.find({ ...(m.user ? { user: m.user } : m.email ? { email: m.email } : m.topic ? { topic: m.topic } : {}) });
  const res: SendResult = { devices: devs.length, sent: 0, failed: 0, removed: 0, errors: [] };
  const by = (k: PushKind) => devs.filter((d) => d.kind === k);
  const groups: [PushDevice[], Promise<Outcome[]>][] = [
    [by("expo"), sendExpo(by("expo"), m, env, f)],
    [by("fcm"), sendFcm(by("fcm"), m, site, env, f)],
    [by("apns"), by("apns").length ? sendApns(by("apns"), m, site, env, h2) : Promise.resolve([])],
    [by("web"), by("web").length ? sendWeb(by("web"), m, site, env, f) : Promise.resolve([])],
  ];
  const gone: string[] = [];
  for (const [list, p] of groups) {
    const outs = list.length ? await p : [];
    outs.forEach((o, i) => {
      if (o === "sent") res.sent++;
      else if (o === "gone") { res.removed++; gone.push(list[i]!.token); }
      else { res.failed++; if (!res.errors.includes(o) && res.errors.length < 5) res.errors.push(o); }
    });
  }
  if (gone.length) await store.remove(gone).catch(() => {});
  return res;
}

/* ------------------------------------------------------------------ routes */

const KINDS = new Set<PushKind>(["expo", "apns", "fcm", "web"]);

/** POST /api/push/register { kind, token | sub, platform, topics? } (+ the sign-in token, to tie it to the person). */
export async function handleRegister(req: Request, site: PushSite, env: Env, f: Fetch = fetch as Fetch): Promise<Response> {
  if (req.method === "OPTIONS") return preflight();
  if (req.method !== "POST") return json(405, { error: "Use POST" });
  const b = await readJson(req);
  if (!b) return json(400, { error: "Send JSON" });
  const kind = String(b.kind ?? "") as PushKind;
  if (!KINDS.has(kind)) return json(400, { error: "kind is expo, apns, fcm or web" });
  let token = String(b.token ?? "").trim(), sub: WebSub | undefined;
  if (kind === "web") {
    const s = b.sub as WebSub | undefined;
    if (!s?.endpoint || !/^https:\/\//.test(s.endpoint) || !s.keys?.p256dh || !s.keys?.auth) return json(400, { error: "Send the browser's push subscription" });
    sub = { endpoint: s.endpoint, keys: { p256dh: String(s.keys.p256dh), auth: String(s.keys.auth) } };
    token = s.endpoint;
  }
  if (!token || token.length > 1024 || /\s/.test(token)) return json(400, { error: "Send the device's push token" });
  if (kind === "expo" && !/^Expo(nent)?PushToken\[.+\]$/.test(token)) return json(400, { error: "That isn't an Expo push token" });
  if (kind === "apns" && !/^[0-9a-f]{32,200}$/i.test(token)) return json(400, { error: "That isn't an APNs device token" });
  const who = await whoIs(req, site, f);
  if (who === "bad") return json(401, { error: "Sign in again" });
  const asked = Array.isArray(b.topics) ? b.topics.map(String) : [];
  const topics = [...new Set([...site.auto, ...asked.filter((t) => site.topics.includes(t))])];
  const device: PushDevice = { token, kind, platform: String(b.platform ?? kind).slice(0, 20), topics, ...(who ? { user: who.id, ...(who.email ? { email: who.email } : {}) } : {}), ...(b.sandbox === true ? { sandbox: true } : {}), ...(sub ? { sub } : {}) };
  try { await storeFor(site, env, f).put(device); } catch (e) { console.error("push register:", e); return json(502, { error: "Couldn't save the device", message: (e as Error).message }); }
  return json(200, { ok: true, topics, signedIn: !!who });
}

/** POST /api/push/unregister { token }: this device stops getting pushes. */
export async function handleUnregister(req: Request, site: PushSite, env: Env, f: Fetch = fetch as Fetch): Promise<Response> {
  if (req.method === "OPTIONS") return preflight();
  if (req.method !== "POST") return json(405, { error: "Use POST" });
  const b = await readJson(req);
  const token = String((b?.sub as WebSub | undefined)?.endpoint ?? b?.token ?? "").trim();
  if (!token) return json(400, { error: "Send the device's push token" });
  try { await storeFor(site, env, f).remove([token]); } catch (e) { return json(502, { error: "Couldn't remove the device", message: (e as Error).message }); }
  return json(200, { ok: true });
}

/** POST /api/push/send { title, body?, url?, topic? | user? | email? } with Authorization: Bearer PUSH_ADMIN_TOKEN. */
export async function handleSend(req: Request, site: PushSite, env: Env, f: Fetch = fetch as Fetch, h2?: H2): Promise<Response> {
  if (req.method === "OPTIONS") return preflight();
  if (req.method !== "POST") return json(405, { error: "Use POST" });
  const bearer = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  if (!env.PUSH_ADMIN_TOKEN) return json(500, { error: "Server is missing PUSH_ADMIN_TOKEN" });
  if (!same(bearer, env.PUSH_ADMIN_TOKEN)) return json(401, { error: "Wrong push token" });
  const b = await readJson(req);
  if (!b) return json(400, { error: "Send JSON" });
  const m: PushMessage = { title: String(b.title ?? "").trim().slice(0, 120), ...(b.body ? { body: String(b.body).slice(0, 1000) } : {}), ...(b.url ? { url: String(b.url) } : {}), ...(b.topic ? { topic: String(b.topic) } : {}), ...(b.user ? { user: String(b.user) } : {}), ...(b.email ? { email: String(b.email).toLowerCase() } : {}), ...(b.data && typeof b.data === "object" ? { data: Object.fromEntries(Object.entries(b.data as Record<string, unknown>).slice(0, 20).map(([k, v]) => [k, String(v)])) } : {}) };
  if (!m.title) return json(400, { error: "Give the notification a title" });
  if (m.url && !/^\/[^\s]*$|^https:\/\/[^\s]+$/.test(m.url)) return json(400, { error: "Links are a page (/orders) or an https address" });
  if (m.topic && !site.topics.includes(m.topic)) return json(400, { error: `No topic "${m.topic}"` });
  try { return json(200, { ok: true, ...(await sendPush(site, m, env, f, h2)) }); }
  catch (e) { console.error("push send:", e); return json(502, { error: "Couldn't send", message: (e as Error).message }); }
}

/** Server event: a paid order tells its buyer (their signed-in devices, matched by email). */
export async function orderPush(site: PushSite, o: { id: string; email?: string; total: number; currency: string }, env: Env, f: Fetch = fetch as Fetch): Promise<SendResult | null> {
  if (!site.orders || !o.email) return null;
  let digits = 2;
  try { digits = new Intl.NumberFormat("en", { style: "currency", currency: o.currency }).resolvedOptions().maximumFractionDigits ?? 2; } catch { /* default */ }
  let total = `${o.currency} ${(o.total / 10 ** digits).toFixed(digits)}`;
  try { total = new Intl.NumberFormat("en", { style: "currency", currency: o.currency }).format(o.total / 10 ** digits); } catch { /* plain */ }
  const fill = (t: string) => t.replace(/\{\s*(order|total|name)\s*\}/g, (_m, k: string) => (k === "order" ? o.id.slice(-8) : k === "total" ? total : site.name));
  return sendPush(site, { title: fill(site.orders.title), body: fill(site.orders.body), email: o.email.toLowerCase(), data: { order: o.id } }, env, f);
}
