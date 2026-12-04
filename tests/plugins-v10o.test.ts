import { test } from "node:test";
import assert from "node:assert/strict";
import {
  PLUGIN_STARTER, addedPermissions, compareVersions, createProject, describePermissions, ensurePluginBlock, hostAllowed, insertNode, createNode,
  parsePlugin, pluginProblems, pluginToolName, pluginsUsed, type PluginManifest,
} from "../packages/core/src/index.ts";
import { GALLERY } from "../apps/studio/src/plugins/gallery.gen.ts";
import { compileReact } from "../packages/compiler-react/src/index.ts";

test("starter + gallery plugins are valid", () => {
  assert.deepEqual(pluginProblems(PLUGIN_STARTER), []);
  for (const m of GALLERY) assert.deepEqual(pluginProblems(m), [], m.id);
  assert.equal(new Set(GALLERY.map((m) => m.id)).size, GALLERY.length);
});

test("problems are all reported at once", () => {
  const p = pluginProblems({ wren: 2, id: "Bad Id", name: "", version: "1", permissions: ["camera", "edit", "network:not a host"], contributes: { commands: [{ id: "Go" }], tools: [{ name: "x-y", edits: true }], blocks: [{ id: "b", name: "B", source: "import x from 'lodash'; export default function B(){}" }] } });
  for (const bit of ['"wren"', '"id"', '"name"', '"version"', "camera", "not a host", '"edit" needs "read"', "commands[0].id", "tools[0].name", "needs a description", "lodash", 'add "main"']) assert.ok(p.some((x) => x.includes(bit)), `missing: ${bit}\n${p.join("\n")}`);
  assert.deepEqual(parsePlugin("{nope").problems.length, 1);
});

test("network permissions", () => {
  assert.ok(hostAllowed(["api.example.com"], "https://api.example.com/x"));
  assert.ok(!hostAllowed(["api.example.com"], "http://api.example.com/x"), "https only");
  assert.ok(!hostAllowed(["api.example.com"], "https://api.example.com.evil.io/"));
  assert.ok(hostAllowed(["*.example.com"], "https://a.b.example.com/"));
  assert.ok(hostAllowed(["*.example.com"], "https://example.com/"));
  assert.ok(!hostAllowed(["*.example.com"], "https://badexample.com/"));
  assert.ok(!hostAllowed([], "https://x.com/"));
  assert.ok(hostAllowed(["localhost:8080"], "http://localhost:8080/a"));
  assert.ok(!hostAllowed(["*"], "https://x.com/"));
  assert.equal(describePermissions(["read", "edit", "network:api.x.com"]).filter((d) => d.risky).length, 2);
});

test("versions + names", () => {
  assert.equal(compareVersions("1.2.0", "1.10.0"), -1);
  assert.equal(compareVersions("2.0.0", "2.0.0-beta.1"), 1);
  assert.equal(compareVersions("1.0.0", "1.0.0"), 0);
  assert.deepEqual(addedPermissions(["read"], ["read", "edit"]), ["edit"]);
  assert.equal(pluginToolName("wren.text-tools", "word_count"), "wren_text_tools__word_count");
});

test("plugin blocks are copied into the project and export without the plugin", () => {
  const pack = GALLERY.find((m) => m.id === "wren.block-pack")!;
  let p = createProject("Shop");
  const a = ensurePluginBlock(p, pack, "countdown");
  p = insertNode(a.project, p.pages[0]!.root.id, createNode("code.component", { props: { component: a.id, values: {} } }));
  const again = ensurePluginBlock(p, pack, "countdown");
  assert.equal(again.id, a.id);
  assert.equal(again.project, p, "same version: untouched");
  const newer: PluginManifest = { ...pack, version: "1.1.0", contributes: { blocks: pack.contributes!.blocks!.map((b) => (b.id === "countdown" ? { ...b, source: b.source.replace("Launching in", "Opening in") } : b)) } };
  const up = ensurePluginBlock(p, newer, "countdown");
  const cc = up.project.codeComponents!.find((c) => c.id === a.id)!;
  assert.equal(cc.from?.version, "1.1.0");
  assert.ok(cc.source.includes("Opening in") && cc.source.includes("export default function Countdown"));
  assert.deepEqual(pluginsUsed(up.project), [{ plugin: "wren.block-pack", version: "1.1.0", blocks: ["countdown"] }]);
  const files = compileReact(up.project).files;
  assert.ok(Object.keys(files).some((f) => /code\/Countdown\.tsx$/.test(f)), Object.keys(files).join(","));
  assert.throws(() => ensurePluginBlock(p, pack, "nope"));
});
