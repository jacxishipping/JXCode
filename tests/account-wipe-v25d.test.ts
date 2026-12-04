import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createAccounts } from "../apps/connect/src/accounts.ts";
import { createPushStore } from "../apps/connect/src/push.ts";

test("deleting an account removes everything and re-signing up starts empty", async () => {
  const dir = mkdtempSync(join(tmpdir(), "acct-"));
  const a = await createAccounts({ dir });
  const me = a.signIn("google", "sub-1", { email: "Dhyanam@osian.tech", name: "Dhyanam" });
  const friend = a.signIn("google", "sub-2", { email: "friend@x.in", name: "Friend" });
  a.put(me.user.id, "prj_aaaaaaaa1", "Shop", { name: "Shop", integrations: [{ id: "c1", config: { key: "wk_abcdefghijklmnopqrstuv" } }] }, null);
  a.put(me.user.id, "prj_bbbbbbbb2", "Blog", { name: "Blog" }, null);
  a.put(friend.user.id, "prj_ffffffff1", "Friend's", { name: "F" }, null);
  a.share(friend.user.id, friend.user.id, "prj_ffffffff1", "dhyanam@osian.tech", "editor");
  a.share(me.user.id, me.user.id, "prj_bbbbbbbb2", "friend@x.in", "viewer");
  assert.equal(a.sharedWith(me.user.id).length, 1);
  assert.equal(a.sharedWith(friend.user.id).length, 1);
  a.putFile(me.user.id, "asset1", "image/png", new Uint8Array([1, 2, 3]));
  const gone = a.deleteAccount(me.user.id);
  assert.deepEqual(gone.projects.sort(), ["prj_aaaaaaaa1", "prj_bbbbbbbb2"]);
  assert.deepEqual(gone.vaultKeys, ["wk_abcdefghijklmnopqrstuv"], "connection keys in its projects come back to be revoked");
  assert.equal(a.user(me.session), null, "signed out everywhere");
  assert.equal(a.sharedWith(friend.user.id).length, 0, "what it shared is gone for others");
  assert.deepEqual(a.members(friend.user.id, friend.user.id, "prj_ffffffff1").members.map((m: { email: string }) => m.email), [], "its invite on someone else's project is gone");
  assert.ok(!existsSync(join(dir, "files", me.user.id)));
  const again = a.signIn("google", "sub-1", { email: "dhyanam@osian.tech", name: "Dhyanam" });
  assert.notEqual(again.user.id, me.user.id);
  assert.deepEqual(a.list(again.user.id), []);
  assert.equal(a.usage(again.user.id).projects, 0, "the count starts at 0");
  assert.equal(a.sharedWith(again.user.id).length, 0, "old invites don't come back with the same email");
  assert.equal(a.get(friend.user.id, "prj_ffffffff1")?.name, "Friend's", "other people's projects stay");
});

test("push keys of a deleted account go", async () => {
  const p = createPushStore({ dir: mkdtempSync(join(tmpdir(), "push-")) });
  const k = await p.mint("u1", "proj");
  await p.mint("u2", "other");
  assert.equal(p.deleteOwner("u1"), 1);
  await assert.rejects(p.put(k, { token: "t", kind: "web" } as never), /Unknown push key/);
});
