import { test } from "node:test";
import assert from "node:assert/strict";
import { addCollection, addField, addRecord, createNode, createProject, insertNode, mapBuiltIn, mapPins, mapView, type Node, type Project } from "../packages/core/src/index.ts";
import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";
// The map runtime is a .tsx file: bundle it once for the maths.
const esbuild = createRequire("/opt/sd-artifact/node_modules/noop.js")("esbuild") as { buildSync(o: Record<string, unknown>): void };
esbuild.buildSync({ entryPoints: [new URL("../packages/compiler-react/runtime/map.tsx", import.meta.url).pathname], bundle: true, format: "esm", platform: "node", outfile: "/tmp/wren-map-test.mjs", nodePaths: ["/opt/sd-artifact/node_modules"], logLevel: "silent", jsx: "automatic" });
const { fitPins, project, tilesFor, unproject } = await import("/tmp/wren-map-test.mjs") as typeof import("../packages/compiler-react/runtime/map.tsx");
void writeFileSync;
import { compileReact } from "../packages/compiler-react/src/index.ts";
import { compileReactNative } from "../packages/compiler-rn/src/index.ts";
import { compileSwiftUI } from "../packages/compiler-swiftui/src/index.ts";
import { compileCompose } from "../packages/compiler-compose/src/index.ts";

function withMap(props: Record<string, unknown> = {}): { p: Project; node: Node } {
  let p = createProject("Map Site");
  const node = { ...createNode("element.map"), props: { ...createNode("element.map").props, ...props } } as Node;
  p = insertNode(p, p.pages[0]!.root.id, node, 0);
  return { p, node };
}

test("map maths: Mercator round-trips, tiles cover the view, pins fit", () => {
  const a = project(18.9438, 72.8231, 14); const b = unproject(a.x, a.y, 14);
  assert.ok(Math.abs(b.lat - 18.9438) < 1e-9 && Math.abs(b.lng - 72.8231) < 1e-9);
  const t = tilesFor(18.9438, 72.8231, 14, 640, 320);
  assert.ok(t.length >= 6 && t.length <= 12, String(t.length));
  assert.ok(t.every((x) => x.url("{z}/{x}/{y}").startsWith("14/")));
  const f = fitPins([{ lat: 19.07, lng: 72.87 }, { lat: 18.52, lng: 73.85 }], 640, 320);
  assert.ok(f.zoom >= 6 && f.zoom <= 10 && f.lat > 18.5 && f.lat < 19.1, JSON.stringify(f));
});

test("pins come from the list + a collection; old address-only maps stay the embed", () => {
  let { p, node } = withMap({ pins: [{ title: "Office", lat: 18.95, lng: 72.82 }] });
  const c = addCollection(p, "Stores"); p = c.project;
  p = addField(p, c.id, "Lat", "number").project; p = addField(p, c.id, "Lng", "number").project;
  p = addRecord(p, c.id, { name: "Pune", lat: 18.52, lng: 73.85 });
  p = addRecord(p, c.id, { name: "No place", lat: "", lng: "" });
  node = { ...node, props: { ...node.props, pinsFrom: c.id, latField: "lat", lngField: "lng", titleField: "name" } };
  assert.deepEqual(mapPins(p, node).map((x) => x.title), ["Office", "Pune"]);
  assert.equal(mapBuiltIn(p, node), true);
  const old = { ...node, props: { address: "Marine Drive", zoom: 14, height: 320 } };
  assert.equal(mapBuiltIn(p, old), false);
  const v = mapView(p, { ...node, props: { ...node.props, lat: 0, lng: 0 } });
  assert.ok(v.lat > 18.5 && v.lat < 19 && v.zoom < 14, JSON.stringify(v));
});

test("every target: web MapView, React Native Leaflet view, iOS MapKit, Android osmdroid", () => {
  const { p } = withMap({ style: "dark", pins: [{ title: "Gateway", lat: 18.922, lng: 72.8347 }] });
  const web = compileReact(p).files;
  const page = Object.entries(web).find(([k]) => k.startsWith("src/pages/"))![1];
  assert.match(page, /<MapView lat=\{18\.9438\} lng=\{72\.8231\} zoom=\{14\} style="dark" pins=\{\[\{"lat":18\.922,"lng":72\.8347,"title":"Gateway"\}\]\}/);
  assert.ok(web["src/runtime/map.tsx"]?.includes("cartocdn"), "runtime shipped");
  const rn = compileReactNative(p).files;
  assert.ok(Object.values(rn).some((f) => f.includes("pins={[{") && f.includes('mapStyle="dark"')));
  assert.ok(Object.values(rn).some((f) => f.includes("leaflet@1.9.4")));
  const sw = compileSwiftUI(p).files;
  assert.ok(Object.values(sw).some((f) => /WMap\(lat: 18\.9438, lng: 72\.8231, span: [\d.]+, pins: \[WPin\(lat: 18\.922, lng: 72\.8347, title: "Gateway"\)\], dark: true/.test(f)));
  assert.ok(sw["App/Wren/Map.swift"]?.includes("import MapKit"));
  const kt = compileCompose(p).files;
  assert.ok(Object.values(kt).some((f) => f.includes("WMap(lat = 18.9438, lng = 72.8231, zoom = 14.0, pins = listOf(WPin(18.922, 72.8347, \"Gateway\"))")));
  assert.ok(Object.keys(kt).some((k) => k.endsWith("/wren/Map.kt")));
  assert.ok(Object.values(kt).some((f) => f.includes("org.osmdroid:osmdroid-android")));
  // No maps: no osmdroid
  const none = compileCompose(createProject("Plain")).files;
  assert.ok(!Object.keys(none).some((k) => k.endsWith("/wren/Map.kt")) && !Object.values(none).some((f) => f.includes("osmdroid")));
});
