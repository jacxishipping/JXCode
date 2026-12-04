import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { createHash, randomBytes } from "node:crypto";
import { WREN_LOGIC_JS } from "../packages/native-logic/src/bundle.ts";
import { addPushTopic, autoTopics, coreRegistry, permissionsNeeded, pushBundle, pushOf, pushOn, setPush, validateProject, createProject, type Project } from "../packages/core/src/index.ts";
import { compileReact, pushServerConfig } from "../packages/compiler-react/src/index.ts";
import { compileReactNative } from "../packages/compiler-rn/src/index.ts";
import { compileSwiftUI } from "../packages/compiler-swiftui/src/index.ts";
import { SWIFT_RUNTIME } from "../packages/compiler-swiftui/src/runtime-sources.ts";
import { compileCompose } from "../packages/compiler-compose/src/index.ts";
import { KOTLIN_RUNTIME } from "../packages/compiler-compose/src/runtime-sources.ts";
import { lintSwift, signatures as swSigs } from "./swift-lint.ts";
import { lintKotlin, signatures as ktSigs } from "./kotlin-lint.ts";
import { pushProject } from "./fixtures/v11k.ts";

/* v1.1k-3: push notifications on every target. */
test("core: off by default, on with the switch or an Enable push step; topics + permission prompt", () => {
  const blank = createProject("Plain", "react-native");
  assert.equal(pushOn(blank), false);
  assert.equal(pushBundle(blank), undefined);
  assert.equal(pushOn(setPush(blank, { enabled: true })), true);
  const p = pushProject();
  assert.equal(pushOn({ ...p, push: { ...pushOf(p), enabled: false } }), true, "an Enable push step turns it on by itself");
  assert.deepEqual(autoTopics(p), ["news"]);
  assert.deepEqual(pushBundle(p), { launch: false, topics: ["news"] });
  assert.ok(permissionsNeeded(p).includes("notifications"));
  const t = addPushTopic(addPushTopic(p, "Weekly deals!"), "Weekly deals!");
  assert.deepEqual(pushOf(t).topics.slice(-2).map((x) => x.id), ["weekly-deals", "weekly-deals-2"]);
  assert.ok(!validateProject(p, coreRegistry).some((i) => i.level === "error"));
});

test("website: api/push/*, the service worker, Enable push in actions, quiet re-register on load", () => {
  const f = compileReact(pushProject("typescript", { webKey: "BPUBLICKEY" })).files;
  for (const x of ["api/_push.ts", "api/_push-site.ts", "api/push/register.ts", "api/push/unregister.ts", "api/push/send.ts", "netlify/functions/push-send.ts", "public/wren-push-sw.js", "src/runtime/push.ts", "supabase/wren-push.sql"]) assert.ok(f[x], x);
  assert.match(f["api/push/send.ts"]!, /return handleSend\(request, PUSH, process\.env\);/);
  assert.match(f["src/push-config.ts"]!, /export const PUSH = \{"key":"BPUBLICKEY","topics":\["news"\],"launch":false\};/);
  const acts = f["src/logic/actions.ts"]!;
  assert.match(acts, /import \{ disablePush, enablePush \} from "\.\.\/runtime\/push";/);
  assert.match(acts, /await enablePush\("deals"\.split\(","\)\.map\(\(t\) => t\.trim\(\)\)\.filter\(Boolean\), null\);\n\s*\} catch \(e\) \{\n\s*toast\([^\n]+\n\s*return;\n\s*\}/);
  assert.match(f["src/main.tsx"]!, /void refreshPush\(null\);/);
  assert.ok(f["public/wren-push-sw.js"]!.includes('addEventListener("notificationclick"'));
  const env = f[".env.example"]!;
  for (const k of ["PUSH_ADMIN_TOKEN=", "VAPID_PRIVATE_KEY=", "WREN_PUSH_KEY=", "APNS_KEY=", "FCM_SERVICE_ACCOUNT="]) assert.ok(env.includes(k), k);
  const site = pushServerConfig(pushProject("typescript", { webKey: "BPUBLICKEY" }));
  assert.deepEqual({ topics: site.topics, auto: site.auto, store: site.store, web: site.web }, { topics: ["news", "deals"], auto: ["news"], store: "connect", web: { publicKey: "BPUBLICKEY" } });
  assert.equal(site.orders, undefined, "no store = no order pushes");
  // With sign-in: the push sign-up follows the signed-in person.
  const signed: Project = { ...pushProject("typescript"), auth: { enabled: true, backend: "supabase", config: { url: "https://sb.test", anonKey: "anon" }, providers: [], fallback: { password: true, magicLink: false, emailCode: false, phone: false }, allowSignUp: true, roles: ["member"], defaultRole: "member", signInRoute: "/", afterSignIn: "/", afterSignOut: "/", resetRoute: "", testUsers: [] } };
  const g = compileReact(signed).files;
  assert.match(g["src/App.tsx"]!, /<PushSync \/>\n\s+<Routes/);
  assert.match(g["src/logic/actions.ts"]!, /await enablePush\([^\n]+, await auth\.adapter\.token\?\.\(\)\);/);
  assert.equal(pushServerConfig(signed).store, "supabase");
  assert.deepEqual(pushServerConfig(signed).auth, { backend: "supabase", url: "https://sb.test", anonKey: "anon" });
  // Off: nothing push-shaped in the export.
  const plain = compileReact(createProject("Plain", "typescript")).files;
  assert.ok(!Object.keys(plain).some((k) => /push/i.test(k)));
});

test("React Native: expo-notifications + the push runtime in the layout; type-checks", async () => {
  const r = compileReactNative(pushProject(), undefined, { apiUrl: "https://bake.test", googleServices: '{"project_info":{}}' });
  const pkg = JSON.parse(r.files["package.json"]!).dependencies;
  assert.ok(pkg["expo-notifications"] && pkg["@react-native-async-storage/async-storage"]);
  const app = JSON.parse(r.files["app.json"]!).expo;
  assert.ok(app.plugins.includes("expo-notifications"));
  assert.equal(app.android.googleServicesFile, "./google-services.json");
  assert.equal(r.files["google-services.json"], '{"project_info":{}}');
  assert.match(r.files["app/_layout.tsx"]!, /<PushBoot \/>/);
  assert.match(r.files["src/push-config.ts"]!, /\{"launch":false,"topics":\["news"\]\}/);
  const { writeApp, typecheck } = await import("./rn-shim/write-app.ts");
  writeApp(r.files, "/tmp/wren-rn-push");
  const t = typecheck("/tmp/wren-rn-push");
  assert.ok(t.ok, t.out.slice(0, 1500));
});

test("engine (iOS + Android): Enable push asks + registers with the sign-in, a no stops the action, relaunch re-registers quietly", async () => {
  const saved: Record<string, string> = {};
  const posts: { url: string; headers: Record<string, string>; body: Record<string, unknown> }[] = [];
  const toasts: string[] = [], went: string[] = [], opened: string[] = [];
  let allowed = false, deny = false;
  const asks: boolean[] = [];
  const host = {
    go: (r: string) => went.push(r), back() {}, toast: (m: string) => toasts.push(m), openUrl: (u: string) => opened.push(u), copy() {}, timer: (_m: number, d: () => void) => Promise.resolve().then(d), changed() {}, modal() {}, log() {},
    save: (k: string, v: string) => { saved[k] = v; }, load: (k: string) => saved[k] ?? null,
    sha256: (t: string) => createHash("sha256").update(t).digest("hex"), random: (n: number) => randomBytes(n).toString("hex"), checkout() {},
    fetch: (_m: string, u: string, h: string, b: string | null, done: (s: number, t: string) => void) => { posts.push({ url: u, headers: JSON.parse(h), body: JSON.parse(b ?? "{}") }); done(200, '{"ok":true}'); },
    pushToken: (ask: boolean, done: (e: string, j: string) => void) => {
      asks.push(ask);
      if (!allowed && !ask) return done("", "");
      if (deny) return done("Notifications are off for this app. Turn them on in Settings.", "");
      allowed = true;
      done("", JSON.stringify({ kind: "apns", token: "ab12cd34ab12cd34ab12cd34ab12cd34", sandbox: true }));
    },
  };
  const boot = (p: Project) => {
    const bundle = { push: pushBundle(p), state: p.logic.state, actions: p.logic.actions, data: {}, apiUrl: "https://bake.test", open: {}, persistKey: "b:state" };
    const ctx = vm.createContext({ __host: host }); vm.runInContext(WREN_LOGIC_JS, ctx);
    const e = vm.runInContext(`Wren.start(${JSON.stringify(JSON.stringify(bundle))})`, ctx) as { run(id: string): Promise<void>; startPush(): Promise<void>; pushOpened(u: string): void };
    return { e, run: (n: string) => e.run(p.logic.actions.find((a) => a.name === n)!.id) };
  };
  const p = pushProject("swift");
  // Denied: toast, and the action stops there.
  deny = true;
  let a = boot(p);
  await a.run("Get alerts");
  assert.deepEqual(toasts, ["Notifications are off for this app. Turn them on in Settings."], "no 'Alerts on' after a no");
  assert.equal(posts.length, 0);
  deny = false; toasts.length = 0;
  a = boot(p);
  const before = asks.length;
  await a.e.startPush();
  assert.equal(asks.length, before, "step-mode apps never ask at launch");
  await a.run("Get alerts");
  assert.deepEqual(posts.map((x) => x.url), ["https://bake.test/api/push/register"]);
  assert.deepEqual(posts[0]!.body, { kind: "apns", token: "ab12cd34ab12cd34ab12cd34ab12cd34", platform: "ios", topics: ["deals"], sandbox: true });
  assert.deepEqual(toasts, ["Alerts on"]);
  // Relaunch: quiet re-register with the saved topics.
  posts.length = 0; asks.length = 0;
  a = boot(p);
  await a.e.startPush();
  assert.deepEqual(asks, [false]);
  assert.deepEqual(posts[0]!.body.topics, ["deals"]);
  a.e.pushOpened("/news"); a.e.pushOpened("https://bake.test/p/1"); a.e.pushOpened("javascript:alert(1)");
  assert.deepEqual(went.slice(-1), ["/news"]); assert.deepEqual(opened, ["https://bake.test/p/1"]);
  posts.length = 0;
  await a.run("Stop alerts");
  assert.deepEqual(posts.map((x) => [x.url, x.body.token]), [["https://bake.test/api/push/unregister", "ab12cd34ab12cd34ab12cd34ab12cd34"]]);
  posts.length = 0; asks.length = 0;
  await boot(p).e.startPush();
  assert.equal(posts.length, 0, "turned off: no quiet re-register");
  // "Ask on first open" apps ask straight away with the auto topics.
  for (const k of Object.keys(saved)) delete saved[k];
  allowed = false;
  await boot(pushProject("swift", { launch: true })).e.startPush();
  assert.deepEqual(asks.slice(-1), [true]);
  assert.deepEqual(posts.slice(-1)[0]!.body.topics, ["news"]);
});

test("iOS: Push.swift + app delegate + aps-environment entitlement; lint-clean", () => {
  const ios = compileSwiftUI(pushProject("swift"));
  const f = ios.files;
  assert.ok(f["App/Wren/Push.swift"]!.includes("UIApplication.shared.registerForRemoteNotifications()"));
  assert.ok(f["App/Wren/Push.swift"]!.includes('let json = "{\\"kind\\":\\"apns\\",\\"token\\":\\"\\(hex)\\",\\"sandbox\\":true}"'));
  const entry = Object.entries(f).find(([k]) => /^App\/\w+App\.swift$/.test(k))![1];
  assert.match(entry, /@UIApplicationDelegateAdaptor\(WrenAppDelegate\.self\) private var delegate/);
  const ent = Object.entries(f).find(([k]) => k.endsWith(".entitlements"))!;
  assert.ok(ent[1].includes("<key>aps-environment</key>"));
  assert.ok(f[Object.keys(f).find((k) => k.endsWith("project.pbxproj"))!]!.includes(`CODE_SIGN_ENTITLEMENTS = "${ent[0]}";`));
  assert.deepEqual(JSON.parse(f["App/wren-bundle.json"]!).push, { launch: false, topics: ["news"] });
  assert.deepEqual(lintSwift(f, swSigs(SWIFT_RUNTIME)).slice(0, 6).map((i) => `${i.file}:${i.line} ${i.message}`), []);
  const plain = compileSwiftUI(createProject("Plain", "swift")).files;
  assert.ok(!plain["App/Wren/Push.swift"] && !Object.keys(plain).some((k) => k.endsWith(".entitlements")));
});

test("Android: Push.kt + FCM service + POST_NOTIFICATIONS + Firebase in Gradle; lint-clean", () => {
  const out = compileCompose(pushProject("kotlin"), undefined, { googleServices: '{"project_info":{}}' });
  const f = out.files;
  const push = Object.entries(f).find(([k]) => k.endsWith("/wren/Push.kt"))![1];
  assert.ok(push.includes("FirebaseMessaging.getInstance().token") && push.includes("class WrenPushService : FirebaseMessagingService()"));
  const man = f["app/src/main/AndroidManifest.xml"]!;
  assert.ok(man.includes('<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />') && man.includes('android:name=".WrenPushService"'));
  assert.ok(f["app/build.gradle.kts"]!.includes('implementation("com.google.firebase:firebase-messaging")'));
  assert.ok(f["app/build.gradle.kts"]!.includes('if (file("google-services.json").exists()) apply(plugin = "com.google.gms.google-services")'));
  assert.ok(f["build.gradle.kts"]!.includes('id("com.google.gms.google-services") version'));
  assert.equal(f["app/google-services.json"], '{"project_info":{}}');
  const main = Object.entries(f).find(([k]) => k.endsWith("/MainActivity.kt"))![1];
  assert.match(main, /WPush\.install\(\)/);
  assert.match(main, /intent\?\.getStringExtra\("url"\)\?\.let \{ app\.pushOpened\(it\) \}/);
  assert.deepEqual(JSON.parse(f["app/src/main/assets/wren-bundle.json"]!).push, { launch: false, topics: ["news"] });
  assert.deepEqual(lintKotlin(f, ktSigs(KOTLIN_RUNTIME)).slice(0, 6).map((i) => `${i.file}:${i.line} ${i.message}`), []);
  const plain = compileCompose(createProject("Plain", "kotlin")).files;
  assert.ok(!plain["app/src/main/AndroidManifest.xml"]!.includes("WrenPushService") && !plain["app/build.gradle.kts"]!.includes("firebase"));
});
