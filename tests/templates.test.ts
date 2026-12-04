import { test } from "node:test";
import assert from "node:assert/strict";
import { motionIssues, seoIssues, validateProject, type Node } from "../packages/core/src/index.ts";
import { compileReact } from "../packages/compiler-react/src/index.ts";
import { TEMPLATES } from "../apps/studio/src/templates.ts";
import { THEME_PRESETS } from "../apps/studio/src/themes.ts";

const all = (n: Node): Node[] => [n, ...(n.children ?? []).flatMap(all)];

test("gallery: Blank + Meridian Studio only", () => {
  assert.deepEqual(TEMPLATES.map((t) => t.id), ["blank", "meridian"]);
});

test("Meridian Studio: valid, 4 wired pages, Editorial theme, compiles to React", () => {
  const p = TEMPLATES.find((t) => t.id === "meridian")!.build("Meridian Studio", "typescript");
  assert.deepEqual(p.pages.map((x) => x.route), ["/", "/work", "/studio", "/contact"]);
  assert.deepEqual(validateProject(p), []);
  assert.deepEqual(motionIssues(p), []);
  assert.equal(seoIssues(p).filter((i) => i.level === "error").length, 0);
  assert.equal(p.theme.colors.primary, THEME_PRESETS.find((t) => t.id === "theme_editorial")!.colors.primary);
  for (const pg of p.pages) assert.ok(pg.meta?.title && pg.meta.description, `${pg.route} has SEO`);
  // every button action points at a real action
  const ids = new Set(p.logic.actions.map((a) => a.id));
  const nodes = p.pages.flatMap((pg) => all(pg.root));
  for (const n of nodes) for (const k of ["onClick", "onSubmit"]) if (typeof n.props[k] === "string") assert.ok(ids.has(n.props[k] as string), `${n.type}.${k} -> ${n.props[k]}`);
  const out = compileReact(p) as unknown as { files: unknown };
  assert.ok(out.files);
});

test("Meridian Studio: motion is actually there", () => {
  const p = TEMPLATES.find((t) => t.id === "meridian")!.build("M", "typescript");
  const fx = p.pages.flatMap((pg) => all(pg.root)).map((n) => n.effects).filter(Boolean);
  assert.ok(fx.some((e) => e!.appear?.split === "words"), "split-word headline");
  assert.ok(fx.some((e) => e!.cursor), "custom cursors"); // his v2.4c edit swapped the orbiting text for a wordmark
  assert.ok(fx.some((e) => e!.scroll), "scroll-scrubbed layer");
  assert.ok(fx.some((e) => e!.pointer?.kind === "magnetic"), "magnetic CTA");
  assert.ok(fx.filter((e) => e!.appear).length >= 20, "staggered reveals");
  assert.equal(p.motion?.pageTransition?.preset, "fade");
  assert.equal(p.motion?.reducedMotion, "respect");
});
