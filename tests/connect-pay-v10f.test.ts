import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { createServer, type Server } from "node:http";
import { createHash, createHmac } from "node:crypto";
import { rmSync } from "node:fs";
import { relayToken } from "../packages/mcp/src/relay.ts";

/* v1.0f on Wren Connect: PayPal seller onboarding (partner referrals), the seller-bound call proxy, Razorpay's
   token extras, and a clear answer when a sign-in isn't switched on. */

const BUNDLE = new URL("../apps/connect/dist/wren-connect.mjs", import.meta.url).pathname;
const PORT = 7901, MOCK = 7902;
const BASE = `http://127.0.0.1:${PORT}`, M = `http://127.0.0.1:${MOCK}`;
const DATA = "/tmp/wren-pay-v10f";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const b64url = (s: string) => createHash("sha256").update(s).digest("base64url");
const relayed: { body: any; headers: Record<string, unknown> }[] = [];
const seen: { referral?: Record<string, any>; calls: { url: string; headers: Record<string, string | string[] | undefined>; body: string }[]; tokenBodies: string[] } = { calls: [], tokenBodies: [] };

let mock: Server;
function startMock() {
  mock = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", M);
    let body = ""; for await (const ch of req) body += ch;
    const out = (s: number, j: unknown) => { res.writeHead(s, { "Content-Type": "application/json" }); res.end(JSON.stringify(j)); };
    if (url.pathname === "/v1/oauth2/token") return req.headers.authorization === `Basic ${Buffer.from("pp-id:pp-secret").toString("base64")}` ? out(200, { access_token: "WREN-APP-TOKEN", expires_in: 32000 }) : out(401, { error: "invalid_client" });
    if (url.pathname === "/v2/customer/partner-referrals") {
      seen.referral = JSON.parse(body);
      return out(201, { links: [{ rel: "action_url", href: `${M}/onboard?return=${encodeURIComponent(seen.referral!.partner_config_override.return_url)}` }] });
    }
    if (url.pathname === "/onboard") {
      const back = new URL(url.searchParams.get("return")!);
      back.searchParams.set("merchantId", seen.referral!.tracking_id);
      back.searchParams.set("merchantIdInPayPal", "SELLER42");
      back.searchParams.set("permissionsGranted", "true");
      res.writeHead(302, { Location: back.toString() }); return res.end();
    }
    if (url.pathname === "/v1/customer/partners/WRENPARTNER/merchant-integrations") return url.searchParams.get("tracking_id") === seen.referral?.tracking_id ? out(200, { merchant_id: "SELLER42", tracking_id: seen.referral!.tracking_id }) : out(404, {});
    if (url.pathname === "/v1/customer/partners/WRENPARTNER/merchant-integrations/SELLER42") return out(200, { payments_receivable: true, primary_email_confirmed: true, primary_email: "seller@kiln.example" });
    if (url.pathname === "/v2/checkout/orders") { seen.calls.push({ url: url.pathname, headers: req.headers, body }); return out(201, { id: "ORDER1" }); }
    if (url.pathname === "/stripe/authorize") { const b = new URL(url.searchParams.get("redirect_uri")!); b.searchParams.set("code", "st-code"); b.searchParams.set("state", url.searchParams.get("state")!); res.writeHead(302, { Location: b.toString() }); return res.end(); }
    if (url.pathname === "/stripe/token") return out(200, { access_token: "sk_acct", refresh_token: "rt", stripe_user_id: "acct_SELLER", stripe_publishable_key: "pk_1", livemode: true });
    if (url.pathname === "/app/api/commerce-webhook") { relayed.push({ body: JSON.parse(body), headers: req.headers }); return out(200, { ok: true }); }
    if (url.pathname === "/rzp/authorize") { const b = new URL(url.searchParams.get("redirect_uri")!); b.searchParams.set("code", "rz-code"); b.searchParams.set("state", url.searchParams.get("state")!); res.writeHead(302, { Location: b.toString() }); return res.end(); }
    if (url.pathname === "/rzp/token") { seen.tokenBodies.push(body); return out(200, { access_token: "rz-at", refresh_token: "rz-rt", expires_in: 7776000, public_token: "rzp_live_oauth_PUB", razorpay_account_id: "acc_R1" }); }
    return out(404, { error: "nope" });
  }).listen(MOCK, "127.0.0.1");
}

let proc: ChildProcess;
before(async () => {
  rmSync(DATA, { recursive: true, force: true });
  startMock();
  proc = spawn(process.execPath, [BUNDLE], {
    cwd: "/tmp", stdio: ["ignore", "ignore", "pipe"],
    env: {
      PATH: process.env.PATH ?? "", PORT: String(PORT), HOST: "127.0.0.1", PUBLIC_URL: BASE, WREN_ENV_FILE: "/nonexistent/.env", AUTO_UPDATE: "0", DATA_DIR: DATA, PROXY_ALLOW_PRIVATE: "1",
      ALLOWED_ORIGINS: "https://studio.example",
      WREN_OAUTH_PAYPAL_CLIENT_ID: "pp-id", WREN_OAUTH_PAYPAL_CLIENT_SECRET: "pp-secret", WREN_OAUTH_PAYPAL_TOKEN_URL: `${M}/v1/oauth2/token`, WREN_OAUTH_PAYPAL_API_BASE: M,
      WREN_OAUTH_PAYPAL_PARTNER_ID: "WRENPARTNER", WREN_OAUTH_PAYPAL_API_HOSTS: "127.0.0.1", WREN_OAUTH_PAYPAL_BN_CODE: "Wren_SP",
      WREN_OAUTH_STRIPE_CLIENT_ID: "ca_1", WREN_OAUTH_STRIPE_CLIENT_SECRET: "sk_platform", WREN_OAUTH_STRIPE_AUTHORIZE_URL: `${M}/stripe/authorize`, WREN_OAUTH_STRIPE_TOKEN_URL: `${M}/stripe/token`, WREN_STRIPE_WEBHOOK_SECRET: "whsec_platform",
      WREN_OAUTH_RAZORPAY_CLIENT_ID: "rz-id", WREN_OAUTH_RAZORPAY_CLIENT_SECRET: "rz-secret", WREN_OAUTH_RAZORPAY_AUTHORIZE_URL: `${M}/rzp/authorize`, WREN_OAUTH_RAZORPAY_TOKEN_URL: `${M}/rzp/token`,
    },
  });
  let log = ""; proc.stderr!.on("data", (d) => { log += d; });
  for (let i = 0; i < 100; i++) { try { if ((await fetch(`${BASE}/health`)).ok) return; } catch { /* booting */ } await sleep(50); }
  throw new Error(`Connect didn't start:\n${log}`);
});
after(async () => { if (proc.exitCode === null) { const gone = new Promise((r) => proc.once("exit", r)); proc.kill("SIGTERM"); await gone; } mock.close(); });

const post = (path: string, body: unknown, headers: Record<string, string> = {}) => fetch(`${BASE}${path}`, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });
async function start(provider: string) {
  const verifier = "v".repeat(20) + relayToken(), state = relayToken();
  const r = await fetch(`${BASE}/oauth/start?origin=https%3A%2F%2Fstudio.example&provider=${provider}&state=${state}&challenge=${b64url(verifier)}`, { redirect: "manual" });
  return { r, state, verifier };
}

test("PayPal: seller onboarding through partner referrals, bound to the sign-in", async () => {
  const { r, state, verifier } = await start("paypal");
  assert.equal(r.status, 302);
  assert.equal(seen.referral!.tracking_id, state, "the referral is tied to this sign-in");
  assert.deepEqual(seen.referral!.operations[0].api_integration_preference.rest_api_integration.third_party_details.features, ["PAYMENT", "REFUND"]);
  assert.equal(seen.referral!.partner_config_override.return_url, `${BASE}/oauth/callback?state=${encodeURIComponent(state)}`);
  const toCb = await fetch(r.headers.get("location")!, { redirect: "manual" });
  const html = await (await fetch(toCb.headers.get("location")!)).text();
  assert.match(html, /"code":"paypal-onboarded"/);
  // A plain (non-vault) swap isn't allowed for PayPal
  assert.equal((await post("/oauth/token", { provider: "paypal", state, code: "paypal-onboarded", verifier })).status, 400);
});

test("PayPal: vault key works only through /vault/call, which names the seller", async () => {
  const { r, state, verifier } = await start("paypal");
  const toCb = await fetch(r.headers.get("location")!, { redirect: "manual" });
  await fetch(toCb.headers.get("location")!);
  const t = await (await post("/oauth/token", { provider: "paypal", state, code: "SELLER-I-TYPED", verifier, vault: true }, { Origin: "https://studio.example" })).json();
  assert.match(t.key, /^wk_/);
  assert.equal(t.raw.merchant_id, "SELLER42", "seller looked up by tracking id, not taken from the request");
  assert.equal(t.raw.email, "seller@kiln.example");
  assert.equal(t.access_token, "");
  const tok = await post("/vault/token", { key: t.key });
  assert.equal(tok.status, 403, "Wren's PayPal app token is never handed out");
  const call = await post("/vault/call", { key: t.key, url: `${M}/v2/checkout/orders`, method: "POST", body: "{}", headers: { "Content-Type": "application/json" } });
  assert.equal(call.status, 201);
  const h = seen.calls.at(-1)!.headers;
  assert.equal(h.authorization, "Bearer WREN-APP-TOKEN");
  const [head, claims, sig] = String(h["paypal-auth-assertion"]).split(".");
  assert.deepEqual(JSON.parse(Buffer.from(head!, "base64url").toString()), { alg: "none" });
  assert.deepEqual(JSON.parse(Buffer.from(claims!, "base64url").toString()), { iss: "pp-id", payer_id: "SELLER42" });
  assert.equal(sig, "");
  assert.equal(h["paypal-partner-attribution-id"], "Wren_SP");
  assert.equal((await post("/vault/call", { key: t.key, url: "https://evil.example/x" })).status, 403);
});

test("Razorpay: partner OAuth with mode=live, public token comes back for Checkout", async () => {
  const { r, state, verifier } = await start("razorpay");
  const toCb = await fetch(r.headers.get("location")!, { redirect: "manual" });
  await fetch(toCb.headers.get("location")!);
  const t = await (await post("/oauth/token", { provider: "razorpay", state, code: "rz-code", verifier, vault: true }, { Origin: "https://studio.example" })).json();
  assert.equal(t.raw.public_token, "rzp_live_oauth_PUB");
  assert.equal(t.raw.refresh_token, undefined);
  assert.equal(JSON.parse(seen.tokenBodies.at(-1)!).mode, "live");
});

test("a sign-in that isn't switched on tells the studio window", async () => {
  const state = relayToken();
  const r = await fetch(`${BASE}/oauth/start?origin=https%3A%2F%2Fstudio.example&provider=xero&state=${state}&challenge=${b64url("x".repeat(43))}`);
  assert.equal(r.status, 404);
  const html = await r.text();
  assert.match(html, /"error":"not_configured"/);
  assert.match(html, new RegExp(`"state":"${state}"`));
});

test("webhook relay: signed Stripe events for a seller reach that seller's stores only", async () => {
  const { r, state, verifier } = await start("stripe");
  const toCb = await fetch(r.headers.get("location")!, { redirect: "manual" });
  await fetch(toCb.headers.get("location")!);
  const t = await (await post("/oauth/token", { provider: "stripe", state, code: "st-code", verifier, vault: true }, { Origin: "https://studio.example" })).json();
  assert.equal((await post("/vault/hook", { key: t.key, url: "file:///etc/passwd" })).status, 400);
  assert.equal((await post("/vault/hook", { key: "wk_nope.nope", url: `${M}/app/api/commerce-webhook` })).status, 401);
  assert.equal((await post("/vault/hook", { key: t.key, url: `${M}/app/api/commerce-webhook` })).status, 200);
  const send = (ev: unknown, secret = "whsec_platform") => {
    const raw = JSON.stringify(ev), ts = Math.floor(Date.now() / 1000);
    return fetch(`${BASE}/hooks/stripe`, { method: "POST", headers: { "Content-Type": "application/json", "Stripe-Signature": `t=${ts},v1=${createHmac("sha256", secret).update(`${ts}.${raw}`).digest("hex")}` }, body: raw });
  };
  assert.equal((await send({ id: "evt_1", type: "invoice.paid", account: "acct_SELLER" }, "whsec_wrong")).status, 400, "bad signature");
  assert.equal(relayed.length, 0);
  assert.equal((await send({ id: "evt_2", type: "invoice.paid", account: "acct_SELLER", data: { object: { secret: "x" } } })).status, 200);
  assert.equal(relayed.length, 1);
  assert.deepEqual(relayed[0]!.body, { provider: "stripe", type: "invoice.paid", id: "evt_2" }, "only the event id: the store re-checks with Stripe");
  assert.equal(relayed[0]!.headers["x-wren-relay"], "1");
  assert.equal((await send({ id: "evt_3", type: "invoice.paid", account: "acct_SOMEONE_ELSE" })).status, 200);
  assert.equal(relayed.length, 1, "other sellers' events go nowhere");
});
