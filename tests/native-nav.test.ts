import { test } from "node:test";
import assert from "node:assert/strict";
import { NAV_ICONS, removeNavItem, appNavOf, appNavPlan, iconInner, setAppNavStyle, setPagePresent, updateAppNav, guessNavIcon, navCandidates } from "../packages/core/src/index.ts";
import { TEMPLATES } from "../apps/studio/src/templates.ts";
import { compileSwiftUI } from "../packages/compiler-swiftui/src/index.ts";
import { SWIFT_RUNTIME } from "../packages/compiler-swiftui/src/runtime-sources.ts";
import { compileCompose } from "../packages/compiler-compose/src/index.ts";
import { KOTLIN_RUNTIME } from "../packages/compiler-compose/src/runtime-sources.ts";
import { lintSwift, signatures as swSigs } from "./swift-lint.ts";
import { lintKotlin, signatures as ktSigs } from "./kotlin-lint.ts";

/* v1.1j: native app navigation (tabs, side menu, sheets, title bars) on iOS + Android, same plan as React Native. */
const meridian = () => TEMPLATES.find((t) => t.id === "meridian")!.build("Meridian", "swift");
const variants = () => {
  const base = meridian();
  const contact = base.pages.find((x) => x.route === "/contact")!.id;
  return {
    stack: base,
    tabs: (() => { const t = setAppNavStyle(base, "tabs"); return setPagePresent(removeNavItem(t, appNavOf(t).items[3]!.id), contact, "sheet"); })(),
    "tabs-header": updateAppNav(setAppNavStyle(base, "tabs"), { header: true }),
    drawer: (() => { const d = setAppNavStyle(base, "drawer"); return setPagePresent(removeNavItem(d, appNavOf(d).items[2]!.id), base.pages.find((x) => x.route === "/studio")!.id, "full"); })(),
    "drawer-header": updateAppNav(setAppNavStyle(base, "drawer"), { header: true }),
  };
};

test("every tab icon is a real icon (website + React Native) and has iOS + Android twins", () => {
  const none = iconInner("definitely-not-an-icon");
  for (const [k, v] of Object.entries(NAV_ICONS)) {
    assert.notEqual(iconInner(k), none, `${k} isn't a Lucide icon`);
    assert.ok(v.sf && /^[a-z0-9.]+$/.test(v.sf), k);
    assert.ok(/^[A-Z][A-Za-z]+$/.test(v.material), k);
  }
  assert.equal(guessNavIcon({ route: "/", name: "Home" }), "house");
  assert.equal(guessNavIcon({ route: "/shop", name: "Shop" }), "shopping-bag");
});

test("plan: tabs fill from main pages (max 5, no sub-pages or sign-in), sheets by route, stack keeps the navbar", () => {
  const p = setAppNavStyle(meridian(), "tabs");
  assert.deepEqual(appNavOf(p).items.map((i) => i.label), ["Home", "Work", "Studio", "Contact"]);
  const plan = appNavPlan(setPagePresent(p, p.pages.find((x) => x.route === "/contact")!.id, "full"));
  assert.equal(plan.style, "tabs");
  assert.deepEqual(plan.present, {}, "a tab can't also be a sheet");
  assert.equal(plan.hideSiteNav, true);
  assert.equal(appNavPlan(meridian()).hideSiteNav, false);
  assert.ok(navCandidates(meridian()).every((pg) => !pg.route.includes(":")));
});

test("iOS: tab bar with one navigation stack per tab, side menu, sheets + covers, title bars; all lint clean", () => {
  for (const [name, p] of Object.entries(variants())) {
    const r = compileSwiftUI(p);
    const appFile = Object.entries(r.files).find(([k]) => /App\/\w+App\.swift$/.test(k))![1];
    const nav = r.files["App/AppNav.swift"]!;
    assert.ok(appFile.includes(".sheet(item: app.sheetPart)") && appFile.includes(".fullScreenCover(item: app.coverPart)"), name);
    if (name.startsWith("tabs")) {
      assert.match(appFile, /TabView\(selection: app\.tabSelection\) \{\n\s+ForEach\(app\.navItems\) \{ item in\n\s+NavigationStack\(path: app\.stack\(item\.route\)\)/);
      assert.match(appFile, /\.tabItem \{ Label\(item\.label, systemImage: item\.sf\) \}/);
      assert.match(nav, /NavItem\(route: "\/", label: "Home", sf: "house", members: false\)/);
      assert.ok(!/WNavbar|WFooter/.test(r.files["App/Screens/HomeScreen.swift"] ?? ""), "site navbar left out");
    }
    if (name === "tabs") assert.match(nav, /present: \["\/contact": "sheet"\]/);
    if (name === "drawer") { assert.match(appFile, /WMenuButton\(floating: true\)/); assert.match(nav, /present: \["\/studio": "full"\]/); }
    if (name === "drawer-header") assert.match(appFile, /ToolbarItem\(placement: \.topBarLeading\) \{ WMenuButton\(\) \}/);
    if (name === "stack") { assert.match(nav, /style: "stack"/); assert.match(nav, /present: \[:\]/); assert.match(appFile, /NavigationStack\(path: \$app\.path\) \{\n\s+Router\.screen\("\/"\)/); }
    const issues = lintSwift(r.files, swSigs(SWIFT_RUNTIME));
    assert.deepEqual(issues.slice(0, 6).map((i) => `${name} ${i.file}:${i.line} ${i.message}`), []);
  }
});

test("Android: Material bottom bar + side menu + sheets + top app bars; extended icons only when used; all lint clean", () => {
  for (const [name, p] of Object.entries(variants())) {
    const r = compileCompose(p);
    const nav = Object.entries(r.files).find(([k]) => k.endsWith("/AppNav.kt"))![1];
    const gradle = r.files["app/build.gradle.kts"]!;
    if (name === "stack") { assert.match(nav, /style = "stack"/); assert.doesNotMatch(gradle, /material-icons-extended/); assert.doesNotMatch(nav, /import androidx\.compose\.material\.icons/); }
    else {
      assert.match(gradle, /material-icons-extended/);
      assert.match(nav, /NavItem\(route = "\/", label = "Home", outlined = Icons\.Outlined\.Home, filled = Icons\.Filled\.Home, members = false\)/);
    }
    if (name === "tabs") assert.match(nav, /present = mapOf\("\/contact" to "sheet"\)/);
    if (name.endsWith("header")) assert.match(nav, /header = true/);
    const issues = lintKotlin(r.files, ktSigs(KOTLIN_RUNTIME));
    assert.deepEqual(issues.slice(0, 6).map((i) => `${name} ${i.file}:${i.line} ${i.message}`), []);
  }
});

test("React Native: tab + side-menu apps type-check", async () => {
  const { compileReactNative } = await import("../packages/compiler-rn/src/index.ts");
  const { writeApp, typecheck } = await import("./rn-shim/write-app.ts");
  const v = variants();
  for (const name of ["tabs", "drawer-header"] as const) {
    const p = { ...v[name], targets: { ...v[name].targets, language: "react-native" as const } };
    const r = compileReactNative(p);
    const dir = `/tmp/wren-rn-navcheck-${name}`;
    writeApp(r.files, dir);
    const t = typecheck(dir);
    assert.ok(t.ok, `${name}: ${t.out.slice(0, 1500)}`);
  }
});
