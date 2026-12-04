import { test } from "node:test";
import assert from "node:assert/strict";
import { compileSwiftUI } from "../packages/compiler-swiftui/src/index.ts";
import { SWIFT_RUNTIME } from "../packages/compiler-swiftui/src/runtime-sources.ts";
import { WREN_LOGIC_JS } from "../packages/native-logic/src/bundle.ts";
import { addShopPages, updateAuth } from "../packages/core/src/index.ts";
import { lintSwift, signatures } from "./swift-lint.ts";
import { LEGACY_FIXTURES } from "./fixtures/legacy-templates.ts";
import { TEMPLATES } from "../apps/studio/src/templates.ts";
import { sink as sinkProject } from "./fixtures/rn-sink.ts";
import { membersProject } from "./fixtures/members.ts";
import { parityProject } from "./fixtures/v09b.ts";
import { shopProject } from "./fixtures/v10c.ts";
import { connectProject } from "./fixtures/v10a.ts";

/* v1.1f SwiftUI compiler. No Swift toolchain offline, so: structure checks (delimiters, known types, our runtime's
   memberwise labels in order) on every fixture, plus the shape of the Xcode project, bundle + router. */
const sigs = signatures(SWIFT_RUNTIME);
const meridian = () => TEMPLATES.find((t) => t.id === "meridian")!.build("Meridian Studio", "swift");
const all: [string, () => import("../packages/core/src/types.ts").Project][] = [
  ["meridian", meridian], ...Object.entries(LEGACY_FIXTURES).map(([id, f]) => [id, () => f.build(f.name, "swift")] as [string, () => import("../packages/core/src/types.ts").Project]),
  ["sink", sinkProject], ["members", membersProject], ["parity", parityProject], ["shop", () => addShopPages(shopProject().project)], ["connect", () => connectProject("https://api.test")],
];

test("runtime signatures parse (the checker knows our structs)", () => {
  for (const n of ["Look", "WText", "WButton", "WImage", "WGrid", "WScreen", "WNavbar", "WHero", "WCounter", "WTabs", "WLink"]) assert.ok(sigs[n], n);
  assert.deepEqual(sigs.WText!.labels.slice(0, 4), ["text", "size", "weight", "family"]);
  assert.equal(sigs.WButton!.trailing, "action");
  assert.equal(lintSwift(Object.fromEntries(Object.entries(SWIFT_RUNTIME).map(([k, v]) => [`App/Wren/${k}`, v])), sigs, false).length, 0);
});

test("every fixture compiles to SwiftUI with no structure issues", () => {
  for (const [id, build] of all) {
    const r = compileSwiftUI(build(), undefined, { apiUrl: "https://site.test" });
    const issues = lintSwift(r.files, sigs);
    assert.deepEqual(issues.slice(0, 5).map((i) => `${i.file}:${i.line} ${i.message}`), [], id);
    assert.ok(Object.keys(r.files).some((f) => f.startsWith("App/Screens/")), id);
  }
});

test("Xcode project: synchronized App folder, iOS 17, bundle id + display name", () => {
  const r = compileSwiftUI(meridian());
  const pbx = r.files["MeridianStudio.xcodeproj/project.pbxproj"]!;
  assert.match(pbx, /objectVersion = 77;/);
  assert.match(pbx, /isa = PBXFileSystemSynchronizedRootGroup;\n\t\t\tpath = App;/);
  assert.match(pbx, /IPHONEOS_DEPLOYMENT_TARGET = 17\.0;/);
  assert.match(pbx, /PRODUCT_BUNDLE_IDENTIFIER = app\.wren\.meridianstudio;/);
  assert.match(pbx, /INFOPLIST_KEY_CFBundleDisplayName = "Meridian Studio";/);
  const ids = [...pbx.matchAll(/\b(A1[0-9A-F]{22})\b/g)].map((m) => m[1]);
  assert.ok(ids.length > 20 && ids.every((x) => x!.length === 24));
  let depth = 0; for (const ch of pbx.replace(/"(?:[^"\\]|\\.)*"/g, "")) { if (ch === "{" || ch === "(") depth++; if (ch === "}" || ch === ")") depth--; assert.ok(depth >= 0); } assert.equal(depth, 0);
  assert.ok(r.files["App/MeridianStudioApp.swift"]!.includes("@main"));
  assert.equal(r.files["App/wren-logic.js"], WREN_LOGIC_JS);
});

test("logic bundle, router + CMS screens, text / rules / actions through the engine", () => {
  const sink = compileSwiftUI(sinkProject(), undefined, { apiUrl: "https://site.test/" });
  const b = JSON.parse(sink.files["App/wren-bundle.json"]!);
  assert.equal(b.apiUrl, "https://site.test");
  assert.ok(Array.isArray(b.state) && Array.isArray(b.actions) && typeof b.data === "object");
  const router = sink.files["App/Router.swift"]!;
  assert.match(router, /path\.hasPrefix\("\/blog\/"\)/);
  const blogItem = Object.entries(sink.files).find(([f, c]) => f.startsWith("App/Screens/") && /var slug: String/.test(c));
  assert.ok(blogItem, "CMS item screen takes its slug");
  assert.match(blogItem![1], /\.list\.first \{ \$0\["slug"\]\.text == slug \}/);
  const swift = Object.entries(sink.files).filter(([f]) => f.startsWith("App/Screens/")).map(([, c]) => c).join("\n");
  assert.match(swift, /app\.run\("[^"]+", row: row\)/);
  assert.match(swift, /if app\.rules\("\[/);
  assert.match(swift, /ForEach\(Array\(app\.formula\("[^"]+", row\)\.list\.enumerated\(\)\), id: \\\.offset\)/);
  const mer = Object.values(compileSwiftUI(meridian()).files).join("\n");
  assert.match(mer, /WText\(text: \["Brands that ", "age well\."\]\.joined\(\), size: \(wide \? \d+ : \d+\)/, "headline: per-size type, inline pieces joined");
  assert.match(mer, /WButton\(label: "Start a project", variant: "primary", size: "lg"\) \{\n\s+app\.run\(/);
});

test("MOBILE.md lists what iOS doesn't draw natively yet", () => {
  const r = compileSwiftUI(parityProject(), undefined, { apiUrl: "https://site.test" });
  assert.match(r.files["MOBILE.md"]!, /^# What iOS shows differently/);
  // v2.6e: React-only code components run in the app's own JS engine now (no website needed).
  assert.ok(Object.values(r.files).join("").includes('WCodeComponent(name: "Counter"'), "code components run natively");
  const m = compileSwiftUI(updateAuth(membersProject(), { backend: "supabase", config: { url: "https://a.supabase.co", anonKey: "k" } }));
  assert.ok(m.notes.length > 0);
});
