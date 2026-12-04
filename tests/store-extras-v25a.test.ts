import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createRequire } from "node:module";
import { createHmac, generateKeyPairSync } from "node:crypto";
import { updateStore, validateProject } from "../packages/core/src/index.ts";
import { compileReact } from "../packages/compiler-react/src/index.ts";
import { shopProject } from "./fixtures/v10c.ts";

type Fn = { POST?(r: Request): Promise<Response>; GET?(r: Request): Promise<Response> };
let runs = 0;
async function bundled(orders?: "firebase") {
  const { project: p0, ids } = shopProject();
  let p = updateStore(p0, { emails: { receipt: true, notify: "me@kiln.example" }, downloadHours: 48, ...(orders ? { orders } : {}) });
  p = { ...p, email: { provider: "resend", from: "shop@kiln.example" } as never };
  if (orders === "firebase") p = { ...p, auth: { ...p.auth!, enabled: true, backend: "firebase", providers: (p.auth?.providers ?? []).filter((x) => x !== "microsoft"), config: { projectId: "kiln-p", apiKey: "AIzaTest", authDomain: "kiln-p.firebaseapp.com" } } as never };
  const dir = `/tmp/wren-v25a-${process.pid}-${++runs}`;
  rmSync(dir, { recursive: true, force: true });
  const { files } = compileReact(p, undefined, { today: "2026-11-17" });
  for (const [f, src] of Object.entries(files)) { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), src); }
  const esbuild = createRequire("/opt/sd-artifact/node_modules/")("esbuild");
  const out: Record<string, Fn> = {};
  for (const n of ["checkout/verify", "download", "refund"]) {
    await esbuild.build({ entryPoints: [join(dir, `api/${n}.ts`)], bundle: true, platform: "node", format: "esm", external: ["nodemailer"], outfile: join(dir, `${n.replace("/", "-")}.mjs`), logLevel: "error" });
    out[n] = await import(join(dir, `${n.replace("/", "-")}.mjs`));
  }
  return { fns: out, ids, files, project: p };
}
type Call = { url: string; method: string; headers: Record<string, string>; body: string };
function fakeFetch(answer: (c: Call) => { status?: number; body: unknown }) {
  const calls: Call[] = [];
  const g = globalThis as { fetch: typeof fetch };
  const real = g.fetch;
  g.fetch = (async (url: string, init: { method?: string; headers?: Record<string, string>; body?: string } = {}) => {
    const c = { url: String(url), method: init.method ?? "GET", headers: init.headers ?? {}, body: init.body ?? "" };
    calls.push(c);
    const a = answer(c);
    return new Response(JSON.stringify(a.body), { status: a.status ?? 200, headers: { "Content-Type": "application/json" } });
  }) as typeof fetch;
  return { calls, restore: () => { g.fetch = real; } };
}
const env = (globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process.env;
const post = (fn: Fn, body: unknown, headers: Record<string, string> = {}) => fn.POST!(new Request("https://kiln.example/api/x", { method: "POST", headers: { "Content-Type": "application/json", Origin: "https://kiln.example", ...headers }, body: JSON.stringify(body) }));
const b64u = (b: Buffer) => b.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

test("v2.5a store extras: export, settings checks", async () => {
  const { files, project } = await bundled();
  assert.deepEqual(validateProject(project).filter((i) => i.level === "error"), []);
  assert.ok(files["api/download.ts"] && files["api/refund.ts"] && files["netlify/functions/download.ts"]);
  assert.match(files["api/_shop.ts"]!, /mailer: \(m\) => sendMail\(MAIL, m, process\.env\)/);
  assert.match(files[".env.example"] ?? files["README.md"]!, /DOWNLOAD_SECRET|STORE_ADMIN_KEY/);
  const bad = updateStore(project, { emails: { receipt: true, notify: "nope" } });
  assert.ok(validateProject(bad).some((i) => /isn't an email address/.test(i.message)));
});

test("v2.5a: a paid order sends the receipt with a signed download link; the link works and can't be faked", async () => {
  const { fns, ids } = await bundled();
  Object.assign(env, { SITE_URL: "https://kiln.example", STRIPE_SECRET_KEY: "sk_test_1", RESEND_API_KEY: "re_1", DOWNLOAD_SECRET: "dl-secret", STORE_ADMIN_KEY: "admin-key" });
  const f = fakeFetch((c) => c.url.includes("/v1/checkout/sessions/")
    ? { body: { id: "cs_test_abcdefghij", payment_status: "paid", amount_total: 49900, currency: "inr", customer_details: { email: "buyer@x.in" }, metadata: { wren_lines: JSON.stringify([[ids.ebook, "", 1]]) }, payment_intent: "pi_1" } }
    : c.url.includes("api.resend.com") ? { body: { id: "em_1" } } : c.url.includes("/v1/refunds") ? { body: { id: "re_1", status: "succeeded" } } : { body: {} });
  try {
    const r = await post(fns["checkout/verify"]!, { provider: "stripe", session: "cs_test_abcdefghij" });
    const b = (await r.json()) as { ok: boolean; downloads?: { url: string; name: string }[] };
    assert.equal(r.status, 200, JSON.stringify(b));
    assert.equal(b.downloads?.length, 1);
    const link = b.downloads![0]!.url;
    assert.match(link, /^https:\/\/kiln\.example\/api\/download\?o=stripe%3Acs_test_abcdefghij&p=/);
    const mails = f.calls.filter((c) => c.url.includes("api.resend.com")).map((c) => JSON.parse(c.body) as { to: string[]; subject: string; text: string });
    assert.equal(mails.length, 2, "receipt + note to the owner");
    const receipt = mails.find((m) => m.to[0] === "buyer@x.in")!;
    assert.match(receipt.subject, /Your order from/);
    assert.ok(receipt.text.includes(link) && receipt.text.includes("Glaze Handbook"), receipt.text);
    assert.match(mails.find((m) => m.to[0] === "me@kiln.example")!.subject, /New order: .*499/);
    // the link
    const dl = await fns.download!.GET!(new Request(link));
    assert.equal(dl.status, 302);
    assert.equal(dl.headers.get("location"), "https://files.example.com/glaze.pdf");
    const fake = await fns.download!.GET!(new Request(link.replace(/&s=[^&]+/, "&s=AAAA")));
    assert.equal(fake.status, 403);
    const exp = Math.floor(Date.now() / 1000) - 10;
    const sig = b64u(createHmac("sha256", "dl-secret").update(`stripe:cs_test_abcdefghij|${ids.ebook}|${exp}`).digest());
    const old = await fns.download!.GET!(new Request(`https://kiln.example/api/download?o=stripe%3Acs_test_abcdefghij&p=${ids.ebook}&e=${exp}&s=${sig}`));
    assert.equal(old.status, 410, "expired");
    // refunds
    const no = await post(fns.refund!, { provider: "stripe", id: "cs_test_abcdefghij" });
    assert.equal(no.status, 401);
    f.calls.length = 0;
    const yes = await post(fns.refund!, { provider: "stripe", id: "cs_test_abcdefghij", amount: 4.99 }, { Authorization: "Bearer admin-key" });
    assert.equal(yes.status, 200, await yes.clone().text());
    const rf = f.calls.find((c) => c.url.endsWith("/v1/refunds"))!;
    const q = new URLSearchParams(rf.body);
    assert.equal(q.get("payment_intent"), "pi_1");
    assert.equal(q.get("amount"), "499");
  } finally { f.restore(); }
});

test("v2.5a: Firebase orders are written once (a second report sends no second receipt)", async () => {
  const { fns, ids, files } = await bundled("firebase");
  assert.match(files["src/logic/actions.ts"]!, /myOrdersFirestore\(CATALOG, "kiln-p", await auth\.adapter\.token\?\.\(\), auth\.getUser\(\)\?\.email\)/);
  assert.match(files["firebase/wren-store.rules"]!, /resource\.data\.email == request\.auth\.token\.email\.lower\(\)/);
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  Object.assign(env, { SITE_URL: "https://kiln.example", STRIPE_SECRET_KEY: "sk_test_1", RESEND_API_KEY: "re_1", FIREBASE_SERVICE_ACCOUNT: JSON.stringify({ client_email: "svc@p.iam.gserviceaccount.com", project_id: "kiln-p", private_key: privateKey.export({ type: "pkcs8", format: "pem" }) }) });
  let saved = 0;
  const f = fakeFetch((c) => c.url.includes("/v1/checkout/sessions/")
    ? { body: { id: "cs_test_fbfbfbfbfb", payment_status: "paid", amount_total: 49900, currency: "inr", customer_details: { email: "Buyer@x.in" }, metadata: { wren_lines: JSON.stringify([[ids.ebook, "", 1]]) } } }
    : c.url.includes("oauth2.googleapis.com") ? { body: { access_token: "ya29.t", expires_in: 3600 } }
    : c.url.includes("firestore.googleapis.com") ? (saved++ ? { status: 409, body: { error: { status: "ALREADY_EXISTS" } } } : { body: { name: "doc" } })
    : { body: { id: "em" } });
  try {
    for (let i = 0; i < 2; i++) assert.equal((await post(fns["checkout/verify"]!, { provider: "stripe", session: "cs_test_fbfbfbfbfb" })).status, 200);
    const fs = f.calls.filter((c) => c.url.includes("firestore.googleapis.com"));
    assert.equal(fs.length, 2);
    assert.match(fs[0]!.url, /projects\/kiln-p\/databases\/\(default\)\/documents\/wren_orders\?documentId=stripe_cs_test_fbfbfbfbfb/);
    assert.equal(fs[0]!.headers.Authorization, "Bearer ya29.t");
    assert.equal(JSON.parse(fs[0]!.body).fields.email.stringValue, "buyer@x.in");
    const tokenCall = f.calls.find((c) => c.url.includes("oauth2.googleapis.com"))!;
    assert.match(tokenCall.body, /assertion=[\w-]+\.[\w-]+\.[\w-]+/);
    assert.equal(f.calls.filter((c) => c.url.includes("api.resend.com") && JSON.parse(c.body).to[0] === "Buyer@x.in").length, 1, "one receipt");
  } finally { f.restore(); delete env.FIREBASE_SERVICE_ACCOUNT; }
});
