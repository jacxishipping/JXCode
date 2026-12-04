import { test } from "node:test";
import assert from "node:assert/strict";
import { compileSwiftUI } from "../packages/compiler-swiftui/src/index.ts";
import { SWIFT_RUNTIME } from "../packages/compiler-swiftui/src/runtime-sources.ts";
import { lintSwift, signatures } from "./swift-lint.ts";
import { TEMPLATES } from "../apps/studio/src/templates.ts";
import { sink as sinkProject } from "./fixtures/rn-sink.ts";
import { createNode } from "../packages/core/src/index.ts";
import type { Node, Project } from "../packages/core/src/types.ts";

/* v1.1f-2 SwiftUI: motion, more form inputs + real form sending, moving widgets, media, modals, screen size. */
const sigs = signatures(SWIFT_RUNTIME);
const code = (files: Record<string, string>) => Object.entries(files).filter(([k]) => k.startsWith("App/Screens/")).map(([, v]) => v).join("\n");

function formProject(): Project {
  const p = TEMPLATES.find((t) => t.id === "blank")!.build("Forms", "swift");
  const page = p.pages[0]!;
  const mk = (type: string, props: Record<string, unknown> = {}, children: Node[] = []): Node => { const n = createNode(type); n.props = { ...n.props, ...props }; n.children = children; return n; };
  const form = mk("layout.form", { name: "Enquiry", submitLabel: "Send it", successText: "Thanks!", endpoint: "https://hooks.test/in", notifyTo: "me@studio.test" }, [
    mk("element.input", { name: "email", label: "Email", required: true, inputType: "email" }),
    mk("element.select", { name: "budget", label: "Budget", options: "Small\nMedium\nLarge", required: true }),
    mk("element.radioGroup", { name: "when", label: "When", options: "Now\nLater" }),
    mk("element.slider", { name: "team", label: "Team size", min: 1, max: 50, value: 5 }),
    mk("element.ratingInput", { name: "stars", label: "Rate us", max: 5 }),
  ]);
  const modal = mk("layout.modal", { dismissable: true }, [mk("element.text", { text: "Hello from a sheet" })]);
  const tw = mk("element.typewriter", { prefix: "We build ", words: "brands\napps\nsites", level: "2" });
  tw.effects = { appear: { preset: "slideUp", duration: 500, delay: 120 } };
  const cd = mk("element.countdown", { to: "2027-01-01", doneText: "Live!" });
  const gal = mk("element.gallery", { images: [{ src: "https://img.test/a.jpg" }, { src: "https://img.test/b.jpg" }], columns: 3 });
  const kids = [tw, cd, form, modal, gal, mk("element.code", { code: "let x = 1" }), mk("element.audio", { src: "https://a.test/s.mp3", title: "Theme" }), mk("element.lottie", { src: "https://l.test/a.lottie" })];
  page.root.children = [...(page.root.children ?? []), ...kids];
  return p;
}

test("motion, inputs, sending forms, widgets + modals compile to native SwiftUI, lint-clean", () => {
  const r = compileSwiftUI(formProject(), undefined, { apiUrl: "https://forms.test" });
  const c = code(r.files);
  assert.match(c, /\.modifier\(Appear\(preset: "slideUp", ms: 500, delay: 120\)\)/);
  assert.match(c, /WTypewriter\(words: \["brands", "apps", "sites"\], prefix: "We build "/);
  assert.match(c, /WCountdown\(to: "2027-01-01", done: "Live!"\)/);
  assert.match(c, /WSelect\(label: "Budget", options: \["Small", "Medium", "Large"\], (placeholder: "[^"]*", )?value: app\.field\("budget"\)\)/);
  assert.match(c, /WRadios\(label: "When"/);
  assert.match(c, /WSlider\(label: "Team size", min: 1, max: 50, step: 1, value: app\.number\("team", 5\)\)/);
  assert.match(c, /WRatingInput\(label: "Rate us", max: 5, value: app\.number\("stars", 0\)\)/);
  assert.match(c, /app\.submit\(form: "[^"]+", name: "Enquiry", required: \[\("email", "Email"\), \("budget", "Budget"\)\], endpoint: "https:\/\/hooks\.test\/in", notify: true\)/);
  assert.match(c, /app\.sending\.contains/);
  assert.match(c, /\.sheet\(isPresented: app\.modal\("[^"]+"\)\)/);
  assert.match(c, /WGallery\(images: \["https:\/\/img\.test\/a\.jpg", "https:\/\/img\.test\/b\.jpg"\], columns: 3/);
  assert.match(c, /WCode\(code: "let x = 1"\)/);
  assert.match(c, /WAudio\(src: "https:\/\/a\.test\/s\.mp3", title: "Theme"\)/);
  assert.match(c, /WWeb\(html: ".*dotlottie-wc/);
  assert.doesNotMatch(c, /WFallback\(what: "(Select|Radio|Slider|Gallery|Code|Audio|Lottie|Modal)/);
  assert.ok(!(r.files["MOBILE.md"] ?? "").includes("Typewriter"), "typewriter no longer listed as a difference");
  assert.equal(JSON.parse(r.files["App/wren-bundle.json"]!).apiUrl, "https://forms.test");
  assert.deepEqual(lintSwift(r.files, sigs), []);
});

test("form emails without a published site are listed, not silently dropped", () => {
  const r = compileSwiftUI(formProject(), undefined, {});
  assert.match(r.files["MOBILE.md"] ?? "", /Form emails \(publish the website first/);
});

test("Meridian on iOS: scroll-in motion is native (no 'Word-by-word' fade note), sink stays lint-clean", () => {
  const r = compileSwiftUI(TEMPLATES.find((t) => t.id === "meridian")!.build("Meridian Studio", "swift"), undefined, { apiUrl: "https://m.test" });
  const c = code(r.files);
  assert.ok((c.match(/\.modifier\(Appear\(/g) ?? []).length >= 10, "Meridian's reveals become Appear modifiers");
  assert.deepEqual(lintSwift(r.files, sigs), []);
  const s = compileSwiftUI(sinkProject(), undefined, { apiUrl: "https://s.test" });
  assert.deepEqual(lintSwift(s.files, sigs), []);
});

test("runtime: engine sends forms through the website + exposes screen size; Appear respects reduced motion", () => {
  const eng = SWIFT_RUNTIME["Engine.swift"]!, more = SWIFT_RUNTIME["More.swift"]!, ui = SWIFT_RUNTIME["UI.swift"]!;
  assert.match(eng, /\/api\/form-email/);
  assert.match(eng, /func submit\(form id: String/);
  assert.match(eng, /func setScreen\(_ s: CGSize\)/);
  assert.match(ui, /app\.setScreen\(g\.size\)/);
  assert.match(more, /accessibilityReduceMotion/);
  assert.match(more, /scrollTransition/);
});

test("store on iOS: buy box + cart blocks are native, the bundle carries the browser-safe catalog", async () => {
  const { shopProject } = await import("./fixtures/v10c.ts");
  const { addShopPages } = await import("../packages/core/src/index.ts");
  const p = addShopPages(shopProject().project);
  const r = compileSwiftUI(p, undefined, { apiUrl: "https://shop.test" });
  const c = code(r.files);
  assert.match(c, /WBuyBox\(product: /);
  assert.doesNotMatch(c, /WFallback\(what: "(Buy box|Cart|Product grid)/);
  const bundle = JSON.parse(r.files["App/wren-bundle.json"]!);
  assert.ok(bundle.store?.catalog?.products?.length > 0, "catalog shipped");
  assert.match(bundle.store.scheme, /^[a-z][a-z0-9+.-]*$/);
  for (const prod of bundle.store.catalog.products) assert.equal(prod.file, undefined, "no digital files in the app");
  assert.deepEqual(lintSwift(r.files, sigs), []);
  const eng = SWIFT_RUNTIME["Engine.swift"]!;
  assert.match(eng, /ASWebAuthenticationSession\(url: u, callbackURLScheme: scheme\)/);
  assert.match(eng, /SHA256\.hash/);
});
