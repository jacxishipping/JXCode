import { test } from "node:test";
import assert from "node:assert/strict";
import { validateProject } from "../packages/core/src/validate.ts";
import { TEMPLATES } from "../apps/studio/src/templates.ts";

test("v2.4c: made-up motion presets are errors the agent sees; Meridian is clean", () => {
  const p = TEMPLATES.find((t) => t.id === "meridian")!.build("Studio", "typescript");
  assert.deepEqual(validateProject(p).filter((i) => i.level === "error"), []);
  const bad = structuredClone(p);
  const n = bad.pages[0]!.root.children![0]!;
  n.effects = { ...(n.effects ?? {}), appear: { preset: "fadeIn" as never, duration: 400, delay: 0 }, loop: { preset: "wobble" as never, duration: 1000 } };
  bad.motion = { ...(bad.motion ?? {}), pageTransition: { preset: "dissolve" as never, duration: 300 } } as never;
  const errs = validateProject(bad).filter((i) => i.level === "error").map((i) => i.message).join("\n");
  assert.match(errs, /appear preset "fadeIn" doesn't exist/);
  assert.match(errs, /loop preset "wobble" doesn't exist/);
  assert.match(errs, /Page transition "dissolve" doesn't exist/);
});
