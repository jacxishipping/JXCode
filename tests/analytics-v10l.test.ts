import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  abResults, addExpVariant, addExperiment, analyticsIssues, createNode, createProject, experimentUses, finishExperiment, pickVariant, setAnalytics, startExperiment,
  trackedEvents, updateExperiment, validateProject, addAction, type Project,
} from "../packages/core/src/index.ts";
import { compileReact } from "../packages/compiler-react/src/index.ts";
import { createRequire } from "node:module";
import { createAnalytics } from "../apps/connect/src/analytics.ts";

/* v1.0l: analytics + A/B tests. Core model + stats, the exported app's runtime + files, the Connect collector. */

// The runtime uses the exported app's extensionless imports: bundle it first.
const esbuild = createRequire("/opt/sd-artifact/node_modules/")("esbuild");
const out = join(mkdtempSync(join(tmpdir(), "wren-rt-")), "analytics.mjs");
await esbuild.build({ entryPoints: [new URL("../packages/compiler-react/runtime/analytics.ts", import.meta.url).pathname], bundle: true, platform: "node", format: "esm", outfile: out, logLevel: "error", nodePaths: ["/opt/sd-artifact/node_modules"], jsx: "automatic" });
const { assign, pickVariant: runtimePick } = await import(out);

function abProject(): { p: Project; id: string } {
  let p = createProject("Kiln Cafe");
  const r = addExperiment(p, "Hero headline");
  p = updateExperiment(r.project, r.id, { goal: { kind: "event", value: "signup" } });
  // A heading for variant B only.
  const h = createNode("element.heading", { props: { text: "Coffee, slower" } });
  h.visibleIf = [{ source: "ab.heroHeadline", op: "is", value: "b" }];
  p = { ...p, pages: p.pages.map((pg, i) => (i === 0 ? { ...pg, root: { ...pg.root, children: [...(pg.root.children ?? []), h] } } : pg)) };
  const a = addAction(p, "Sign up", [{ kind: "track", event: "signup", props: [{ key: "plan", value: "'pro'" }] }]);
  return { p: a.project, id: r.id };
}

test("experiments: keys, variants, weighted + sticky picks, winner", () => {
  const { p, id } = abProject();
  const e = p.analytics!.experiments![0]!;
  assert.equal(e.key, "heroHeadline");
  assert.deepEqual(e.variants.map((v) => [v.key, v.weight]), [["a", 50], ["b", 50]]);
  const three = addExpVariant(p, id).analytics!.experiments![0]!;
  assert.deepEqual(three.variants.map((v) => v.key), ["a", "b", "c"]);
  assert.ok(three.variants.every((v) => v.weight === 33));
  assert.equal(pickVariant(e, 0.9), "a", "drafts show the original");
  const run = { ...e, status: "running" as const, variants: [{ key: "a", name: "A", weight: 20 }, { key: "b", name: "B", weight: 80 }] };
  assert.equal(pickVariant(run, 0.1), "a");
  assert.equal(pickVariant(run, 0.25), "b");
  assert.equal(pickVariant({ ...run, status: "done", winner: "b" }, 0), "b");
  assert.equal(runtimePick(run, 0.25), "b", "exported runtime picks the same way");
  assert.equal(finishExperiment(startExperiment(p, id, 1), id, "b", 2).analytics!.experiments![0]!.winner, "b");
  assert.equal(experimentUses(p, e).length, 1, "the heading reads ab.heroHeadline");
  assert.deepEqual(trackedEvents(p), ["signup"]);
});

test("results: rates, lift, chance to beat the original, leader only with enough data", () => {
  const big = abResults([{ key: "a", visitors: 1000, conversions: 100 }, { key: "b", visitors: 1000, conversions: 150 }]);
  assert.equal(big.variants[1]!.rate, 0.15);
  assert.ok(Math.abs(big.variants[1]!.lift! - 0.5) < 1e-9);
  assert.ok(big.variants[1]!.chanceToBeat! > 0.99);
  assert.equal(big.leader, "b");
  const small = abResults([{ key: "a", visitors: 40, conversions: 4 }, { key: "b", visitors: 40, conversions: 9 }]);
  assert.equal(small.enough, false);
  assert.equal(small.leader, null);
  const tie = abResults([{ key: "a", visitors: 500, conversions: 50 }, { key: "b", visitors: 500, conversions: 51 }]);
  assert.equal(tie.leader, null, "a 1-conversion edge isn't a winner");
  assert.ok(tie.variants[1]!.chanceToBeat! > 0.4 && tie.variants[1]!.chanceToBeat! < 0.65);
  const worse = abResults([{ key: "a", visitors: 1000, conversions: 200 }, { key: "b", visitors: 1000, conversions: 120 }]);
  assert.equal(worse.leader, "a", "the original holds up");
});

test("checks: goal, unused running test, GA4 id, unnamed track step", () => {
  const { p, id } = abProject();
  let q = startExperiment(updateExperiment(p, id, { goal: { kind: "event", value: "" } }), id);
  assert.ok(analyticsIssues(q).some((i) => i.level === "error" && i.message.includes("pick the goal")));
  q = startExperiment(p, id);
  assert.ok(analyticsIssues(q).some((i) => i.message.includes("turn on Wren Analytics")));
  const bare = startExperiment(updateExperiment(p, id, { key: "other" }), id);
  assert.ok(analyticsIssues(bare).some((i) => i.message.includes("no layer shows per variant")));
  assert.ok(analyticsIssues(setAnalytics(p, { ga4: { measurementId: "UA-123" } })).some((i) => i.level === "error"));
  const blank = addAction(p, "x", [{ kind: "track", event: " " }]).project;
  assert.ok(validateProject(blank).some((i) => i.message.includes("name the event")));
});

test("export: analytics runtime starts before render, track step, GA4 + Plausible tags, ab in rules", () => {
  const { p, id } = abProject();
  const q = setAnalytics(startExperiment(p, id), { wren: true, siteId: "st_abcdefghijklmnopqrstu", endpoint: "https://wren.osian.tech", ga4: { measurementId: "G-ABC1234" }, plausible: { domain: "kiln.cafe" } });
  const { files } = compileReact(q, undefined, { today: "2026-11-10" });
  const cfg = files["src/analytics.ts"]!;
  assert.match(cfg, /"site": "st_abcdefghijklmnopqrstu"/);
  assert.match(cfg, /"endpoint": "https:\/\/wren\.osian\.tech"/);
  assert.match(cfg, /"key": "heroHeadline"/);
  assert.match(cfg, /"status": "running"/);
  assert.ok(files["src/runtime/analytics.ts"]!.includes("export function startAnalytics"));
  const main = files["src/main.tsx"]!;
  assert.ok(main.indexOf("startAnalytics(ANALYTICS)") > 0 && main.indexOf("startAnalytics(ANALYTICS)") < main.indexOf("createRoot("), "variants are picked before the first render");
  const actions = Object.entries(files).find(([k]) => k.endsWith("actions.ts") || k.endsWith("actions.tsx"))?.[1] ?? "";
  assert.match(actions, /track\("signup", \{ plan: formula\("'pro'", scope\(\)\) \}\)/);
  assert.match(actions, /import \{ track \} from "\.\.\/runtime\/analytics"/);
  assert.match(actions, /ab: AB/, "formulas can read ab.<key>");
  const html = files["index.html"]!;
  assert.ok(html.includes("gtag/js?id=G-ABC1234") && html.includes("send_page_view: false"), "GA4 loads; the runtime sends page views");
  assert.ok(html.includes('data-domain="kiln.cafe" src="https://plausible.io/js/script.js"'));
  assert.ok(files["src/runtime/logic.tsx"]!.includes("ab: AB"), "Show-when rules read the assignments");
  const page = Object.entries(files).find(([k, v]) => k.startsWith("src/pages/") && v.includes("Coffee, slower"))?.[1] ?? "";
  assert.match(page, /"source":"ab\.heroHeadline"|source: "ab\.heroHeadline"|ab\.heroHeadline/);
  // Nothing analytics-y in a plain project.
  const plain = compileReact(createProject("Plain"), undefined, { today: "2026-11-10" }).files;
  assert.equal(plain["src/analytics.ts"], undefined);
  assert.ok(!plain["src/main.tsx"]!.includes("startAnalytics"));
});

test("runtime: sticky assignment per browser, drafts + winners skip storage", () => {
  const mem = new Map<string, string>();
  (globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
  const e = { key: "hero", status: "running" as const, variants: [{ key: "a", weight: 50 }, { key: "b", weight: 50 }] };
  assert.equal(assign(e, 0.9), "b");
  assert.equal(assign(e, 0.1), "b", "kept for this browser");
  assert.equal(mem.get("wren.ab.hero"), "b");
  assert.equal(assign({ ...e, key: "x", status: "draft" }, 0.9), "a");
  assert.equal(assign({ ...e, key: "y", status: "done", winner: "b" }, 0), "b");
  assert.equal(mem.has("wren.ab.x") || mem.has("wren.ab.y"), false);
  delete (globalThis as { localStorage?: unknown }).localStorage;
});

test("collector: anonymous, owner-only stats, experiment results", async () => {
  let t = Date.parse("2026-11-10T08:00:00Z");
  const an = await createAnalytics({ dir: mkdtempSync(join(tmpdir(), "wren-an-")), now: () => t });
  const { site } = an.ensureSite("u_owner", "proj_kiln", "Kiln Cafe");
  assert.equal(an.ensureSite("u_owner", "proj_kiln", "Kiln").site, site, "one site per project");
  const UA = "Mozilla/5.0 (Windows NT 10.0) Chrome/130", PHONE = "Mozilla/5.0 (iPhone) Mobile Safari";
  const send = (b: Record<string, unknown>, ua = UA) => an.collect(JSON.stringify({ s: site, ...b }), ua);
  // 3 visitors: v1 (a) converts, v2 (b) converts, v3 (b) doesn't.
  assert.ok(send({ k: "pv", n: "/", p: "/", v: "visitor0001", r: "https://www.google.com/search?q=x", ab: { hero: "a" } }));
  assert.ok(send({ k: "ev", n: "signup", p: "/", v: "visitor0001", ab: { hero: "a" }, props: { plan: "pro" } }));
  assert.ok(send({ k: "x", n: "hero", p: "/", v: "visitor0002", ab: { hero: "b" } }, PHONE));
  assert.ok(send({ k: "pv", n: "/menu", p: "/menu", v: "visitor0002", ab: { hero: "b" } }, PHONE));
  assert.ok(send({ k: "ev", n: "signup", p: "/menu", v: "visitor0002", ab: { hero: "b" } }, PHONE));
  t += 86_400_000;
  assert.ok(send({ k: "pv", n: "/", p: "/?utm=1", v: "visitor0003", ab: { hero: "b" } }));
  // Ignored: bots, unknown sites, junk.
  assert.equal(send({ k: "pv", p: "/", v: "visitor0004" }, "Googlebot/2.1"), false);
  assert.equal(an.collect(JSON.stringify({ s: "st_nopenopenopenopenope", k: "pv", p: "/", v: "visitor0005" }), UA), false);
  assert.equal(an.collect("not json", UA), false);
  assert.equal(send({ k: "ev", n: "<script>", p: "/", v: "visitor0006" }), false);
  const s = an.stats("u_owner", site, 7);
  assert.deepEqual(s.totals, { visitors: 3, pageviews: 3, events: 2 });
  assert.equal(s.daily.length, 7);
  assert.deepEqual(s.daily.slice(-2).map((d) => d.visitors), [2, 1]);
  assert.deepEqual(s.pages.map((x) => x.path), ["/", "/menu"], "query strings dropped");
  assert.deepEqual(s.sources, [{ host: "google.com", visitors: 1 }]);
  assert.deepEqual(s.events, [{ name: "signup", count: 2, visitors: 2 }]);
  assert.deepEqual(s.devices.map((d) => d.device).sort(), ["desktop", "phone"]);
  assert.throws(() => an.stats("u_someone_else", site, 7), /No such site/);
  const ab = an.experiment("u_owner", site, "hero", { kind: "event", value: "signup" });
  assert.deepEqual(ab.sort((x, y) => x.key.localeCompare(y.key)), [{ key: "a", visitors: 1, conversions: 1 }, { key: "b", visitors: 2, conversions: 1 }]);
  const byPage = an.experiment("u_owner", site, "hero", { kind: "page", value: "/menu" });
  assert.deepEqual(byPage.find((x) => x.key === "b"), { key: "b", visitors: 2, conversions: 1 });
  assert.equal(an.deleteOwner("u_owner"), 1);
  assert.throws(() => an.stats("u_owner", site, 7), /No such site/);
});
