import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import http from "node:http";
import { createLibraries } from "../apps/connect/src/libraries.ts";
import { configFromEnv, createConnect } from "../apps/connect/src/server.ts";
import { createAccounts } from "../apps/connect/src/accounts.ts";

const ada = { id: "u_ada", email: "Ada@Example.com", name: "Ada" };
const bob = { id: "u_bob", email: "bob@example.com", name: "Bob" };
const cy = { id: "u_cy", email: "cy@example.com", name: "Cy" };
const item = (name: string, v = 1) => ({ id: "x", name, version: v, updated: 1, components: [{ id: "cmp_a", name, root: { id: "r", type: "layout.stack", props: {} } }], styles: [], swatches: [], assets: [] });

test("personal + team libraries, roles, versions, conflicts, removals, files, account deletion", () => {
  const L = createLibraries({ dir: mkdtempSync(join(tmpdir(), "libs-")) });
  const mine = L.list(ada);
  assert.equal(mine.length, 1);
  assert.equal(mine[0]!.personal, true);
  assert.equal(mine[0]!.role, "owner");
  assert.equal(L.list(ada)[0]!.id, mine[0]!.id, "one personal library, made once");

  const team = L.create(ada, "Design system");
  L.share(ada, team.id, "BOB@example.com", "editor");
  L.share(ada, team.id, "cy@example.com", "viewer");
  assert.deepEqual(L.members(bob, team.id).map((m) => [m.email, m.role]), [["ada@example.com", "owner"], ["bob@example.com", "editor"], ["cy@example.com", "viewer"]]);
  assert.equal(L.list(bob).find((l) => l.id === team.id)?.role, "editor", "shows up for Bob");
  assert.throws(() => L.share(ada, mine[0]!.id, "bob@example.com", "viewer"), /team library/);

  // publish → v1; Bob publishes on top of v1 → v2; Ada (still on v1) conflicts unless she forces
  assert.equal(L.publish(ada, team.id, "lib_card", { data: item("Card"), base: 0 }).version, 1);
  assert.equal(L.publish(bob, team.id, "lib_card", { data: item("Card"), base: 1 }).version, 2);
  assert.throws(() => L.publish(ada, team.id, "lib_card", { data: item("Card"), base: 1 }), (e: Error & { status?: number; current?: number }) => e.status === 409 && e.current === 2 && /bob@example.com published v2/.test(e.message));
  assert.equal(L.publish(ada, team.id, "lib_card", { data: item("Card"), base: 1, force: true }).version, 3);
  assert.throws(() => L.publish(cy, team.id, "lib_x", { data: item("X"), base: 0 }), /can use this library but not publish/);

  // other devices pull only what changed, removals included
  const all = L.items(cy, team.id, 0);
  assert.equal(all.items.length, 1);
  assert.equal(all.items[0]!.version, 3);
  assert.equal((all.items[0]!.data as { name: string }).name, "Card");
  L.publish(bob, team.id, "lib_btn", { data: item("Button"), base: 0 });
  assert.equal(L.unpublish(bob, team.id, "lib_card"), true);
  const delta = L.items(cy, team.id, all.rev);
  assert.deepEqual(delta.items.map((i) => [i.id, i.deleted]).sort(), [["lib_btn", false], ["lib_card", true]]);
  assert.equal(L.items(cy, team.id, delta.rev).items.length, 0, "nothing new");

  // files travel with the library, members only
  L.putFile(bob, team.id, "asset_logo.png", "image/png", new Uint8Array([1, 2, 3]));
  assert.deepEqual(L.hasFiles(cy, team.id, ["asset_logo.png", "asset_nope"]), ["asset_logo.png"]);
  assert.deepEqual([...L.getFile(cy, team.id, "asset_logo.png")!.bytes], [1, 2, 3]);
  const stranger = { id: "u_z", email: "z@example.com" };
  assert.throws(() => L.getFile(stranger, team.id, "asset_logo.png"), /isn't shared with you/);

  // leave / remove / account deletion
  assert.deepEqual(L.remove(cy, team.id), { deleted: false, left: true });
  assert.equal(L.list(cy).some((l) => l.id === team.id), false);
  assert.throws(() => L.remove(ada, mine[0]!.id), /personal library stays/);
  const other = L.create(bob, "Bob's kit");
  L.share(bob, other.id, "ada@example.com", "viewer");
  assert.equal(L.deleteOwner(ada.id, ada.email), 2, "her personal + team library");
  assert.equal(L.list(bob).some((l) => l.id === team.id), false, "her team library is gone for Bob too");
  assert.equal(L.members(bob, other.id).some((m) => m.email === "ada@example.com"), false, "her place in Bob's library is gone");
});

test("HTTP: /account/libraries end to end through Wren Connect", async () => {
  const dir = mkdtempSync(join(tmpdir(), "libs-http-"));
  const srv = http.createServer().listen(0, "127.0.0.1");
  await new Promise((r) => srv.once("listening", r));
  const base = `http://127.0.0.1:${(srv.address() as { port: number }).port}`;
  const c = createConnect(configFromEnv({ PUBLIC_URL: base, DATA_DIR: dir, WREN_ENV_FILE: "/nonexistent" }));
  srv.on("request", (q, s) => void c.handle(q, s));
  // two signed-in people (the same accounts store Connect uses)
  const acc = await createAccounts({ dir: join(dir, "accounts") });
  const A = acc.signIn("google", "sub-a", { email: "ada@example.com", name: "Ada" }).session;
  const B = acc.signIn("google", "sub-b", { email: "bob@example.com", name: "Bob" }).session;
  const call = (tok: string, method: string, path: string, body?: unknown) => fetch(`${base}/account/libraries${path}`, { method, headers: { Authorization: `Bearer ${tok}`, ...(body ? { "Content-Type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  try {
    const list = await (await call(A, "GET", "")).json() as { libraries: { id: string; personal: boolean }[] };
    assert.equal(list.libraries[0]!.personal, true);
    const team = (await (await call(A, "POST", "", { name: "Brand kit" })).json() as { library: { id: string } }).library;
    assert.equal((await call(A, "POST", `/${team.id}/members`, { email: "bob@example.com", role: "editor" })).status, 200);
    const put = await call(B, "PUT", `/${team.id}/items/lib_card`, { data: item("Card"), base: 0 });
    assert.equal(((await put.json()) as { item: { version: number } }).item.version, 1);
    const clash = await call(A, "PUT", `/${team.id}/items/lib_card`, { data: item("Card"), base: 0 });
    assert.equal(clash.status, 409);
    assert.equal(((await clash.json()) as { current: number }).current, 1);
    const f = await fetch(`${base}/account/libraries/${team.id}/files/asset_a.png`, { method: "PUT", headers: { Authorization: `Bearer ${B}`, "Content-Type": "image/png" }, body: new Uint8Array([9, 8, 7]) });
    assert.equal(f.status, 200);
    const got = await fetch(`${base}/account/libraries/${team.id}/files/asset_a.png`, { headers: { Authorization: `Bearer ${A}` } });
    assert.deepEqual([...new Uint8Array(await got.arrayBuffer())], [9, 8, 7]);
    assert.equal((await call(A, "PATCH", `/${team.id}`, { name: "Brand kit 2" })).status, 200);
    assert.equal((await call(B, "PATCH", `/${team.id}`, { name: "nope" })).status, 403, "editors can't rename");
    assert.equal((await fetch(`${base}/account/libraries`)).status, 401);
  } finally { c.close(); srv.close(); }
});
