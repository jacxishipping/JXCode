import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { createHash, randomBytes } from "node:crypto";
import { WREN_LOGIC_JS } from "../packages/native-logic/src/bundle.ts";
import { coreRegistry, offlineBundle, offlineOf, setOffline, validateProject } from "../packages/core/src/index.ts";
import { compileReact } from "../packages/compiler-react/src/index.ts";
import { compileReactNative } from "../packages/compiler-rn/src/index.ts";
import { compileSwiftUI } from "../packages/compiler-swiftui/src/index.ts";
import { SWIFT_RUNTIME } from "../packages/compiler-swiftui/src/runtime-sources.ts";
import { compileCompose } from "../packages/compiler-compose/src/index.ts";
import { KOTLIN_RUNTIME } from "../packages/compiler-compose/src/runtime-sources.ts";
import { lintSwift, signatures as swSigs } from "./swift-lint.ts";
import { lintKotlin, signatures as ktSigs } from "./kotlin-lint.ts";
import { offlineProject } from "./fixtures/v11k.ts";

/* v1.1k-2: offline mode: remembered replies for reads + form sends that wait for the connection, on every target. */
test("core: off by default, switch per part, native bundle flags", () => {
  const p = offlineProject("react-native", false);
  assert.deepEqual(offlineOf(p), { cache: false, queue: false });
  assert.equal(offlineBundle(p), undefined);
  assert.deepEqual(offlineBundle(setOffline(p, { cache: true })), { cache: true, queue: false, reads: [] });
  assert.ok(!validateProject(offlineProject(), coreRegistry).some((i) => i.level === "error"));
});

test("engine (iOS + Android): a read remembers its reply and uses it when the network fails; writes never do", async () => {
  let online = true;
  const saved: Record<string, string> = {};
  const host = {
    go() {}, back() {}, toast() {}, openUrl() {}, copy() {}, timer: (_m: number, d: () => void) => Promise.resolve().then(d), changed() {}, modal() {}, log() {},
    save: (k: string, v: string) => { saved[k] = v; }, load: (k: string) => saved[k] ?? null,
    sha256: (t: string) => createHash("sha256").update(t).digest("hex"), random: (n: number) => randomBytes(n).toString("hex"), checkout() {},
    fetch: (_m: string, u: string, _h: string, _b: string | null, done: (s: number, t: string) => void) => (online ? done(200, JSON.stringify({ dish: u.includes("order") ? "" : "Thali" })) : done(0, "")),
  };
  const boot = (p: ReturnType<typeof offlineProject>) => {
    const bundle = { ...(offlineBundle(p) ? { offline: offlineBundle(p) } : {}), state: p.logic.state, actions: p.logic.actions, data: {}, apiUrl: "", open: {}, persistKey: "m:state" };
    const ctx = vm.createContext({ __host: host }); vm.runInContext(WREN_LOGIC_JS, ctx);
    const e = vm.runInContext(`Wren.start(${JSON.stringify(JSON.stringify(bundle))})`, ctx) as { run(id: string): Promise<void>; stateJson(): string };
    return { run: (n: string) => e.run(p.logic.actions.find((a) => a.name === n)!.id), state: () => JSON.parse(e.stateJson()) };
  };
  const a = boot(offlineProject());
  await a.run("Load"); assert.equal(a.state().dish, "Thali");
  assert.ok(Object.keys(saved).some((k) => k === "m:state:reply:GET https://api.test/today?d="), Object.keys(saved).join(","));
  online = false;
  const b = boot(offlineProject());
  await b.run("Load"); assert.equal(b.state().dish, "Thali", "offline: last good reply"); assert.equal(b.state().note, "");
  await b.run("Order"); assert.equal(b.state().note, "order failed", "writes are never faked");
  const c = boot(offlineProject("react-native", false));
  await c.run("Load"); assert.equal(c.state().note, "offline", "offline mode off: If it fails runs");
});

test("website: reads wrap in remembered(), writes don't; the outbox loads with the app", () => {
  const f = compileReact(offlineProject("typescript")).files;
  assert.match(f["src/logic/actions.ts"]!, /^import \{ remembered \} from "\.\.\/runtime\/offline";/m);
  assert.match(f["src/logic/actions.ts"]!, /await remembered\("GET " \+ fill\("https:\/\/api\.test\/today\?d=\{state\.note\}", scope\(\)\), \(\) => request\("GET"/);
  assert.doesNotMatch(f["src/logic/actions.ts"]!, /remembered\([^)]*\(\) => request\("POST"/);
  assert.match(f["src/main.tsx"]!, /import "\.\/runtime\/offline";/);
  assert.ok(f["src/runtime/offline.ts"]!.includes("__wrenOutbox = keep"));
  assert.ok(f["src/runtime/forms.tsx"]!.includes("sendOrKeep"));
  const off = compileReact(offlineProject("typescript", false)).files;
  assert.equal(off["src/runtime/offline.ts"], undefined);
  assert.doesNotMatch(off["src/logic/actions.ts"]!, /remembered/);
});

test("React Native: AsyncStorage outbox + remembered replies, loaded by the layout; type-checks", async () => {
  const r = compileReactNative(offlineProject());
  assert.ok(r.files["src/runtime/offline.ts"]!.includes('from "@react-native-async-storage/async-storage"'));
  assert.ok(JSON.parse(r.files["package.json"]!).dependencies["@react-native-async-storage/async-storage"]);
  assert.match(r.files["app/_layout.tsx"]!, /import "\.\.\/src\/runtime\/offline";/);
  const { writeApp, typecheck } = await import("./rn-shim/write-app.ts");
  writeApp(r.files, "/tmp/wren-rn-offline");
  const t = typecheck("/tmp/wren-rn-offline");
  assert.ok(t.ok, t.out.slice(0, 1500));
});

test("iOS + Android: bundles carry the offline flags; outbox code lint-clean", () => {
  const ios = compileSwiftUI(offlineProject("swift"));
  assert.deepEqual(JSON.parse(ios.files["App/wren-bundle.json"]!).offline, { cache: true, queue: true, reads: [] });
  assert.ok(ios.files["App/Wren/Engine.swift"]!.includes("func flushOutbox()"));
  assert.deepEqual(lintSwift(ios.files, swSigs(SWIFT_RUNTIME)).slice(0, 6).map((i) => `${i.file}:${i.line} ${i.message}`), []);
  const and = compileCompose(offlineProject("kotlin"));
  assert.deepEqual(JSON.parse(and.files["app/src/main/assets/wren-bundle.json"]!).offline, { cache: true, queue: true, reads: [] });
  assert.ok(Object.entries(and.files).find(([k]) => k.endsWith("/wren/Engine.kt"))![1].includes("fun flushOutbox()"));
  assert.deepEqual(lintKotlin(and.files, ktSigs(KOTLIN_RUNTIME)).slice(0, 6).map((i) => `${i.file}:${i.line} ${i.message}`), []);
  assert.equal(JSON.parse(compileSwiftUI(offlineProject("swift", false)).files["App/wren-bundle.json"]!).offline, undefined);
});
