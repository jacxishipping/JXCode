import { test } from "node:test";
import assert from "node:assert/strict";
import { INTEGRATIONS } from "../packages/core/src/index.ts";
import { BRAND_LOGOS, uniqueIds } from "../apps/studio/src/integrations/logos.ts";

test("every integration in the catalog has a real logo", () => {
  const missing = INTEGRATIONS.map((m) => m.id).filter((id) => !BRAND_LOGOS[id]);
  assert.deepEqual(missing, []);
  for (const [id, l] of Object.entries(BRAND_LOGOS)) {
    assert.match(l.vb, /^-?[\d.]+ -?[\d.]+ [\d.]+ [\d.]+$/, `${id} viewBox`);
    assert.ok(/<(path|polygon|rect|circle|ellipse|g)\b/.test(l.body), `${id} has shapes`);
    assert.ok(!/<script|on\w+=/i.test(l.body), `${id} is inert markup`);
  }
});

test("logo ids are made unique per tile", () => {
  const out = uniqueIds(BRAND_LOGOS["google-drive"]!.body, "x1-");
  assert.ok(!/\bid="(?!x1-)/.test(out) && !/url\(#(?!x1-)/.test(out) && !/href="#(?!x1-)/.test(out));
  assert.ok(out.includes('id="x1-g3"') && out.includes("url(#x1-g3)"));
});
