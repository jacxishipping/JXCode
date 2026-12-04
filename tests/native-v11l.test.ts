import { test } from "node:test";
import assert from "node:assert/strict";
import { appOf, bundleIdFor, bundleIdProblem, createProject, setApp, versionProblem, type Project } from "../packages/core/src/index.ts";
import { compileReactNative } from "../packages/compiler-rn/src/index.ts";
import { compileSwiftUI } from "../packages/compiler-swiftui/src/index.ts";
import { SWIFT_RUNTIME } from "../packages/compiler-swiftui/src/runtime-sources.ts";
import { compileCompose } from "../packages/compiler-compose/src/index.ts";
import { KOTLIN_RUNTIME } from "../packages/compiler-compose/src/runtime-sources.ts";
import { lintSwift, signatures as swSigs } from "./swift-lint.ts";
import { lintKotlin, signatures as ktSigs } from "./kotlin-lint.ts";

/* v1.1l: app icon, launch screen, home-screen name, version + build, bundle id, store builds. */
const branded = (lang: Project["targets"]["language"]): Project => setApp(createProject("Daily Bake", lang), { icon: "asset:logo1", iconBg: "#F4E9D8", iconPad: 10, splash: { background: "#F4E9D8", dark: "#1C1A17", size: 200 }, name: "Bake", version: "2.3.1", build: 42, bundleId: "com.dailybake.app" });

test("core: defaults, checks, bundle ids", () => {
  const p = createProject("Daily Bake", "react-native");
  assert.deepEqual({ v: appOf(p).version, b: appOf(p).build, bg: appOf(p).iconBg }, { v: "1.0.0", b: 1, bg: "#FFFFFF" });
  assert.equal(bundleIdFor(p), "app.wren.dailybake");
  assert.equal(bundleIdFor(branded("swift")), "com.dailybake.app");
  assert.equal(bundleIdFor(setApp(p, { bundleId: "not valid" })), "app.wren.dailybake", "a bad id falls back");
  assert.ok(bundleIdProblem("com.new.app")?.includes("new"));
  assert.equal(bundleIdProblem("com.dailybake.app"), null);
  assert.equal(versionProblem("1.2.3"), null); assert.ok(versionProblem("v1"));
});

test("React Native: app.json icon, adaptive icon, splash plugin, version + build; pictures listed", () => {
  const r = compileReactNative(branded("react-native"));
  const e = JSON.parse(r.files["app.json"]!).expo;
  assert.equal(e.name, "Bake"); assert.equal(e.version, "2.3.1"); assert.equal(e.icon, "./assets/icon.png");
  assert.deepEqual(e.ios, { supportsTablet: true, bundleIdentifier: "com.dailybake.app", buildNumber: "42" });
  assert.equal(e.android.package, "com.dailybake.app"); assert.equal(e.android.versionCode, 42);
  assert.deepEqual(e.android.adaptiveIcon, { foregroundImage: "./assets/adaptive-icon.png", backgroundColor: "#F4E9D8" });
  assert.deepEqual(e.plugins.find((x: unknown) => Array.isArray(x) && x[0] === "expo-splash-screen")[1], { backgroundColor: "#F4E9D8", image: "./assets/splash-icon.png", imageWidth: 200, resizeMode: "contain", dark: { backgroundColor: "#1C1A17", image: "./assets/splash-icon.png" } });
  assert.ok(JSON.parse(r.files["package.json"]!).dependencies["expo-splash-screen"]);
  assert.deepEqual(r.images.map((i) => `${i.path}:${i.size}:${i.kind}`), ["assets/icon.png:1024:icon", "assets/adaptive-icon.png:1024:foreground", "assets/splash-icon.png:1024:splash"]);
  assert.equal(r.images[0]!.bg, "#F4E9D8"); assert.equal(r.images[1]!.bg, undefined, "adaptive foreground stays see-through");
  const plain = compileReactNative(createProject("Plain", "react-native"));
  assert.equal(plain.images.length, 0); assert.equal(JSON.parse(plain.files["app.json"]!).expo.icon, undefined);
});

test("iOS: AppIcon.png, launch screen colour (+ dark) + logo, version/build/name/bundle id in the project; lint-clean", () => {
  const r = compileSwiftUI(branded("swift"));
  const f = r.files;
  assert.match(f["App/Assets.xcassets/AppIcon.appiconset/Contents.json"]!, /"filename": "AppIcon.png"/);
  const bg = JSON.parse(f["App/Assets.xcassets/LaunchBackground.colorset/Contents.json"]!);
  assert.equal(bg.colors.length, 2); assert.equal(bg.colors[1].appearances[0].value, "dark");
  assert.match(f["Info.plist"]!, /<key>UIColorName<\/key>\s*<string>LaunchBackground<\/string>\s*<key>UIImageName<\/key>\s*<string>LaunchLogo<\/string>/);
  const pbx = f[Object.keys(f).find((k) => k.endsWith("project.pbxproj"))!]!;
  for (const x of ["MARKETING_VERSION = 2.3.1;", "CURRENT_PROJECT_VERSION = 42;", "PRODUCT_BUNDLE_IDENTIFIER = com.dailybake.app;", 'INFOPLIST_KEY_CFBundleDisplayName = "Bake";']) assert.ok(pbx.includes(x), x);
  assert.deepEqual(r.images.map((i) => `${i.path.split("/").pop()}:${i.size}`), ["AppIcon.png:1024", "LaunchLogo@1x.png:200", "LaunchLogo@2x.png:400", "LaunchLogo@3x.png:600"]);
  assert.ok(f[".github/workflows/ios.yml"]!.includes("-exportOptionsPlist ExportOptions.plist") && f[".github/workflows/ios.yml"]!.includes("secrets.ASC_KEY_ID"));
  assert.ok(f["ExportOptions.plist"]!.includes("<string>app-store-connect</string>") && f["ExportOptions.plist"]!.includes("<string>upload</string>"));
  assert.ok(f["README.md"]!.includes("version 2.3.1 (build 42)"));
  assert.deepEqual(lintSwift(f, swSigs(SWIFT_RUNTIME)).slice(0, 6).map((i) => `${i.file}:${i.line} ${i.message}`), []);
});

test("Android: launcher PNGs at every density + round + adaptive/themed, splash API, signing + .aab job; lint-clean", () => {
  const r = compileCompose(branded("kotlin"));
  const f = r.files;
  assert.equal(r.packageName, "com.dailybake.app");
  const g = f["app/build.gradle.kts"]!;
  for (const x of ["versionCode = 42", 'versionName = "2.3.1"', 'applicationId = "com.dailybake.app"', 'implementation("androidx.core:core-splashscreen:1.0.1")', 'if (keys.exists()) signingConfig = signingConfigs.getByName("release")']) assert.ok(g.includes(x), x);
  assert.ok(f["app/src/main/res/values/themes.xml"]!.includes('<style name="Theme.Wren.Starting" parent="Theme.SplashScreen">') && f["app/src/main/res/values/themes.xml"]!.includes("@drawable/splash_logo"));
  assert.ok(f["app/src/main/res/values-night/colors.xml"]!.includes("#1C1A17"));
  assert.ok(f["app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml"]!.includes("<monochrome") && f["app/src/main/res/mipmap-anydpi-v26/ic_launcher_round.xml"]);
  assert.equal(f["app/src/main/res/drawable/ic_launcher_foreground.xml"], undefined, "the placeholder vector goes when there's a real icon");
  const man = f["app/src/main/AndroidManifest.xml"]!;
  assert.ok(man.includes('android:roundIcon="@mipmap/ic_launcher_round"') && man.includes('android:theme="@style/Theme.Wren.Starting"'));
  assert.ok(f["app/src/main/res/values/strings.xml"]!.includes(">Bake<"));
  assert.match(Object.entries(f).find(([k]) => k.endsWith("/MainActivity.kt"))![1], /installSplashScreen\(\)\n    super\.onCreate/);
  const ci = f[".github/workflows/android.yml"]!;
  assert.ok(ci.includes("gradle bundleRelease") && ci.includes("secrets.ANDROID_KEYSTORE_BASE64") && ci.includes("release-aab"));
  assert.ok(f[".gitignore"]!.includes("keystore.properties"));
  assert.ok(f["README.md"]!.includes("version 2.3.1 (code 42), package `com.dailybake.app`"));
  assert.equal(r.images.filter((i) => i.kind === "icon").map((i) => i.size).join(","), "48,72,96,144,192");
  assert.equal(r.images.filter((i) => i.kind === "foreground").map((i) => i.size).join(","), "108,162,216,324,432");
  assert.equal(r.images.filter((i) => i.kind === "icon-round").length, 5);
  assert.deepEqual(r.images.filter((i) => i.kind === "splash").map((i) => `${i.path}:${i.size}`), ["app/src/main/res/drawable-xxhdpi/splash_logo.png:864"]);
  assert.deepEqual(lintKotlin(f, ktSigs(KOTLIN_RUNTIME)).slice(0, 6).map((i) => `${i.file}:${i.line} ${i.message}`), []);
  const plain = compileCompose(createProject("Plain", "kotlin")).files;
  assert.ok(plain["app/src/main/res/drawable/ic_launcher_foreground.xml"] && plain["app/src/main/res/values/themes.xml"]!.includes("@mipmap/ic_launcher"));
});
