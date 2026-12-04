import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { encryptWebPush, handleRegister, handleSend, handleUnregister, orderPush, type PushDevice, type PushSite } from "../packages/compiler-react/server/push.ts";
import { createPushStore } from "../apps/connect/src/push.ts";

const enc = new TextEncoder(), dec = new TextDecoder();
const b64u = (u: Uint8Array) => Buffer.from(u).toString("base64url");
const unb64u = (s: string) => new Uint8Array(Buffer.from(s, "base64url"));
const cat = (...p: Uint8Array[]) => { const o = new Uint8Array(p.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of p) { o.set(x, i); i += x.length; } return o; };
const hkdf = async (salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, n: number) => new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]), n * 8));

/** A browser: its key pair + auth secret, and RFC 8291 decryption (the receiving side, written separately). */
async function browser() {
  const kp = (await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"])) as CryptoKeyPair;
  const pub = new Uint8Array(await crypto.subtle.exportKey("raw", kp.publicKey));
  const auth = crypto.getRandomValues(new Uint8Array(16));
  const sub = { endpoint: "https://push.example.com/send/abc", keys: { p256dh: b64u(pub), auth: b64u(auth) } };
  async function decrypt(body: Uint8Array): Promise<string> {
    const salt = body.slice(0, 16), rs = new DataView(body.buffer, body.byteOffset + 16, 4).getUint32(0), idlen = body[20]!;
    assert.equal(rs, 4096);
    const asPub = body.slice(21, 21 + idlen), ct = body.slice(21 + idlen);
    const as = await crypto.subtle.importKey("raw", asPub, { name: "ECDH", namedCurve: "P-256" }, false, []);
    const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: as }, kp.privateKey, 256));
    const ikm = await hkdf(auth, shared, cat(enc.encode("WebPush: info"), new Uint8Array([0]), pub, asPub), 32);
    const cek = await hkdf(salt, ikm, cat(enc.encode("Content-Encoding: aes128gcm"), new Uint8Array([0])), 16);
    const nonce = await hkdf(salt, ikm, cat(enc.encode("Content-Encoding: nonce"), new Uint8Array([0])), 12);
    const pt = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: nonce }, await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["decrypt"]), ct));
    assert.equal(pt[pt.length - 1], 2, "last record ends with the 0x02 delimiter");
    return dec.decode(pt.slice(0, -1));
  }
  return { sub, decrypt };
}

const toPem = (label: string, der: ArrayBuffer) => `-----BEGIN ${label}-----\n${Buffer.from(der).toString("base64").replace(/(.{64})/g, "$1\n")}\n-----END ${label}-----\n`;
async function verifyJwt(t: string, key: CryptoKey, alg: "ES256" | "RS256") {
  const [h, b, s] = t.split(".");
  const ok = await crypto.subtle.verify(alg === "ES256" ? { name: "ECDSA", hash: "SHA-256" } : { name: "RSASSA-PKCS1-v1_5" }, key, unb64u(s!), enc.encode(`${h}.${b}`));
  assert.ok(ok, `${alg} signature checks out`);
  return { head: JSON.parse(dec.decode(unb64u(h!))), claims: JSON.parse(dec.decode(unb64u(b!))) };
}

/** A fake Wren Connect push store + whatever else a test routes. */
function fakeNet(extra: (url: string, init: { method?: string; headers?: Record<string, string>; body?: string | Uint8Array }) => Promise<Response> | undefined = () => undefined) {
  const dir = mkdtempSync(join(tmpdir(), "wren-push-"));
  const store = createPushStore({ dir });
  const calls: { url: string; init: { method?: string; headers?: Record<string, string>; body?: string | Uint8Array } }[] = [];
  const f = async (url: string, init: { method?: string; headers?: Record<string, string>; body?: string | Uint8Array } = {}): Promise<Response> => {
    calls.push({ url, init });
    const m = /^https:\/\/connect\.test\/push\/(\w+)$/.exec(url);
    if (m) {
      const key = String(init.headers?.Authorization ?? "").replace("Bearer ", "");
      const body = JSON.parse(String(init.body ?? "{}"));
      try {
        if (m[1] === "put") { await store.put(key, body.device); return Response.json({ ok: true }); }
        if (m[1] === "remove") return Response.json({ removed: await store.remove(key, body.tokens) });
        if (m[1] === "find") return Response.json({ devices: await store.find(key, body) });
      } catch (e) { return Response.json({ message: (e as Error).message }, { status: (e as { status?: number }).status ?? 500 }); }
    }
    const r = await extra(url, init);
    if (r) return r;
    return new Response("not routed: " + url, { status: 599 });
  };
  return { store, f, calls };
}

const SITE: PushSite = { name: "Meridian", topics: ["news", "deals"], auto: ["news"], store: "connect", connectUrl: "https://connect.test", auth: { backend: "supabase", url: "https://sb.test", anonKey: "anon" }, apns: { bundleId: "app.wren.meridian" }, fcm: { project: "meridian-app" }, orders: { title: "Order confirmed", body: "Order {order} for {total} is paid." } };
const post = (path: string, body: unknown, auth?: string) => new Request(`https://site.test${path}`, { method: "POST", headers: { "Content-Type": "application/json", ...(auth ? { Authorization: `Bearer ${auth}` } : {}) }, body: JSON.stringify(body) });

test("web push payloads decrypt on the browser side (RFC 8291 aes128gcm)", async () => {
  const b = await browser();
  const msg = JSON.stringify({ title: "Hello ✨", body: "When I grow up, I want to be a watermelon" });
  const body = await encryptWebPush(b.sub, enc.encode(msg));
  assert.equal(body[20], 65);
  assert.equal(await b.decrypt(body), msg);
  // Fresh salt + server key every time.
  assert.notDeepEqual((await encryptWebPush(b.sub, enc.encode(msg))).slice(0, 16), body.slice(0, 16));
});

test("register: validates tokens, ties to the signed-in person, keeps only known topics (+ auto ones)", async () => {
  const net = fakeNet(async (url, init) => {
    if (url === "https://sb.test/auth/v1/user") return init.headers?.Authorization === "Bearer good" ? Response.json({ id: "u1", email: "Ana@Example.com" }) : new Response("{}", { status: 401 });
  });
  const key = await net.store.mint("owner", "proj");
  const env = { WREN_PUSH_KEY: key };
  assert.equal((await handleRegister(post("/api/push/register", { kind: "expo", token: "nope" }), SITE, env, net.f)).status, 400);
  assert.equal((await handleRegister(post("/api/push/register", { kind: "apns", token: "xyz!" }), SITE, env, net.f)).status, 400);
  assert.equal((await handleRegister(post("/api/push/register", { kind: "sms", token: "x" }), SITE, env, net.f)).status, 400);
  assert.equal((await handleRegister(post("/api/push/register", { kind: "expo", token: "ExponentPushToken[aaa]" }, "bad"), SITE, env, net.f)).status, 401);
  const r = await handleRegister(post("/api/push/register", { kind: "expo", token: "ExponentPushToken[aaa]", platform: "ios", topics: ["deals", "hacker"] }, "good"), SITE, env, net.f);
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { ok: true, topics: ["news", "deals"], signedIn: true });
  const [d] = await net.store.find(key, { user: "u1" });
  assert.equal(d!.email, "ana@example.com");
  assert.deepEqual(d!.topics, ["news", "deals"]);
  // Anonymous web subscription.
  const b = await browser();
  assert.equal((await handleRegister(post("/api/push/register", { kind: "web", sub: b.sub }), SITE, env, net.f)).status, 200);
  assert.equal((await net.store.find(key, { topic: "news" })).length, 2);
  assert.equal((await handleUnregister(post("/api/push/unregister", { sub: b.sub }), SITE, env, net.f)).status, 200);
  assert.equal((await net.store.find(key, {})).length, 1);
  // Preflight for the studio's Send push.
  const pre = await handleSend(new Request("https://site.test/api/push/send", { method: "OPTIONS" }), SITE, env, net.f);
  assert.equal(pre.status, 204);
  assert.equal(pre.headers.get("access-control-allow-origin"), "*");
});

test("send: needs the admin token, reaches Expo, FCM, APNs and Web Push, drops dead tokens", async () => {
  const rsa = (await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
  const ec = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
  const vapid = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
  const vapidPub = b64u(new Uint8Array(await crypto.subtle.exportKey("raw", vapid.publicKey)));
  const vapidD = (await crypto.subtle.exportKey("jwk", vapid.privateKey)).d!;
  const live = await browser(), dead = await browser();
  dead.sub.endpoint = "https://push.example.com/send/gone";
  const got: Record<string, unknown[]> = { expo: [], fcm: [], apns: [], web: [] };
  const net = fakeNet(async (url, init) => {
    if (url === "https://exp.host/--/api/v2/push/send") {
      const list = JSON.parse(String(init.body)) as { to: string }[];
      got.expo!.push(...list);
      return Response.json({ data: list.map((m) => (m.to.includes("dead") ? { status: "error", details: { error: "DeviceNotRegistered" } } : { status: "ok" })) });
    }
    if (url === "https://oauth2.googleapis.com/token") {
      const assertion = new URLSearchParams(String(init.body)).get("assertion")!;
      const { claims } = await verifyJwt(assertion, rsa.publicKey, "RS256");
      assert.equal(claims.scope, "https://www.googleapis.com/auth/firebase.messaging");
      return Response.json({ access_token: "ya29.fcm" });
    }
    if (url === "https://fcm.googleapis.com/v1/projects/meridian-app/messages:send") {
      assert.equal(init.headers?.Authorization, "Bearer ya29.fcm");
      const m = JSON.parse(String(init.body)).message;
      got.fcm!.push(m);
      return m.token === "fcm-dead" ? new Response(JSON.stringify({ error: { status: "NOT_FOUND", details: [{ errorCode: "UNREGISTERED" }] } }), { status: 404 }) : Response.json({ name: "projects/x/messages/1" });
    }
    if (url.startsWith("https://push.example.com/send/")) {
      const t = /vapid t=([^,]+), k=(.+)$/.exec(String(init.headers?.Authorization))!;
      assert.equal(t[2], vapidPub);
      const { claims } = await verifyJwt(t[1]!, vapid.publicKey, "ES256");
      assert.equal(claims.aud, "https://push.example.com");
      assert.equal(init.headers?.["Content-Encoding"], "aes128gcm");
      if (url.endsWith("/gone")) return new Response("", { status: 410 });
      got.web!.push(JSON.parse(await live.decrypt(init.body as Uint8Array)));
      return new Response("", { status: 201 });
    }
  });
  const h2 = async (origin: string, path: string, headers: Record<string, string>, body: string) => {
    const { head, claims } = await verifyJwt(headers.authorization!.replace("bearer ", ""), ec.publicKey, "ES256");
    assert.equal(head.kid, "KEY123"); assert.equal(claims.iss, "TEAM9");
    assert.equal(headers["apns-topic"], "app.wren.meridian");
    got.apns!.push({ origin, path, body: JSON.parse(body) });
    return path.endsWith("dead00") ? { status: 410, body: '{"reason":"Unregistered"}' } : { status: 200, body: "" };
  };
  const key = await net.store.mint("owner", "proj");
  const devs: PushDevice[] = [
    { token: "ExponentPushToken[live]", kind: "expo", platform: "ios", topics: ["news"] },
    { token: "ExponentPushToken[dead]", kind: "expo", platform: "android", topics: ["news"] },
    { token: "fcm-live", kind: "fcm", platform: "android", topics: ["news"] },
    { token: "fcm-dead", kind: "fcm", platform: "android", topics: ["news"] },
    { token: "abcdef0123456789abcdef0123456789", kind: "apns", platform: "ios", topics: ["news"], sandbox: true },
    { token: "abcdef0123456789abcdef0123dead00", kind: "apns", platform: "ios", topics: ["news"] },
    { token: live.sub.endpoint, kind: "web", platform: "web", topics: ["news"], sub: live.sub },
    { token: dead.sub.endpoint, kind: "web", platform: "web", topics: ["news"], sub: dead.sub },
    { token: "ExponentPushToken[deals-only]", kind: "expo", platform: "ios", topics: ["deals"] },
  ];
  for (const d of devs) await net.store.put(key, d);
  const env = {
    WREN_PUSH_KEY: key, PUSH_ADMIN_TOKEN: "admin-secret", VAPID_PRIVATE_KEY: vapidD, SITE_URL: "https://meridian.test",
    FCM_SERVICE_ACCOUNT: JSON.stringify({ client_email: "push@meridian.iam.gserviceaccount.com", private_key: toPem("PRIVATE KEY", await crypto.subtle.exportKey("pkcs8", rsa.privateKey)), project_id: "meridian-app" }),
    APNS_KEY: toPem("PRIVATE KEY", await crypto.subtle.exportKey("pkcs8", ec.privateKey)).replace(/\n/g, "\\n"), APNS_KEY_ID: "KEY123", APNS_TEAM_ID: "TEAM9",
  };
  const site = { ...SITE, web: { publicKey: vapidPub } };
  assert.equal((await handleSend(post("/api/push/send", { title: "Hi" }, "wrong"), site, env, net.f, h2)).status, 401);
  assert.equal((await handleSend(post("/api/push/send", { title: "" }, "admin-secret"), site, env, net.f, h2)).status, 400);
  assert.equal((await handleSend(post("/api/push/send", { title: "Hi", topic: "nope" }, "admin-secret"), site, env, net.f, h2)).status, 400);
  assert.equal((await handleSend(post("/api/push/send", { title: "Hi", url: "javascript:alert(1)" }, "admin-secret"), site, env, net.f, h2)).status, 400);
  const r = await handleSend(post("/api/push/send", { title: "Big news", body: "We launched", url: "/news", topic: "news" }, "admin-secret"), site, env, net.f, h2);
  assert.equal(r.status, 200);
  const out = (await r.json()) as { devices: number; sent: number; failed: number; removed: number; errors: string[] };
  assert.deepEqual({ ...out, errors: undefined }, { ok: true, devices: 8, sent: 4, failed: 0, removed: 4, errors: undefined }, JSON.stringify(out.errors));
  assert.equal(got.expo!.length, 2);
  assert.deepEqual(got.expo![0], { to: "ExponentPushToken[live]", title: "Big news", body: "We launched", data: { url: "/news" }, sound: "default", priority: "high" });
  assert.equal((got.fcm![0] as { notification: { title: string } }).notification.title, "Big news");
  assert.equal((got.apns![0] as { origin: string }).origin, "https://api.sandbox.push.apple.com", "dev builds go to the APNs sandbox");
  assert.deepEqual((got.apns![0] as { body: unknown }).body, { aps: { alert: { title: "Big news", body: "We launched" }, sound: "default" }, url: "/news" });
  assert.deepEqual(got.web![0], { title: "Big news", body: "We launched", data: { url: "/news" } });
  // Dead tokens are gone; the deals-only phone was never sent the news.
  assert.deepEqual((await net.store.find(key, {})).map((d) => d.token).sort(), ["ExponentPushToken[deals-only]", "ExponentPushToken[live]", "abcdef0123456789abcdef0123456789", "fcm-live", live.sub.endpoint].sort());
});

test("send: missing keys are reported, not thrown", async () => {
  const net = fakeNet(async (url) => (url.startsWith("https://exp.host") ? Response.json({ data: [{ status: "ok" }] }) : undefined));
  const key = await net.store.mint("o", "p");
  await net.store.put(key, { token: "ExponentPushToken[a]", kind: "expo", platform: "ios", topics: [] });
  await net.store.put(key, { token: "abcdef0123456789abcdef0123456789", kind: "apns", platform: "ios", topics: [] });
  await net.store.put(key, { token: "fcm-1", kind: "fcm", platform: "android", topics: [] });
  const r = await handleSend(post("/api/push/send", { title: "Hi" }, "t"), { ...SITE, fcm: undefined }, { WREN_PUSH_KEY: key, PUSH_ADMIN_TOKEN: "t" }, net.f);
  const out = (await r.json()) as { sent: number; failed: number; errors: string[] };
  assert.equal(out.sent, 1); assert.equal(out.failed, 2);
  assert.ok(out.errors.some((e) => e.includes("APNS_KEY")));
  assert.ok(out.errors.some((e) => e.includes("Firebase")));
  assert.equal((await handleSend(post("/api/push/send", { title: "Hi" }, "t"), SITE, {}, net.f)).status, 500, "no PUSH_ADMIN_TOKEN = nobody can send");
});

test("paid orders push the buyer's devices (matched by email)", async () => {
  const net = fakeNet(async (url, init) => {
    if (url.startsWith("https://exp.host")) return Response.json({ data: (JSON.parse(String(init.body)) as unknown[]).map(() => ({ status: "ok" })) });
  });
  const key = await net.store.mint("o", "p");
  await net.store.put(key, { token: "ExponentPushToken[buyer]", kind: "expo", platform: "ios", topics: [], user: "u1", email: "ana@example.com" });
  await net.store.put(key, { token: "ExponentPushToken[other]", kind: "expo", platform: "ios", topics: [], user: "u2", email: "bo@example.com" });
  const res = await orderPush(SITE, { id: "cs_test_12345678ABCDEFGH", email: "Ana@Example.com", total: 249900, currency: "INR" }, { WREN_PUSH_KEY: key }, net.f);
  assert.equal(res!.sent, 1);
  const sent = JSON.parse(String(net.calls.find((c) => c.url.startsWith("https://exp.host"))!.init.body));
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, "ExponentPushToken[buyer]");
  assert.equal(sent[0].body, "Order ABCDEFGH for ₹2,499.00 is paid.");
  assert.equal(await orderPush(SITE, { id: "x", total: 1, currency: "USD" }, {}, net.f), null, "no email = nobody to tell");
});

test("Connect push store: keys are per project, wrong keys bounce, devices are capped", async () => {
  const st = createPushStore({ dir: mkdtempSync(join(tmpdir(), "wren-pushst-")), maxDevices: 2 });
  const k1 = await st.mint("owner", "proj");
  await st.put(k1, { token: "a", kind: "expo", platform: "ios", topics: ["news", "BAD TOPIC"] });
  assert.deepEqual((await st.find(k1, {}))[0]!.topics, ["news"]);
  await assert.rejects(st.put(k1.slice(0, -2) + "xx", { token: "b", kind: "expo", platform: "", topics: [] }), /Unknown push key/);
  await assert.rejects(st.put(k1, { token: "b", kind: "carrier-pigeon" as never, platform: "", topics: [] }), /Bad device/);
  await st.put(k1, { token: "b", kind: "fcm", platform: "", topics: [] });
  await assert.rejects(st.put(k1, { token: "c", kind: "fcm", platform: "", topics: [] }), /2 devices/);
  await st.put(k1, { token: "b", kind: "fcm", platform: "android", topics: [] }); // updating one is fine
  // A new key for the same project replaces the old one (and its devices).
  const k2 = await st.mint("owner", "proj");
  await assert.rejects(st.find(k1, {}), /Unknown push key/);
  assert.equal((await st.find(k2, {})).length, 0);
  assert.equal(st.size(), 1);
});
