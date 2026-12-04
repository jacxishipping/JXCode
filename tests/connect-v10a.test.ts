import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createRequire } from "node:module";
import { addConnection, addEndpoint, connSpec, createProject, detectParams, envPrefix, envVarsOf, fieldsFromSample, jsonTemplateOk, removeConnection, removeEndpoint, updateApi, updateEndpoint, validateProject, type Project } from "../packages/core/src/index.ts";
import { compileReact } from "../packages/compiler-react/src/index.ts";
import { buildRequest, fillJson, fillUrl } from "../packages/compiler-react/runtime/connect.ts";
import { connectProject } from "./fixtures/v10a.ts";

const errorsOf = (p: Project) => validateProject(p).filter((i) => i.level === "error").map((i) => i.message);

test("connections: unique names, one-off integrations stay single, requests detect their {params}", () => {
  let p = createProject("C");
  const a = addConnection(p, "rest"); p = a.project;
  const b = addConnection(p, "rest"); p = b.project;
  assert.deepEqual(p.integrations.map((c) => c.name), ["API", "API 2"]);
  const g1 = addConnection(p, "google-analytics"); p = g1.project;
  const g2 = addConnection(p, "google-analytics");
  assert.equal(g2.id, g1.id, "single-instance integrations aren't added twice");
  const e = addEndpoint(p, a.id, "Users"); p = e.project;
  p = updateEndpoint(p, a.id, e.id, { path: "/orgs/{org}/users", query: [{ key: "page", value: "{page}" }], body: '{"q": "{term}", "n": {limit}}' });
  assert.deepEqual(detectParams(p.integrations[0]!.api!.endpoints[0]!).map((x) => x.key), ["org", "page", "term", "limit"]);
  assert.deepEqual(p.integrations[0]!.api!.endpoints[0]!.params.map((x) => x.key), ["org", "page", "term", "limit"], "kept in sync on edit");
  p = updateEndpoint(p, a.id, e.id, { params: p.integrations[0]!.api!.endpoints[0]!.params.map((x) => (x.key === "limit" ? { ...x, type: "number" as const } : x)) });
  p = updateEndpoint(p, a.id, e.id, { path: "/orgs/{org}/members" });
  assert.equal(p.integrations[0]!.api!.endpoints[0]!.params.find((x) => x.key === "limit")?.type, "number", "types survive edits");
  assert.ok(jsonTemplateOk('{"q": "{term}", "n": {limit}}') && !jsonTemplateOk('{"q": {term'));
});

test("samples: finds the list in a reply and its fields", () => {
  assert.deepEqual(fieldsFromSample([{ id: 1, name: "A", ok: true, tags: [] }]), { itemsPath: "", fields: [{ key: "id", type: "number" }, { key: "name", type: "string" }, { key: "ok", type: "boolean" }] });
  assert.equal(fieldsFromSample({ meta: { n: 2 }, data: { results: [{ title: "x" }] } }).itemsPath, "data.results");
  assert.deepEqual(fieldsFromSample({ items: [{ a: 1 }] }, "items").fields, [{ key: "a", type: "number" }]);
});

test("secrets: env names per connection, never in the spec; removing things unhooks steps", () => {
  const p = connectProject();
  const weather = p.integrations.find((c) => c.name === "Weather")!;
  assert.equal(envPrefix(p, weather), "WEATHER");
  assert.deepEqual(envVarsOf(p, weather).map((e) => e.key), ["WEATHER_API_KEY"]);
  const tasks = p.integrations.find((c) => c.name === "Tasks")!;
  assert.deepEqual(envVarsOf(p, tasks).map((e) => e.key), ["TASKS_CLIENT_ID", "TASKS_CLIENT_SECRET", "TASKS_REFRESH_TOKEN", "TASKS_ACCESS_TOKEN"]);
  assert.ok(!JSON.stringify(connSpec(p, weather)).includes("KEY="), "specs carry names, not values");
  assert.deepEqual(errorsOf(p), [], errorsOf(p).join("\n"));
  const ep = weather.api!.endpoints[0]!;
  let q = removeEndpoint(p, weather.id, ep.id);
  const step = q.logic.actions.find((a) => a.name === "Get forecast")!.steps[0]!;
  assert.equal(step.kind === "apiRequest" && step.connection, undefined, "the step falls back to its own URL");
  assert.ok(errorsOf(q).some((m) => /needs a URL/.test(m)), "…and Issues says so");
  q = removeConnection(p, weather.id);
  assert.ok(!q.integrations.some((c) => c.id === weather.id));
});

test("checks: https base URLs, key names, OAuth settings, duplicate requests, bad JSON, required params", () => {
  let p = connectProject();
  const id = p.integrations.find((c) => c.name === "Weather")!.id;
  p = updateApi(p, id, { baseUrl: "http://api.example.com", keyName: "" });
  const tasks = p.integrations.find((c) => c.name === "Tasks")!;
  p = updateApi(p, tasks.id, { oauth: { ...tasks.api!.oauth!, clientId: "" } });
  const ep = p.integrations.find((c) => c.id === id)!.api!.endpoints[0]!;
  p = updateEndpoint(p, id, ep.id, { body: '{"a": ', method: "POST" });
  p = { ...p, logic: { ...p.logic, actions: p.logic.actions.map((a) => (a.name === "Get forecast" ? { ...a, steps: a.steps.map((s) => (s.kind === "apiRequest" ? { ...s, inputs: [] } : s)) } : a)) } };
  const errs = errorsOf(p).join("\n");
  for (const re of [/base URL must start with https/, /name the header/, /client ID/, /body isn't valid JSON/, /needs a value for \{city\}/]) assert.match(errs, re);
});

test("request builder: params encoded, typed JSON bodies, every auth style, GraphQL", () => {
  assert.equal(fillUrl("/u/{id}/x", { id: "a b/c" }), "/u/a%20b%2Fc/x");
  assert.equal(fillJson('{"n": {n}, "s": "hi {name}!", "on": {on}}', { n: "4", name: 'Ada "A"', on: "true" }, [{ key: "n", type: "number" }, { key: "name", type: "string" }, { key: "on", type: "boolean" }]), '{"n": 4, "s": "hi Ada \\"A\\"!", "on": true}');
  const base = { id: "c", env: "X", baseUrl: "https://api.x.io", keyName: "X-Key", endpoints: { e: { name: "E", method: "POST", path: "/a/{id}", query: [{ key: "q", value: "{q}" }], body: '{"id": {id}}', params: [{ key: "id", type: "number" as const }, { key: "q", type: "string" as const }] } } };
  const sec = (f: string) => ({ TOKEN: "t0k", API_KEY: "k3y", USERNAME: "u", PASSWORD: "p", ACCESS_TOKEN: "acc" } as Record<string, string>)[f];
  const r = buildRequest({ ...base, auth: "header" }, "e", { id: 7, q: "a&b" }, sec);
  assert.equal(r.url, "https://api.x.io/a/7?q=a%26b");
  assert.equal(r.headers["X-Key"], "k3y");
  assert.equal(r.body, '{"id": 7}');
  assert.equal(buildRequest({ ...base, auth: "query", keyName: "key" }, "e", { id: 1 }, sec).url, "https://api.x.io/a/1?q=&key=k3y");
  assert.equal(buildRequest({ ...base, auth: "bearer" }, "e", { id: 1 }, sec).headers.Authorization, "Bearer t0k");
  assert.equal(buildRequest({ ...base, auth: "basic" }, "e", { id: 1 }, sec).headers.Authorization, `Basic ${btoa("u:p")}`);
  assert.equal(buildRequest({ ...base, auth: "oauth2" }, "e", { id: 1 }, sec).headers.Authorization, "Bearer acc");
  assert.throws(() => buildRequest({ ...base, auth: "bearer" }, "e", { id: 1 }, () => undefined), /Missing X_TOKEN/);
  const g = buildRequest({ id: "g", env: "G", baseUrl: "https://g.io/graphql", auth: "none", graphql: true, endpoints: { u: { name: "U", method: "POST", path: "", graphql: "query { u }", body: '{"n": {n}}', params: [{ key: "n", type: "number" }] } } }, "u", { n: "3" }, () => undefined);
  assert.deepEqual(JSON.parse(g.body!), { query: "query { u }", variables: { n: 3 } });
});

test("export: open APIs in the browser, secret ones only via api/connect, env + README + connect script", async () => {
  const { files, issues } = compileReact(connectProject(), undefined, { today: "2026-11-06" });
  assert.deepEqual(issues.filter((i) => i.level === "error"), []);
  const conns = files["src/connections.ts"]!;
  const open = conns.split("export const callEndpoint")[0]!.replace(/Run through the server[^\n]*/, "");
  assert.match(open, /"env": "CATALOG"/);
  assert.ok(!/"env": "(WEATHER|GRAPH|TASKS)"/.test(open), "secret connections never reach the browser bundle");
  assert.match(files["api/_connections.ts"]!, /"WEATHER"/);
  assert.ok(files["api/connect.ts"] && files["netlify/functions/connect.ts"] && files["api/_connect.ts"]);
  assert.match(files[".env.example"]!, /WEATHER_API_KEY=\n/);
  assert.match(files[".env.example"]!, /TASKS_REFRESH_TOKEN=/);
  assert.equal(JSON.parse(files["package.json"]!).scripts.connect, "node scripts/connect.mjs");
  assert.equal(JSON.parse(files["scripts/connections.json"]!)[0].env, "TASKS");
  assert.match(files["README.md"]!, /## API connections/);
  const acts = files["src/logic/actions.ts"]!;
  assert.match(acts, /import \{ callEndpoint \} from "\.\.\/connections";/);
  assert.match(acts, /await callEndpoint\("conn_[\w]+", "ep_[\w]+", \{ city: formula\("'Pune'", scope\(\)\) \}\)/);
  assert.match(acts, /\/\/ Weather › Forecast/);

  // The server function, bundled from the export, against a stand-in upstream.
  const dir = "/tmp/wren-connect-test";
  rmSync(dir, { recursive: true, force: true });
  for (const [f, src] of Object.entries(files)) { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), src); }
  const esbuild = createRequire("/opt/sd-artifact/node_modules/")("esbuild");
  await esbuild.build({ entryPoints: [join(dir, "api/connect.ts")], bundle: true, platform: "node", format: "esm", outfile: join(dir, "connect.mjs"), logLevel: "error" });
  const { POST } = await import(join(dir, "connect.mjs"));
  const spec = JSON.parse(files["api/_connections.ts"]!.split("= ")[1]!.replace(/;\s*$/, ""));
  const weather = Object.values(spec).find((x: any) => x.env === "WEATHER") as any;
  const forecast = Object.keys(weather.endpoints)[0]!;
  const seen: { url: string; headers: Record<string, string> }[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (url: string, init: any) => { seen.push({ url, headers: init.headers }); return new Response(JSON.stringify({ temp: 31 }), { status: 200, headers: { "content-type": "application/json" } }); }) as typeof fetch;
  try {
    const call = (body: unknown) => POST(new Request("http://x/api/connect", { method: "POST", body: JSON.stringify(body) }));
    process.env.WEATHER_API_KEY = "";
    let res = await call({ connection: weather.id, endpoint: forecast, inputs: { city: "Pune" } });
    assert.equal(res.status, 500); assert.match((await res.json()).error, /missing WEATHER_API_KEY/);
    process.env.WEATHER_API_KEY = "s3cret";
    res = await call({ connection: weather.id, endpoint: forecast, inputs: { city: "Pune", evil: "x" } });
    assert.equal(res.status, 200); assert.deepEqual(await res.json(), { temp: 31 });
    assert.equal(seen.at(-1)!.url, "http://localhost:4231/forecast/Pune");
    assert.equal(seen.at(-1)!.headers["X-API-Key"], "s3cret");
    assert.equal((await call({ connection: weather.id, endpoint: "nope" })).status, 404, "only saved requests run");
    assert.equal((await call({ connection: weather.id, endpoint: forecast, inputs: {} })).status, 400, "required params");
  } finally { globalThis.fetch = realFetch; delete process.env.WEATHER_API_KEY; }
});
