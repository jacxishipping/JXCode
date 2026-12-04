import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRegistry } from "../apps/connect/src/plugins.ts";

const A = { id: "u1", username: "dhyanam", email: "dhyanam@osian.tech", name: "Dhyanam" };
const B = { id: "u2", username: "mallory", email: "m@example.com", name: "M" };
const plug = (v: string, extra: Record<string, unknown> = {}) => JSON.stringify({ wren: 1, id: "dhyanam.hello", name: "Hello", version: v, description: "Says hi", permissions: ["read"], contributes: { panels: [{ id: "main", title: "Hi" }] }, main: "wren.ui.panel('main', (r) => { r.textContent = 'hi'; });", ...extra });

test("publish, list, versions, ownership", async () => {
  let t = 1_000;
  const reg = await createRegistry({ dir: mkdtempSync(join(tmpdir(), "reg-")), now: () => (t += 1000), admins: ["boss@osian.tech"] });
  const r = reg.publish(A, plug("1.0.0"), "First");
  assert.equal(r.created, true);
  const f = reg.file("dhyanam.hello", "latest")!;
  assert.equal(createHash("sha256").update(f.data).digest("hex"), f.sha256, "sha256 is of the served bytes");
  assert.equal(JSON.parse(f.data).author, "dhyanam", "author filled from the username");
  assert.throws(() => reg.publish(B, plug("2.0.0")), /belongs to another Wren account/);
  assert.throws(() => reg.publish(A, plug("1.0.0")), /already published/);
  assert.throws(() => reg.publish(A, plug("0.9.0")), /newer than 1.0.0/);
  assert.throws(() => reg.publish(A, plug("1.1.0", { id: "wren.fake" })), /kept for Wren's own/);
  assert.equal(reg.publish({ ...A, email: "boss@osian.tech" }, plug("1.0.0", { id: "wren.extra" })).created, true, "admins may use wren.");
  assert.throws(() => reg.publish(A, '{"wren":1}'), /"id"/);
  reg.publish(A, plug("1.1.0", { permissions: ["read", "edit"] }), "Edits now");
  const l = reg.list({ search: "hello" });
  assert.equal(l.total, 2);
  const h = l.plugins.find((p) => p.id === "dhyanam.hello")!;
  assert.equal(h.version, "1.1.0");
  assert.deepEqual(h.permissions, ["read", "edit"]);
  assert.equal(h.downloads, 1);
  assert.equal(reg.list({ search: "dhyanam.hel" }).total, 1);
  assert.equal(reg.list({ search: "nothing-like-it" }).total, 0);
  assert.deepEqual(reg.get("dhyanam.hello")!.versions.map((v) => v.version), ["1.1.0", "1.0.0"]);
  assert.equal(reg.list({ sort: "new" }).plugins[0]!.id, "wren.extra", "newest listing first");
  // yank latest → falls back
  assert.throws(() => reg.yank(B, "dhyanam.hello", "1.1.0"), /Only its publisher/);
  assert.equal(reg.yank(A, "dhyanam.hello", "1.1.0").latest, "1.0.0");
  assert.equal(reg.file("dhyanam.hello", "latest")!.version, "1.0.0");
  assert.ok(reg.file("dhyanam.hello", "1.1.0", false), "yanked versions stay downloadable by exact version");
  reg.yank(A, "dhyanam.hello", "1.1.0", false);
  assert.equal(reg.get("dhyanam.hello")!.version, "1.1.0");
  // reports
  assert.equal(reg.report(B, "dhyanam.hello", "spam").reports, 1);
  assert.equal(reg.report(B, "dhyanam.hello", "spam again").reports, 1, "one report per account");
  // remove keeps the id reserved
  reg.remove(A, "dhyanam.hello");
  assert.equal(reg.get("dhyanam.hello"), null);
  assert.equal(reg.list().plugins.some((p) => p.id === "dhyanam.hello"), false);
  assert.throws(() => reg.publish(B, plug("3.0.0")), /belongs to another/);
  assert.equal(reg.mine(A).find((p) => p.id === "dhyanam.hello")?.hidden, true);
  reg.publish(A, plug("1.2.0"));
  assert.equal(reg.get("dhyanam.hello")!.version, "1.2.0", "owner can bring it back");
  reg.deleteOwner(A.id);
  assert.equal(reg.get("dhyanam.hello"), null);
  assert.throws(() => reg.publish({ ...A, username: "" }, plug("9.0.0", { id: "dhyanam.other" })), /username/);
  assert.throws(() => reg.publish(A, plug("1.0.0", { id: "dhyanam.big", main: "x".repeat(1_600_000) })), /1.5 MB/);
  reg.close();
});
