import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { createHash, randomBytes } from "node:crypto";
import { WREN_LOGIC_JS } from "../packages/native-logic/src/bundle.ts";
import { catalogOf } from "../packages/core/src/commerce.ts";
import { addShopPages } from "../packages/core/src/index.ts";
import { compileSwiftUI } from "../packages/compiler-swiftui/src/index.ts";
import { SWIFT_RUNTIME } from "../packages/compiler-swiftui/src/runtime-sources.ts";
import { compileCompose } from "../packages/compiler-compose/src/index.ts";
import { KOTLIN_RUNTIME } from "../packages/compiler-compose/src/runtime-sources.ts";
import { compileReact } from "../packages/compiler-react/src/index.ts";
import { lintSwift, signatures as swSigs } from "./swift-lint.ts";
import { lintKotlin, signatures as ktSigs } from "./kotlin-lint.ts";
import { shopProject } from "./fixtures/v10c.ts";
import { membersProject } from "./fixtures/members.ts";

/* v1.1i: Razorpay's native sheet in iOS + Android apps (server-verified), phone codes, Firebase email links. */
type Call = { m: string; u: string; b: unknown };
function boot(bundle: object, net: (c: Call) => [number, unknown], extra: Record<string, unknown> = {}) {
  const went: string[] = [], toasts: string[] = [], calls: Call[] = [], saved: Record<string, string> = {}, sheets: string[] = [];
  const host = {
    go: (r: string) => went.push(r), back() {}, toast: (m: string) => toasts.push(m), openUrl() {}, copy() {},
    fetch: (m: string, u: string, _h: string, b: string | null, done: (s: number, t: string) => void) => { const c = { m, u, b: b ? JSON.parse(b) : null }; calls.push(c); const [s, d] = net(c); Promise.resolve().then(() => done(s, typeof d === "string" ? d : JSON.stringify(d))); },
    timer: (_ms: number, done: () => void) => Promise.resolve().then(done), save: (k: string, v: string) => { saved[k] = v; }, load: (k: string) => saved[k] ?? null, changed() {}, modal() {}, log() {},
    sha256: (t: string) => createHash("sha256").update(t).digest("hex"), random: (n: number) => randomBytes(n).toString("hex"),
    checkout: (_u: string, _s: string, done: (u: string) => void) => Promise.resolve().then(() => done("")),
    ...extra,
  };
  const ctx = vm.createContext({ __host: host });
  vm.runInContext(WREN_LOGIC_JS, ctx);
  const e = vm.runInContext(`Wren.start(${JSON.stringify(JSON.stringify(bundle))})`, ctx) as { run(id: string): Promise<void>; stateJson(): string; userJson(): string; auth(op: string, a: string, d: (e: string, r: string) => void): void };
  const call = (op: string, ...args: string[]) => new Promise<[string, string]>((r) => e.auth(op, JSON.stringify(args), (er, res) => r([er, res])));
  return { e, call, went, toasts, calls, saved, sheets, state: () => JSON.parse(e.stateJson()), user: () => JSON.parse(e.userJson()) };
}

const { project } = shopProject();
const catalog = catalogOf(project.store!, true);
const p0 = catalog.products.find((x) => !x.variants.length && x.kind !== "subscription")!;
const shopBundle = { state: [{ key: "cart", type: "list", initial: [] }, { key: "order", type: "object", initial: {} }], actions: [{ id: "add", name: "Add", steps: [{ kind: "addToCart", product: `'${p0.id}'`, qty: "1" }] }, { id: "pay", name: "Pay", steps: [{ kind: "checkout", provider: "razorpay", email: "'a@b.test'" }] }], data: {}, apiUrl: "https://shop.test", open: {}, persistKey: "s:state", store: { catalog, success: "/thanks", scheme: "myshop" } };
const rzpReply = { razorpay: { key: "rzp_test_1", order: "order_9", amount: 49900, currency: "INR", name: "Shop", email: "a@b.test" } };

test("Razorpay: native sheet gets the server's order, the server verifies the signature, then paid", async () => {
  const opened: string[] = [];
  const s = boot(shopBundle, (c) => (c.u.endsWith("/api/checkout") ? [200, rzpReply] : c.u.endsWith("/api/checkout/verify") ? [200, { ok: true }] : [404, {}]), {
    razorpay: (opts: string, done: (e: string, r: string) => void) => { opened.push(opts); Promise.resolve().then(() => done("", JSON.stringify({ razorpay_payment_id: "pay_1", razorpay_order_id: "order_9", razorpay_signature: "sig" }))); },
  });
  await s.e.run("add"); await s.e.run("pay");
  assert.deepEqual(JSON.parse(opened[0]!), { key: "rzp_test_1", order_id: "order_9", amount: 49900, currency: "INR", name: "Shop", prefill: { email: "a@b.test" } });
  const v = s.calls.find((c) => c.u === "https://shop.test/api/checkout/verify")!;
  assert.deepEqual(v.b, { provider: "razorpay", razorpay_payment_id: "pay_1", razorpay_order_id: "order_9", razorpay_signature: "sig" });
  assert.equal(s.state().order.status, "paid");
  assert.equal(s.state().cart.length, 0);
  assert.deepEqual(s.went, ["/thanks"]);
});

test("Razorpay: cancelled or unverified payments keep the cart; apps without the SDK say so", async () => {
  const cancel = boot(shopBundle, (c) => (c.u.endsWith("/api/checkout") ? [200, rzpReply] : [404, {}]), { razorpay: (_o: string, done: (e: string, r: string) => void) => done("Payment cancelled", "") });
  await cancel.e.run("add"); await cancel.e.run("pay");
  assert.equal(cancel.state().cart.length, 1);
  assert.equal(cancel.state().order.message, "Payment cancelled");
  const bad = boot(shopBundle, (c) => (c.u.endsWith("/api/checkout") ? [200, rzpReply] : c.u.endsWith("/verify") ? [400, { error: "bad signature" }] : [404, {}]), { razorpay: (_o: string, done: (e: string, r: string) => void) => done("", "{}") });
  await bad.e.run("add"); await bad.e.run("pay");
  assert.equal(bad.state().order.status, "");
  assert.match(bad.state().order.message, /couldn't confirm/);
  const none = boot(shopBundle, (c) => (c.u.endsWith("/api/checkout") ? [200, rzpReply] : [404, {}]));
  await none.e.run("add"); await none.e.run("pay");
  assert.match(none.state().order.message, /Razorpay isn't switched on in this app/);
});

const authBase = { users: [{ id: "u1", name: "Ada", email: "ada@test.dev", role: "member" }], defaultRole: "member", providers: [], methods: { password: true, magicLink: true, emailCode: false, phone: true }, allowSignUp: true, signInRoute: "/sign-in", afterSignIn: "/home", afterSignOut: "/", resetRoute: "" };
const authBundle = (auth: object) => ({ state: [], actions: [], data: {}, apiUrl: "https://site.test", open: {}, persistKey: "m:state", scheme: "myapp", auth });

test("phone codes: demo shows the code; Supabase texts it and verifies as sms", async () => {
  const d = boot(authBundle({ ...authBase, backend: "demo", config: {} }), () => [404, {}]);
  assert.match((await d.call("sendPhoneCode", "12"))[0], /country code/);
  const [, msg] = await d.call("sendPhoneCode", "+91 98765 43210");
  const code = /Demo code: (\d{6})/.exec(msg)![1]!;
  assert.match((await d.call("verifyPhoneCode", "+919876543210", "000000"))[0], /isn't right/);
  assert.deepEqual(await d.call("verifyPhoneCode", "+919876543210", code), ["", ""]);
  assert.equal(d.user().id, "u1");
  assert.deepEqual(d.went, ["/home"]);
  const sb = boot(authBundle({ ...authBase, backend: "supabase", config: { url: "https://sb.test", anonKey: "anon" } }), (c) =>
    c.u.endsWith("/auth/v1/otp") ? [200, {}] : c.u.endsWith("/auth/v1/verify") ? [200, { access_token: "at", refresh_token: "rt", expires_in: 3600, user: { id: "s1", phone: "+919876543210", user_metadata: {}, app_metadata: {} } }] : [404, {}]);
  assert.deepEqual(await sb.call("sendPhoneCode", "+91 98765-43210"), ["", "We texted a code to +919876543210."]);
  assert.deepEqual(sb.calls[0]!.b, { phone: "+919876543210", create_user: true });
  assert.deepEqual(await sb.call("verifyPhoneCode", "+919876543210", "123456"), ["", ""]);
  assert.deepEqual(sb.calls[1]!.b, { type: "sms", phone: "+919876543210", token: "123456" });
  assert.equal(sb.user().id, "s1");
});

test("Firebase email links: sent through the website's bounce page, finished from the link the app receives", async () => {
  const fb = boot(authBundle({ ...authBase, backend: "firebase", config: { apiKey: "k" } }), (c) =>
    c.u.includes("accounts:sendOobCode") ? [200, {}] : c.u.includes("accounts:signInWithEmailLink") ? [200, { idToken: "h.eyJ1c2VyX2lkIjoiZjEiLCJlbWFpbCI6ImFkYUB0ZXN0LmRldiJ9.s", refreshToken: "r", expiresIn: "3600", localId: "f1", email: "ada@test.dev" }] : [404, {}]);
  assert.deepEqual(await fb.call("magicLink", "ada@test.dev"), ["", "Check ada@test.dev for a sign-in link."]);
  assert.deepEqual(fb.calls[0]!.b, { requestType: "EMAIL_SIGNIN", email: "ada@test.dev", continueUrl: "https://site.test/__wren/app-link.html?app=myapp", canHandleCodeInApp: true });
  // The website's page hands the link's query (oobCode inside a nested link) to myapp://auth.
  const nested = encodeURIComponent("https://x.firebaseapp.com/__/auth/action?mode=signIn&oobCode=OOB1&apiKey=k");
  assert.deepEqual(await fb.call("openUrl", `myapp://auth?link=${nested}`), ["", "signedIn"]);
  assert.deepEqual(fb.calls[1]!.b, { email: "ada@test.dev", oobCode: "OOB1" });
  assert.equal(fb.user().id, "f1");
  assert.deepEqual(fb.went, ["/home"]);
});

test("the website ships the app-link bounce page when members are on", () => {
  const files = compileReact(membersProject()).files;
  const html = files["public/__wren/app-link.html"]!;
  assert.ok(html.includes('location.replace(to)') && html.includes('app+"://auth?"'));
  assert.ok(/\^\[a-z\]\[a-z0-9\+\.-\]/.test(html), "only plain app schemes are allowed");
});

test("iOS + Android projects add Razorpay's SDK only when the store takes Razorpay; phone sign-in lints clean", () => {
  const shop = addShopPages(shopProject().project);
  const ios = compileSwiftUI(shop);
  const pbx = ios.files["MeridianStudio.xcodeproj/project.pbxproj"] ?? Object.entries(ios.files).find(([k]) => k.endsWith("project.pbxproj"))![1];
  assert.match(pbx, /isa = XCRemoteSwiftPackageReference;\n\t\t\trepositoryURL = "https:\/\/github\.com\/razorpay\/razorpay-pod";/);
  assert.match(pbx, /productName = "razorpay-pod";/);
  assert.match(pbx, /productRef = A1[0-9A-F]+ \/\* razorpay-pod \*\//);
  let depth = 0; for (const ch of pbx.replace(/"(?:[^"\\]|\\.)*"/g, "")) { if (ch === "{" || ch === "(") depth++; if (ch === "}" || ch === ")") depth--; assert.ok(depth >= 0); } assert.equal(depth, 0);
  assert.ok(ios.files["App/Wren/RazorpayPay.swift"]!.includes("RazorpayPaymentCompletionProtocolWithData"));
  assert.match(Object.entries(ios.files).find(([k]) => /App\/\w+App\.swift$/.test(k))![1], /init\(\) \{ RazorpayPay\.install\(\) \}/);
  assert.deepEqual(lintSwift(ios.files, swSigs(SWIFT_RUNTIME)).slice(0, 5).map((i) => `${i.file}:${i.line} ${i.message}`), []);
  const and = compileCompose(shop);
  assert.match(and.files["app/build.gradle.kts"]!, /com\.razorpay:checkout:/);
  assert.match(and.files["app/proguard-rules.pro"]!, /-keep class com\.razorpay\.\*\*/);
  const act = Object.entries(and.files).find(([k]) => k.endsWith("MainActivity.kt"))![1];
  assert.match(act, /class MainActivity : ComponentActivity\(\), PaymentResultWithDataListener/);
  assert.ok(Object.keys(and.files).some((k) => k.endsWith("/wren/RazorpayPay.kt")));
  assert.deepEqual(lintKotlin(and.files, ktSigs(KOTLIN_RUNTIME)).slice(0, 5).map((i) => `${i.file}:${i.line} ${i.message}`), []);
  const plain = compileCompose(membersProject());
  assert.doesNotMatch(plain.files["app/build.gradle.kts"]!, /razorpay/);
  assert.doesNotMatch(compileSwiftUI(membersProject()).files[Object.keys(compileSwiftUI(membersProject()).files).find((k) => k.endsWith("project.pbxproj"))!]!, /XCRemoteSwiftPackageReference/);
});
