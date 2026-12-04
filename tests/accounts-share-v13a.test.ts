import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createAccounts } from "../apps/connect/src/accounts.ts";

test("v1.3a sharing: roles, invites by email, edits with rev checks, files in the owner's storage", async () => {
  const a = await createAccounts({ dir: mkdtempSync(join(tmpdir(), "share-")) });
  const own = a.signIn("google", "o1", { email: "Owner@x.com", name: "Owner" }).user;
  const ed = a.signIn("google", "e1", { email: "ed@x.com", name: "Ed" }).user;
  const vw = a.signIn("google", "v1", { email: "vi@x.com", name: "Vi" }).user;
  const stranger = a.signIn("google", "s1", { email: "s@x.com" }).user;
  const m = a.put(own.id, "proj_1", "Shop", { pages: [] }, null);
  assert.equal(m.rev, 1);
  assert.equal(a.roleOf(own.id, own.id, "proj_1"), "owner");
  assert.equal(a.roleOf(stranger.id, own.id, "proj_1"), null);
  assert.throws(() => a.share(ed.id, own.id, "proj_1", "x@x.com", "editor"), /Not found/);
  a.share(own.id, own.id, "proj_1", "ED@x.com", "editor");
  a.share(own.id, own.id, "proj_1", "vi@x.com", "viewer");
  const later = a.share(own.id, own.id, "proj_1", "new@x.com", "admin");
  assert.deepEqual(later.map((x) => [x.email, x.role, x.joined]), [["ed@x.com", "editor", true], ["vi@x.com", "viewer", true], ["new@x.com", "admin", false]]);
  assert.throws(() => a.share(own.id, own.id, "proj_1", "owner@x.com", "viewer"), /owner/);
  assert.throws(() => a.share(own.id, own.id, "proj_1", "nope", "viewer"), /email/);
  assert.throws(() => a.share(own.id, own.id, "proj_1", "a@b.com", "god"), /viewer, editor or admin/);
  // shared lists
  assert.deepEqual(a.sharedWith(ed.id).map((x) => [x.id, x.role, x.ownerName]), [["proj_1", "editor", "Owner"]]);
  assert.equal(a.sharedWith(stranger.id).length, 0);
  assert.equal(a.list(ed.id).length, 0, "shared projects aren't in the member's own list");
  // read + write
  assert.equal(a.getShared(vw.id, own.id, "proj_1")?.role, "viewer");
  assert.equal(a.getShared(stranger.id, own.id, "proj_1"), null);
  assert.throws(() => a.putShared(vw.id, own.id, "proj_1", "Shop", { pages: [1] }, 1), /view this project/);
  // v1.3c: a viewer's comment-only save goes through; anything else doesn't.
  assert.equal(a.putShared(vw.id, own.id, "proj_1", "Shop", { pages: [], comments: [{ id: "c1", text: "nice" }] }, 1).rev, 2);
  assert.throws(() => a.putShared(vw.id, own.id, "proj_1", "Shop", { pages: [9], comments: [] }, 2), /view this project/);
  const s2 = a.putShared(ed.id, own.id, "proj_1", "Shop", { pages: [1] }, 2);
  assert.equal(s2.rev, 3);
  assert.throws(() => a.put(own.id, "proj_1", "Shop", { pages: [2] }, 1), /another device/, "the owner's stale copy conflicts");
  assert.deepEqual(a.get(own.id, "proj_1")?.data, { pages: [1] });
  assert.throws(() => a.putShared(ed.id, own.id, "proj_2", "New", {}, null), /Not found/, "members can't create projects in the owner's account");
  // managing people
  assert.throws(() => a.share(ed.id, own.id, "proj_1", "z@x.com", "viewer"), /owner or an admin/);
  const adm = a.signIn("google", "n1", { email: "new@x.com", name: "New" }).user;
  a.share(adm.id, own.id, "proj_1", "z@x.com", "editor");
  assert.throws(() => a.share(adm.id, own.id, "proj_1", "z@x.com", "admin"), /owner can manage admins/);
  assert.throws(() => a.unshare(ed.id, own.id, "proj_1", "vi@x.com"), /owner or an admin/);
  assert.equal(a.unshare(vw.id, own.id, "proj_1", "vi@x.com"), null, "anyone can leave");
  assert.equal(a.roleOf(vw.id, own.id, "proj_1"), null);
  // files
  assert.equal(a.canFiles(ed.id, own.id, "proj_1", true), true);
  assert.equal(a.canFiles(stranger.id, own.id, "proj_1", false), false);
  // deleting the project ends sharing
  a.remove(own.id, "proj_1");
  assert.equal(a.roleOf(ed.id, own.id, "proj_1"), null);
  assert.equal(a.sharedWith(ed.id).length, 0);
});
