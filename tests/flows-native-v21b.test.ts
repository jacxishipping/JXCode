import { test } from "node:test";
import assert from "node:assert/strict";
import { addFlow, addAction, callableFlows, createProject, newStep, updateFlow } from "../packages/core/src/index.ts";
import { compileSwiftUI } from "../packages/compiler-swiftui/src/index.ts";
import { compileCompose } from "../packages/compiler-compose/src/index.ts";

test("native exports carry the workflows the app may call", () => {
  let p = createProject("Native Flows");
  const call = addFlow(p, "call", "Price it"); p = call.project;
  const hook = addFlow(p, "webhook", "Stripe"); p = hook.project; // webhooks need a key by default
  const open = addFlow(p, "webhook", "Public form"); p = updateFlow(open.project, open.id, (f) => ({ ...f, trigger: { kind: "webhook", path: f.trigger.kind === "webhook" ? f.trigger.path : "x" } }));
  const cron = addFlow(p, "schedule", "Nightly"); p = cron.project;
  const a = addAction(p, "Price", [{ ...newStep("runFlow", p), flow: call.id } as never]); p = a.project;
  const map = callableFlows(p);
  assert.deepEqual(Object.keys(map).sort(), [call.id, open.id].sort());
  for (const [name, files, path] of [["SwiftUI", compileSwiftUI(p).files, "App/wren-bundle.json"], ["Compose", compileCompose(p).files, "app/src/main/assets/wren-bundle.json"]] as const) {
    const b = JSON.parse(files[path]!);
    assert.deepEqual(b.flows, map, name);
    assert.ok(b.actions.some((x: { steps: { kind: string }[] }) => x.steps.some((s) => s.kind === "runFlow")), name);
  }
});

test("React Native: Run workflow calls the website's server", async () => {
  const { compileReactNative } = await import("../packages/compiler-rn/src/index.ts") as Record<string, any>;
  let p = createProject("RN Flows");
  const call = addFlow(p, "call", "Price it"); p = call.project;
  p = addAction(p, "Price", [{ ...newStep("runFlow", p), flow: call.id } as never]).project;
  const files = compileReactNative(p, undefined, { apiUrl: "https://shop.test" }).files as Record<string, string>;
  assert.match(files["src/logic/actions.ts"]!, /callFlow\("price-it"/);
  assert.match(files["src/runtime/flows.ts"]!, /api\(`\/api\/flows\/\$\{path\}`\)/);
});
