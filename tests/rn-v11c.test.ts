// v1.1c React Native compiler: Expo app files, routes, styles per screen size, fonts, logic parity, fallbacks, and a
// strict type-check of the generated app against React Native stubs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { compileReactNative, mobileSteps, routeFile } from "../packages/compiler-rn/src/index.ts";
import { TEMPLATES } from "../apps/studio/src/templates.ts";
import { sink } from "./fixtures/rn-sink.ts";
import { typecheck, writeApp } from "./rn-shim/write-app.ts";

test("routes become expo-router files", () => {
  const all = ["/", "/about", "/blog", "/blog/:slug", "/shop/item"];
  assert.equal(routeFile("/", all), "app/index.tsx");
  assert.equal(routeFile("/about", all), "app/about.tsx");
  assert.equal(routeFile("/blog", all), "app/blog/index.tsx");
  assert.equal(routeFile("/blog/:slug", all), "app/blog/[slug].tsx");
  assert.equal(routeFile("/shop/item", all), "app/shop/item.tsx");
});

test("kitchen sink compiles to a complete Expo app", () => {
  const r = compileReactNative(sink());
  const f = r.files;
  for (const k of ["app/_layout.tsx", "app/index.tsx", "app/about.tsx", "app/blog/index.tsx", "app/blog/[slug].tsx", "app/+not-found.tsx", "src/theme.ts", "src/runtime/ui.tsx", "src/runtime/store.tsx", "src/logic/actions.ts", "src/data/posts.ts", "package.json", "app.json", "eas.json", "README.md", "MOBILE.md"]) assert.ok(f[k], `missing ${k}`);
  const pkg = JSON.parse(f["package.json"]!);
  assert.equal(pkg.main, "expo-router/entry");
  for (const d of ["expo", "expo-router", "react-native", "expo-video", "expo-audio", "react-native-webview", "lottie-react-native", "@react-native-async-storage/async-storage", "expo-clipboard"]) assert.ok(pkg.dependencies[d], `dep ${d}`);
  const app = JSON.parse(f["app.json"]!);
  assert.match(app.expo.ios.bundleIdentifier, /^app\.wren\./);
  assert.ok(app.expo.plugins.includes("expo-router"));
  // No web APIs leak into the phone app.
  for (const [k, v] of Object.entries(f)) if (/\.(tsx?|ts)$/.test(k)) assert.doesNotMatch(v, /\bdocument\.|\bwindow\.|localStorage|sessionStorage|navigator\.clipboard/, k);
});

test("styles: phone vs tablet, CSS math, tokens resolved", () => {
  const home = compileReactNative(sink()).files["app/index.tsx"]!;
  assert.match(home, /const wide = w >= 768;/);
  assert.match(home, /fontSize: Math\.round\(Math\.min\(/); // clamp(16px, 4vw, 30px) on tablets
  assert.match(home, /wide \? \{[^}]*flexDirection: "row"[^}]*\} : \{[^}]*flexDirection: "column"/); // the row stacks on phones
  assert.match(home, /width: Math\.round\(w \* 0\.5\)/); // 50vw
  assert.match(home, /boxShadow: "0 /); // shadow.md resolved
  assert.match(home, /<Grid columns=\{2\} auto/);
});

test("logic: same actions as the website, phone-safe", () => {
  const r = compileReactNative(sink());
  const a = r.files["src/logic/actions.ts"]!;
  assert.match(a, /openUrl\("https:\/\/wren\.app"\)/);
  assert.match(a, /Clipboard\.setStringAsync\("hi"\)/);
  assert.match(a, /scrollToTarget\("top"\)/);
  assert.match(r.files["src/runtime/store.tsx"]!, /AsyncStorage\.multiGet/);
  assert.match(r.files["src/runtime/logic.tsx"]!, /export function useTriggers/);
  assert.match(r.files["app/index.tsx"]!, /useTriggers\(\[/);
  assert.match(r.files["app/blog/[slug].tsx"]!, /useLocalSearchParams<\{ slug: string \}>/);
});

test("steps phones can't run yet become messages + notes", () => {
  const seen: string[] = [];
  const out = mobileSteps([
    { kind: "playAnimation", target: "x", animation: "y" },
    { kind: "apiRequest", method: "GET", url: "", connection: "c1", endpoint: "e1" },
    { kind: "if", rules: [], then: [{ kind: "checkout" } as never], else: [{ kind: "signIn" }] },
    { kind: "apiRequest", method: "GET", url: "https://api.example/x" },
  ] as never, (w) => seen.push(w));
  assert.equal(out.length, 3);
  assert.equal(out[0]!.kind, "apiRequest"); // saved requests now run through the website's server
  const branch = out[1] as { then: { kind: string }[]; else: { kind: string; message?: string }[] };
  assert.equal(branch.then[0]!.kind, "checkout");
  assert.equal(branch.else[0]!.kind, "signIn"); // sign-in runs on phones since v1.1e
  assert.equal(out[2]!.kind, "apiRequest");
  assert.ok(seen.some((w) => /Play animation/.test(w)));
  assert.doesNotMatch(compileReactNative(sink()).files["MOBILE.md"]!, /File upload|Signature|Language switcher/); // native since v1.1h
});

test("meridian: fonts, split-word headline, SVG", () => {
  const r = compileReactNative(TEMPLATES.find((t) => t.id === "meridian")!.build("Studio", "react-native"));
  assert.match(r.files["src/fonts.ts"]!, /from "@expo-google-fonts\/eb-garamond"/);
  assert.match(r.files["src/theme.ts"]!, /"EB Garamond": \{/);
  const home = r.files["app/index.tsx"]!;
  assert.match(home, /<Words role="header" style=\{\[TX\.h1, s\.n\d+\]\} lh=\{0\.95\} split="words"[^\n]*parts=\{\[\{ text: String\("Brands that "\), delay: 80, stagger: 55 \}, \{ text: String\("age well\."\), style: s\.n\d+/);
  assert.match(home, /letterSpacing: Math.round\(-0.055 \* \(/); // his wordmark: em tracking follows the font size
  assert.ok(!r.notes.some((n) => /HTML layers/.test(n.what)));
});

test("generated apps type-check against React Native", () => {
  for (const [name, p] of [["sink", sink()], ["meridian", TEMPLATES.find((t) => t.id === "meridian")!.build("Studio", "react-native")]] as const) {
    const dir = `/tmp/wren-rn-check-${name}`;
    writeApp(compileReactNative(p).files, dir);
    const t = typecheck(dir);
    assert.ok(t.ok, `${name}: ${t.out.slice(0, 1500)}`);
  }
});
