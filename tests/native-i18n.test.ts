import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { createNode, insertNode } from "../packages/core/src/index.ts";
import { WREN_LOGIC_JS } from "../packages/native-logic/src/bundle.ts";
import { compileCompose } from "../packages/compiler-compose/src/index.ts";
import { KOTLIN_RUNTIME } from "../packages/compiler-compose/src/runtime-sources.ts";
import { compileSwiftUI } from "../packages/compiler-swiftui/src/index.ts";
import { SWIFT_RUNTIME } from "../packages/compiler-swiftui/src/runtime-sources.ts";
import { lintKotlin, signatures as ktSigs } from "./kotlin-lint.ts";
import { lintSwift, signatures as swSigs } from "./swift-lint.ts";
import { atlasProject } from "./fixtures/v08b.ts";

/* v1.1h: languages in native apps. Screens compiled per language, the engine picks one (saved / phone / default). */
const atlas = () => {
  const p = atlasProject();
  const home = p.pages.find((x) => x.route === "/")!;
  return insertNode(p, home.root.id, createNode("element.localeSwitcher", { id: "lang", props: { variant: "dropdown" } }));
};
const file = (files: Record<string, string>, re: RegExp) => Object.entries(files).find(([k]) => re.test(k))![1];

test("Android: one body per language, picked by the app's locale; switcher + translated CMS rows in the bundle", () => {
  const r = compileCompose(atlas());
  const home = file(r.files, /screens\/HomeScreen\.kt$/);
  assert.match(home, /when \(LocalApp\.current\.locale\) \{\n    "fr" -> HomeBodyFr\(row\)\n    "ar" -> HomeBodyAr\(row\)\n    else -> HomeBodyEn\(row\)/);
  assert.ok(home.includes('"Le design sans limites"') && home.includes('"تصميم بلا حدود"'));
  assert.ok(home.includes("WLocaleSwitcher(variant = \"dropdown\")"));
  assert.deepEqual(lintKotlin(r.files, ktSigs(KOTLIN_RUNTIME)).slice(0, 5).map((i) => `${i.file}:${i.line} ${i.message}`), []);
  const b = JSON.parse(r.files["app/src/main/assets/wren-bundle.json"]!);
  assert.deepEqual(b.i18n.locales.map((l: { code: string; dir: string }) => `${l.code}:${l.dir}`), ["en:ltr", "fr:ltr", "ar:rtl"]);
  assert.ok(JSON.stringify(b.i18n.data.fr).includes("Bonjour le monde"));
  assert.ok(!JSON.stringify(b.data).includes("Bonjour le monde") || JSON.stringify(b.data).includes("@fr"), "default rows stay in the main language");
});

test("iOS: same per-language bodies with a switch on app.locale, RTL from the locale, lints clean", () => {
  const r = compileSwiftUI(atlas());
  const home = file(r.files, /Screens\/HomeScreen\.swift$/);
  assert.match(home, /switch app\.locale \{\n    case "fr": HomeBodyFr\(row: row\)\n    case "ar": HomeBodyAr\(row: row\)\n    default: HomeBodyEn\(row: row\)/);
  assert.ok(home.includes('"Le design sans limites"'));
  assert.ok(home.includes('WLocaleSwitcher(variant: "dropdown")'));
  assert.match(file(r.files, /App\.swift$/), /layoutDirection, app\.localeDir == "rtl"/);
  assert.deepEqual(lintSwift(r.files, swSigs(SWIFT_RUNTIME)).slice(0, 5).map((i) => `${i.file}:${i.line} ${i.message}`), []);
  const b = JSON.parse(r.files["App/wren-bundle.json"]!);
  assert.equal(b.i18n.locales.length, 3);
});

test("one language: no dispatch, no i18n in the bundle", () => {
  const p = atlasProject(); const one = { ...p, i18n: undefined };
  const r = compileCompose(one as typeof p);
  assert.ok(!file(r.files, /screens\/HomeScreen\.kt$/).includes("LocalApp.current.locale"));
  assert.equal(JSON.parse(r.files["app/src/main/assets/wren-bundle.json"]!).i18n, undefined);
});

test("engine: phone language on first launch, saved pick wins after, translated rows follow the language", () => {
  const r = compileCompose(atlas());
  const bundle = r.files["app/src/main/assets/wren-bundle.json"]!;
  const saved: Record<string, string> = {};
  const boot = () => {
    let changed = 0;
    const host = { go() {}, back() {}, toast() {}, openUrl() {}, copy() {}, fetch() {}, timer() {}, save: (k: string, v: string) => { saved[k] = v; }, load: (k: string) => saved[k] ?? null, changed: () => { changed++; }, modal() {}, log() {}, sha256: () => "", checkout() {}, random: () => "00" };
    const ctx = vm.createContext({ __host: host });
    vm.runInContext(WREN_LOGIC_JS, ctx);
    const e = vm.runInContext(`Wren.start(${JSON.stringify(bundle)})`, ctx) as { localeJson(): string; setLocale(c: string): void; initLocale(d: string): void; formula(s: string): string };
    return { e, loc: () => JSON.parse(e.localeJson()) as { code: string; dir: string; locales: unknown[] }, changed: () => changed };
  };
  const posts = JSON.parse(bundle).i18n.data.fr;
  const postsId = Object.keys(posts).find((k) => JSON.stringify(posts[k]).includes("Bonjour"))!;
  const a = boot();
  assert.equal(a.loc().code, "en");
  a.e.initLocale("fr-FR");
  assert.equal(a.loc().code, "fr", "follows the phone (base language)");
  const titleOf = (eng: typeof a.e) => { const row = (JSON.parse(eng.formula(`data.${postsId}`)) as Record<string, unknown>[]).find((x) => x.id === "p1")!; return Object.entries(row).filter(([k]) => !k.includes("@")).map(([, v]) => v); };
  assert.ok(titleOf(a.e).includes("Bonjour le monde"), "formulas read the French rows");
  assert.ok(a.e.formula("locale").includes("fr"));
  a.e.setLocale("ar");
  assert.deepEqual([a.loc().code, a.loc().dir], ["ar", "rtl"]);
  a.e.setLocale("xx");
  assert.equal(a.loc().code, "ar", "unknown codes are ignored");
  const b2 = boot();
  b2.e.initLocale("fr");
  assert.equal(b2.loc().code, "ar", "a saved pick beats the phone's language");
  assert.ok(titleOf(b2.e).includes("Hello, Wörld!") && !titleOf(b2.e).includes("Bonjour le monde"), "Arabic has no title translation: main language");
});

test("React Native: per-language screens + forms with files and signature type-check", async () => {
  const { compileReactNative } = await import("../packages/compiler-rn/src/index.ts");
  const { writeApp, typecheck } = await import("./rn-shim/write-app.ts");
  const { nativeFormsProject } = await import("./fixtures/v11h-forms.ts");
  for (const [name, p] of [["atlas", atlas()], ["forms", nativeFormsProject()]] as const) {
    const r = compileReactNative(p);
    if (name === "atlas") {
      assert.match(r.files["app/index.tsx"]!, /const \{ locale \} = useLocale\(\);\n  if \(locale === "fr"\) return <InFr \/>;/);
      assert.ok(r.files["src/screens/fr/index.tsx"]!.includes("Le design sans limites"));
      assert.ok(r.files["src/data/fr/posts.ts"]);
      assert.match(r.files["app/_layout.tsx"]!, /<LocaleProvider>/);
      assert.ok(JSON.parse(r.files["package.json"]!).dependencies["@react-native-async-storage/async-storage"]);
    } else {
      assert.ok(JSON.parse(r.files["package.json"]!).dependencies["expo-document-picker"]);
      assert.match(r.files["app/index.tsx"]!, /<FileField name="docs"[^>]*accept="image\/\*,\.pdf"[^>]*maxMb=\{5\} required/);
    }
    const dir = `/tmp/wren-rn-check-${name}`;
    writeApp(r.files, dir);
    const t = typecheck(dir);
    assert.ok(t.ok, `${name}: ${t.out.slice(0, 1500)}`);
  }
});
