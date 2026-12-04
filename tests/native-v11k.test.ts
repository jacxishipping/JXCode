import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { createHash, randomBytes } from "node:crypto";
import { WREN_LOGIC_JS } from "../packages/native-logic/src/bundle.ts";
import { coreRegistry, deviceUse, permissionText, permissionsNeeded, setPermissionText, validateProject } from "../packages/core/src/index.ts";
import { compileReact } from "../packages/compiler-react/src/index.ts";
import { compileReactNative } from "../packages/compiler-rn/src/index.ts";
import { compileSwiftUI } from "../packages/compiler-swiftui/src/index.ts";
import { SWIFT_RUNTIME } from "../packages/compiler-swiftui/src/runtime-sources.ts";
import { compileCompose } from "../packages/compiler-compose/src/index.ts";
import { KOTLIN_RUNTIME } from "../packages/compiler-compose/src/runtime-sources.ts";
import { lintSwift, signatures as swSigs } from "./swift-lint.ts";
import { lintKotlin, signatures as ktSigs } from "./kotlin-lint.ts";
import { deviceProject } from "./fixtures/v11k.ts";

/* v1.1k: device features (photo, location, haptics, Face ID, notifications, share) as steps on every target. */
function boot(p: ReturnType<typeof deviceProject>, extra: Record<string, unknown>) {
  const toasts: string[] = [], copied: string[] = [], calls: string[] = [];
  const host = {
    go() {}, back() {}, toast: (m: string) => toasts.push(m), openUrl() {}, copy: (t: string) => copied.push(t),
    fetch: (_m: string, _u: string, _h: string, _b: string | null, done: (s: number, t: string) => void) => done(404, ""),
    timer: (_ms: number, done: () => void) => Promise.resolve().then(done), save() {}, load: () => null, changed() {}, modal() {}, log() {},
    sha256: (t: string) => createHash("sha256").update(t).digest("hex"), random: (n: number) => randomBytes(n).toString("hex"), checkout() {},
    ...extra,
  };
  const bundle = { state: p.logic.state.map((v) => ({ key: v.key, type: v.type, initial: v.initial, ...(v.fields ? { fields: v.fields } : {}) })), actions: p.logic.actions, data: {}, apiUrl: "", open: {}, persistKey: "d:state" };
  const ctx = vm.createContext({ __host: host });
  vm.runInContext(WREN_LOGIC_JS, ctx);
  const e = vm.runInContext(`Wren.start(${JSON.stringify(JSON.stringify(bundle))})`, ctx) as { run(id: string): Promise<void>; stateJson(): string };
  const id = (name: string) => p.logic.actions.find((a) => a.name === name)!.id;
  return { run: (n: string) => e.run(id(n)), state: () => JSON.parse(e.stateJson()), toasts, copied, calls };
}

test("core: which features + permissions an app needs, your own prompt words, validation", () => {
  const p = deviceProject();
  assert.deepEqual(deviceUse(p), { camera: true, library: true, location: true, haptics: true, biometric: true, notifications: true, share: true });
  assert.deepEqual(permissionsNeeded(p), ["camera", "photos", "location", "faceId", "notifications"]);
  assert.match(permissionText(p, "location"), /^Field Notes uses your location/);
  assert.equal(permissionText(setPermissionText(p, "camera", "Snap your field notes."), "camera"), "Snap your field notes.");
  assert.deepEqual(permissionsNeeded(deviceProject("react-native", ["haptic", "share"])), []);
  const bad = { ...p, logic: { ...p.logic, actions: [{ id: "x", name: "X", steps: [{ kind: "takePhoto" as const, key: "place" }, { kind: "share" as const }] }] } };
  const errs = validateProject(bad, coreRegistry).filter((i) => i.level === "error").map((i) => i.message);
  assert.ok(errs.some((m) => /needs to be a text variable/.test(m)) && errs.some((m) => /Share needs text or a link/.test(m)), errs.join(" | "));
});

test("engine (iOS + Android): photo, location, Face ID, notification, share, haptic through the phone; failures + fallbacks", async () => {
  const seen: string[] = [];
  const ok = boot(deviceProject(), {
    camera: (src: string, done: (e: string, u: string) => void) => { seen.push(`camera:${src}`); done("", src === "camera" ? "file:///cache/photo-1.jpg" : ""); },
    location: (done: (e: string, j: string) => void) => done("", JSON.stringify({ lat: 23.03, lng: 72.58, accuracy: 12.6 })),
    haptic: (s: string) => seen.push(`haptic:${s}`),
    biometric: (reason: string, done: (v: boolean) => void) => { seen.push(`bio:${reason}`); done(true); },
    notify: (t: string, b: string, d: number, done: (e: string) => void) => { seen.push(`notify:${t}|${b}|${d}`); done(""); },
    share: (j: string, done: (r: string) => void) => { seen.push(`share:${j}`); done("shared"); },
  });
  await ok.run("Snap"); assert.equal(ok.state().photo, "file:///cache/photo-1.jpg"); assert.equal(ok.state().status, "snapped");
  await ok.run("Pick"); assert.equal(ok.state().photo, "file:///cache/photo-1.jpg", "cancelled pick keeps the old photo");
  await ok.run("Where"); assert.deepEqual(ok.state().place, { lat: 23.03, lng: 72.58, accuracy: 13 }); await ok.run("Say where"); assert.equal(ok.state().status, "at 23.03");
  await ok.run("Unlock"); assert.equal(ok.state().status, "unlocked");
  await ok.run("Remind"); await ok.run("Share"); await ok.run("Buzz");
  assert.deepEqual(seen, ["camera:camera", "camera:library", "bio:Unlock your notes", "notify:Field Notes|Check unlocked|60", `share:${JSON.stringify({ text: "My spot", url: "https://notes.test/p/1" })}`, "haptic:success"]);

  const bad = boot(deviceProject(), {
    camera: (_s: string, done: (e: string, u: string) => void) => done("Camera access is off. Turn it on in Settings.", ""),
    location: (done: (e: string, j: string) => void) => done("Location is off for this app.", ""),
    biometric: (_r: string, done: (v: boolean) => void) => done(false),
  });
  await bad.run("Snap"); assert.equal(bad.state().status, "photo failed", "If it fails steps run");
  await bad.run("Where"); assert.equal(bad.state().status, "no location");
  await bad.run("Unlock"); assert.equal(bad.state().status, "locked");
  await bad.run("Pick"); assert.deepEqual(bad.toasts, ["Camera access is off. Turn it on in Settings."], "no If-it-fails: a toast says why");
  await bad.run("Share"); assert.deepEqual(bad.copied, ["My spot https://notes.test/p/1"], "no share sheet: copy the link");
  await bad.run("Remind"); assert.match(bad.toasts.at(-1)!, /newer version/);
});

test("website: actions call runtime/device, which ships only when used", () => {
  const files = compileReact(deviceProject("typescript")).files;
  assert.match(files["src/logic/actions.ts"]!, /^import \{ biometric, getLocation, haptic, sendNotification, share, takePhoto \} from "\.\.\/runtime\/device";/m);
  assert.match(files["src/logic/actions.ts"]!, /const photo = await takePhoto\("camera"\);\n\s+if \(photo\) update/);
  assert.match(files["src/logic/actions.ts"]!, /if \(await biometric\("Unlock your notes"\)\) \{/);
  assert.match(files["src/logic/actions.ts"]!, /await sendNotification\("Field Notes", fill\("Check \{state\.status\}", scope\(\)\), 60\)/);
  assert.ok(files["src/runtime/device.ts"]!.includes("navigator.geolocation.getCurrentPosition"));
  const plain = compileReact(deviceProject("typescript", [])).files;
  assert.equal(plain["src/runtime/device.ts"], undefined);
});

test("React Native: Expo libraries + permission prompts only for what's used; type-checks", async () => {
  const r = compileReactNative(setPermissionText(deviceProject(), "location", "Pin your notes to where you are."));
  const dev = r.files["src/runtime/device.ts"]!;
  for (const lib of ["expo-image-picker", "expo-location", "expo-haptics", "expo-local-authentication", "expo-notifications"]) {
    assert.ok(dev.includes(`from "${lib}"`), lib);
    assert.ok(JSON.parse(r.files["package.json"]!).dependencies[lib], lib);
  }
  const app = JSON.parse(r.files["app.json"]!).expo;
  assert.deepEqual(app.plugins.find((x: unknown) => Array.isArray(x) && x[0] === "expo-location"), ["expo-location", { locationWhenInUsePermission: "Pin your notes to where you are." }]);
  assert.ok(app.plugins.some((x: unknown) => Array.isArray(x) && x[0] === "expo-image-picker" && /camera/.test(x[1].cameraPermission)));
  const small = compileReactNative(deviceProject("react-native", ["haptic", "share"]));
  assert.ok(!small.files["src/runtime/device.ts"]!.includes("expo-location") && !JSON.parse(small.files["package.json"]!).dependencies["expo-location"]);
  const { writeApp, typecheck } = await import("./rn-shim/write-app.ts");
  writeApp(r.files, "/tmp/wren-rn-device");
  const t = typecheck("/tmp/wren-rn-device");
  assert.ok(t.ok, t.out.slice(0, 1500));
});

test("iOS: Device.swift with only the used features, Info.plist purpose strings, lint clean", () => {
  const r = compileSwiftUI(deviceProject("swift"));
  const dev = r.files["App/Wren/Device.swift"]!;
  for (const x of ["import CoreLocation", "import LocalAuthentication", "import PhotosUI", "import UserNotifications", "UIActivityViewController", "UINotificationFeedbackGenerator"]) assert.ok(dev.includes(x), x);
  const pbx = Object.entries(r.files).find(([k]) => k.endsWith("project.pbxproj"))![1];
  for (const k of ["NSCameraUsageDescription", "NSPhotoLibraryUsageDescription", "NSLocationWhenInUseUsageDescription", "NSFaceIDUsageDescription"]) assert.match(pbx, new RegExp(`INFOPLIST_KEY_${k} = "Field Notes`), k);
  assert.match(Object.entries(r.files).find(([k]) => /App\/\w+App\.swift$/.test(k))![1], /init\(\) \{ WDevice\.install\(\) \}/);
  assert.deepEqual(lintSwift(r.files, swSigs(SWIFT_RUNTIME)).slice(0, 6).map((i) => `${i.file}:${i.line} ${i.message}`), []);
  const small = compileSwiftUI(deviceProject("swift", ["haptic"]));
  assert.ok(!small.files["App/Wren/Device.swift"]!.includes("CoreLocation"));
  assert.doesNotMatch(Object.entries(small.files).find(([k]) => k.endsWith("project.pbxproj"))![1], /UsageDescription/);
  assert.deepEqual(lintSwift(small.files, swSigs(SWIFT_RUNTIME)).slice(0, 6).map((i) => `${i.file}:${i.line} ${i.message}`), []);
});

test("Android: Device.kt with only the used features, manifest permissions, photo provider + notification receiver, lint clean", () => {
  const r = compileCompose(deviceProject("kotlin"));
  const dev = Object.entries(r.files).find(([k]) => k.endsWith("/wren/Device.kt"))![1];
  for (const x of ["ActivityResultContracts.TakePicture()", "LocationManager", "BiometricPrompt", "class WrenNotifyReceiver", "Intent.ACTION_SEND", "VibrationEffect"]) assert.ok(dev.includes(x), x);
  const man = r.files["app/src/main/AndroidManifest.xml"]!;
  for (const x of ["ACCESS_FINE_LOCATION", "VIBRATE", "USE_BIOMETRIC", "POST_NOTIFICATIONS"]) assert.ok(man.includes(`android.permission.${x}`), x);
  assert.match(man, /<provider\s+android:name="androidx\.core\.content\.FileProvider"\s+android:authorities="[\w.]+\.photos"/);
  assert.match(man, /<receiver android:name="\.WrenNotifyReceiver" android:exported="false" \/>/);
  assert.ok(r.files["app/src/main/res/xml/wren_photos.xml"]);
  assert.match(Object.entries(r.files).find(([k]) => k.endsWith("MainActivity.kt"))![1], /WDevice\.install\(\)/);
  assert.deepEqual(lintKotlin(r.files, ktSigs(KOTLIN_RUNTIME)).slice(0, 6).map((i) => `${i.file}:${i.line} ${i.message}`), []);
  const small = compileCompose(deviceProject("kotlin", ["share"]));
  assert.doesNotMatch(small.files["app/src/main/AndroidManifest.xml"]!, /ACCESS_FINE_LOCATION|provider/);
});
