import { test } from "node:test";
import assert from "node:assert/strict";
import { compileCompose } from "../packages/compiler-compose/src/index.ts";
import { KOTLIN_RUNTIME } from "../packages/compiler-compose/src/runtime-sources.ts";
import { WREN_LOGIC_JS } from "../packages/native-logic/src/bundle.ts";
import { addShopPages } from "../packages/core/src/index.ts";
import { lintKotlin, signatures } from "./kotlin-lint.ts";
import { LEGACY_FIXTURES } from "./fixtures/legacy-templates.ts";
import { TEMPLATES } from "../apps/studio/src/templates.ts";
import { sink } from "./fixtures/rn-sink.ts";
import { membersProject } from "./fixtures/members.ts";
import { parityProject } from "./fixtures/v09b.ts";
import { shopProject } from "./fixtures/v10c.ts";
import { connectProject } from "./fixtures/v10a.ts";

/* v1.1g Kotlin / Compose compiler. No Kotlin toolchain offline: structure checks on every fixture + project shape. */
const sigs = signatures(KOTLIN_RUNTIME);
type P = import("../packages/core/src/types.ts").Project;
const meridian = () => TEMPLATES.find((t) => t.id === "meridian")!.build("Meridian Studio", "kotlin");
const all: [string, () => P][] = [["meridian", meridian], ...Object.entries(LEGACY_FIXTURES).map(([id, f]) => [id, () => f.build(f.name, "kotlin")] as [string, () => P]), ["sink", sink], ["members", membersProject], ["parity", parityProject], ["shop", () => addShopPages(shopProject().project)], ["connect", () => connectProject("https://api.test")]];

test("runtime lints clean and the checker knows our composables", () => {
  for (const n of ["WText", "WButton", "WForm", "WInput", "WBuyBox", "WCart", "WSignIn", "WGate", "WModal", "WCarousel", "WRow"]) assert.ok(sigs[n], n);
  assert.deepEqual(lintKotlin(Object.fromEntries(Object.entries(KOTLIN_RUNTIME).map(([k, v]) => [`app/src/main/java/x/wren/${k}`, v])), sigs), []);
});
test("the checker catches wrong names, missing params, Int-for-Float, bad escapes", () => {
  const bad = `@Composable\nprivate fun n1(row: WRow?) {\n  WText(text = "a \\q", size = 24, colour = Theme.text)\n  WSlider(label = "x")\n  Bogus(1)\n  n9(row)\n}\n`;
  const m = lintKotlin({ "app/src/main/java/a/screens/H.kt": bad }, sigs).map((i) => i.message).join("|");
  for (const x of ["bad escape", "needs a Float", "no parameter colour", "missing name", "unknown name Bogus", "missing composable n9"]) assert.ok(m.includes(x), x);
});
test("every fixture compiles to Compose with no structure issues", () => {
  for (const [id, build] of all) {
    const r = compileCompose(build(), undefined, { apiUrl: "https://site.test" });
    assert.deepEqual(lintKotlin(r.files, sigs).slice(0, 5).map((i) => `${i.file}:${i.line} ${i.message}`), [], id);
    assert.ok(Object.keys(r.files).some((f) => /\/screens\/\w+Screen\.kt$/.test(f)), id);
    assert.equal(r.files["app/src/main/assets/wren-logic.js"], WREN_LOGIC_JS);
  }
});
test("Gradle project: package, opt-ins, QuickJS engine, deep links", () => {
  const r = compileCompose(addShopPages(shopProject().project), undefined, { apiUrl: "https://site.test" });
  const g = r.files["app/build.gradle.kts"]!;
  assert.match(g, /ExperimentalLayoutApi/);
  assert.match(g, /quickjs/i);
  assert.match(r.files["app/src/main/AndroidManifest.xml"]!, /android:scheme=/);
  assert.match(r.packageName, /^app\.wren\.\w+$/);
  const b = JSON.parse(r.files["app/src/main/assets/wren-bundle.json"]!);
  assert.ok(b.store && b.scheme);
  const ci = r.files[".github/workflows/android.yml"]!;
  assert.match(ci, /setup-java@v4[\s\S]*java-version: "17"/);
  assert.match(ci, /gradle-version: "8\.10\.2"/);
  assert.match(ci, /run: gradle assembleDebug/);
  assert.match(ci, /path: app\/build\/outputs\/apk\/debug\/\*\.apk/);
});
test("iOS export carries its own simulator build check", async () => {
  const { compileSwiftUI } = await import("../packages/compiler-swiftui/src/index.ts");
  const r = compileSwiftUI(meridian());
  const ci = r.files[".github/workflows/ios.yml"]!;
  assert.match(ci, /runs-on: macos-15/);
  assert.match(ci, /xcodebuild -project MeridianStudio\.xcodeproj -target MeridianStudio -sdk iphonesimulator .*CODE_SIGNING_ALLOWED=NO build/);
});
