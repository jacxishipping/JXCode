import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createServer, type Server } from "node:http";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { checkForUpdate, ghHeaders } from "../apps/connect/src/updater.ts";

/** Wren Connect updating itself: feed -> download -> checksum -> unpack -> test boot -> swap -> restart. */
const T = "/tmp/wren-updater-tests";
const BUILD_MJS = new URL("../apps/connect/build.mjs", import.meta.url).pathname;
let feedServer: Server;
const served: Record<string, Buffer> = {};
let hits: string[] = [];

function bundle(build: number, out: string) {
  const r = spawnSync(process.execPath, [BUILD_MJS], { env: { ...process.env, WREN_BUILD: String(build), WREN_OUT: out }, encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
}
function zip(out: string, entries: Record<string, string>) {
  const py = `import zipfile,json,sys\nwith zipfile.ZipFile(sys.argv[1],"w",zipfile.ZIP_DEFLATED) as z:\n  for k,v in json.loads(sys.argv[2]).items():\n    z.write(v[5:],k) if v.startswith("file:") else z.writestr(k,v)\n`;
  const r = spawnSync("python3", ["-c", py, out, JSON.stringify(entries)], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  return readFileSync(out);
}
const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");
function freshApp(name: string) {
  const dir = join(T, name);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(join(dir, "studio"), { recursive: true });
  writeFileSync(join(dir, "wren-connect.mjs"), readFileSync(join(T, "old.mjs")));
  writeFileSync(join(dir, "studio", "index.html"), "old studio");
  writeFileSync(join(dir, ".env"), "RELAY_KEY=keep-me\n");
  return dir;
}
function publish(kitName: string, build: number, opts: { badSum?: boolean } = {}) {
  const kit = served[kitName]!;
  served["feed.json"] = Buffer.from(JSON.stringify({ build, version: "1.0.1", url: `http://127.0.0.1:7871/${kitName}`, sha256: opts.badSum ? "0".repeat(64) : sha(kit) }));
}
const feedUrl = "http://127.0.0.1:7871/feed.json";

before(async () => {
  rmSync(T, { recursive: true, force: true }); mkdirSync(T, { recursive: true });
  bundle(100, join(T, "old.mjs"));
  bundle(200, join(T, "new.mjs"));
  served["good.zip"] = zip(join(T, "good.zip"), { "wren-connect.mjs": `file:${join(T, "new.mjs")}`, "studio/index.html": "new studio", "install.sh": "echo should-not-be-copied" });
  served["broken.zip"] = zip(join(T, "broken.zip"), { "wren-connect.mjs": "throw new Error('boom at start')", "studio/index.html": "broken" });
  served["evil.zip"] = zip(join(T, "evil.zip"), { "wren-connect.mjs": `file:${join(T, "new.mjs")}`, "../../evil.txt": "pwned" });
  feedServer = createServer((req, res) => {
    const k = (req.url ?? "/").slice(1); hits.push(k);
    const b = served[k];
    if (!b) { res.writeHead(404); res.end(); return; }
    res.writeHead(200); res.end(b);
  }).listen(7871, "127.0.0.1");
});
after(() => { feedServer.close(); });

test("a newer build: downloaded, checked, test-booted, swapped in (installer files and .env untouched)", async () => {
  const dir = freshApp("good"); publish("good.zip", 200);
  const r = await checkForUpdate({ dir, feedUrl, build: 100, node: process.execPath });
  assert.deepEqual(r, { status: "updated", from: 100, to: 200, version: "1.0.1" });
  assert.equal(readFileSync(join(dir, "wren-connect.mjs"), "utf8"), readFileSync(join(T, "new.mjs"), "utf8"));
  assert.equal(readFileSync(join(dir, "studio", "index.html"), "utf8"), "new studio");
  assert.equal(readFileSync(join(dir, "wren-connect.mjs.prev"), "utf8"), readFileSync(join(T, "old.mjs"), "utf8"), "previous version kept");
  assert.equal(readFileSync(join(dir, "studio.prev", "index.html"), "utf8"), "old studio");
  assert.equal(readFileSync(join(dir, ".env"), "utf8"), "RELAY_KEY=keep-me\n");
  assert.ok(!existsSync(join(dir, "install.sh")) && !existsSync(join(dir, ".update")));
  assert.equal(readFileSync(join(dir, "BUILD"), "utf8").trim(), "200");
});

test("same or older build: nothing downloaded", async () => {
  const dir = freshApp("current"); publish("good.zip", 200); hits = [];
  assert.equal((await checkForUpdate({ dir, feedUrl, build: 200, node: process.execPath })).status, "current");
  assert.equal((await checkForUpdate({ dir, feedUrl, build: 300, node: process.execPath })).status, "current");
  assert.deepEqual(hits, ["feed.json", "feed.json"]);
});

test("checksum mismatch, a version that crashes at start, unsafe paths, a missing feed: the running version stays", async () => {
  for (const [name, kit, badSum, reason] of [["badsum", "good.zip", true, /checksum/], ["broken", "broken.zip", false, /exited at start/], ["evil", "evil.zip", false, /Unsafe path/]] as const) {
    const dir = freshApp(name); publish(kit, 200, { badSum });
    const r = await checkForUpdate({ dir, feedUrl, build: 100, node: process.execPath });
    assert.equal(r.status, "failed", name);
    assert.match((r as { reason: string }).reason, reason, name);
    assert.equal(readFileSync(join(dir, "wren-connect.mjs"), "utf8"), readFileSync(join(T, "old.mjs"), "utf8"), name);
    assert.equal(readFileSync(join(dir, "studio", "index.html"), "utf8"), "old studio", name);
    assert.ok(!existsSync(join(dir, "wren-connect.mjs.prev")) && !existsSync(join(dir, ".update", "200")), name);
  }
  assert.ok(!existsSync(join(T, "evil.txt")) && !existsSync("/tmp/evil.txt"));
  const r = await checkForUpdate({ dir: freshApp("nofeed"), feedUrl: "http://127.0.0.1:7871/missing.json", build: 100, node: process.execPath });
  assert.match((r as { reason: string }).reason, /404/);
});

test("waits while agents are connected, then goes ahead after the wait limit", async () => {
  const dir = freshApp("busy"); publish("good.zip", 200);
  assert.equal((await checkForUpdate({ dir, feedUrl, build: 100, node: process.execPath, busy: () => true })).status, "deferred");
  assert.equal(readFileSync(join(dir, "studio", "index.html"), "utf8"), "old studio");
  assert.equal((await checkForUpdate({ dir, feedUrl, build: 100, node: process.execPath, busy: () => true, maxDeferMs: 0 })).status, "updated");
});

test("end to end: the running server updates itself and comes back as the new build", async () => {
  const dir = freshApp("live"); publish("good.zip", 200);
  const env = { PATH: process.env.PATH ?? "", PORT: "7872", HOST: "127.0.0.1", PUBLIC_URL: "http://127.0.0.1:7872", WREN_ENV_FILE: "/nonexistent", STUDIO_DIR: join(dir, "studio"), UPDATE_URL: feedUrl, UPDATE_FIRST_MS: "300" };
  const first = spawn(process.execPath, [join(dir, "wren-connect.mjs")], { cwd: dir, env, stdio: ["ignore", "ignore", "pipe"] });
  let log = ""; first.stderr!.on("data", (d) => { log += d; });
  const code = await new Promise<number | null>((r) => first.once("exit", r));
  assert.equal(code, 0, log);
  assert.match(log, /Updated to build 200 \(1\.0\.1\)\. Restarting\./);
  // systemd's Restart=always brings it back: here we start it the same way
  const second = spawn(process.execPath, [join(dir, "wren-connect.mjs")], { cwd: dir, env: { ...env, AUTO_UPDATE: "0" }, stdio: "ignore" });
  try {
    let h: { build?: number } = {};
    for (let i = 0; i < 60; i++) { try { h = await (await fetch("http://127.0.0.1:7872/health")).json(); break; } catch { await new Promise((r) => setTimeout(r, 50)); } }
    assert.equal(h.build, 200);
    assert.equal(await (await fetch("http://127.0.0.1:7872/")).text(), "new studio", "the new studio is served");
  } finally { second.kill(); }
});

test("GitHub feeds: the token goes only to GitHub; raw contents for the feed, bytes for release assets", () => {
  const feed = ghHeaders("https://api.github.com/repos/jinnysudo/nocode-studio/contents/connect/latest.json?ref=main", "tok", "feed");
  assert.equal(feed.Authorization, "Bearer tok");
  assert.equal(feed.Accept, "application/vnd.github.raw+json");
  const asset = ghHeaders("https://api.github.com/repos/jinnysudo/nocode-studio/releases/assets/123", "tok", "asset");
  assert.equal(asset.Accept, "application/octet-stream");
  assert.equal(asset.Authorization, "Bearer tok");
  assert.deepEqual(ghHeaders("https://evil.example/kit.zip", "tok", "asset"), {}, "never sent anywhere else");
  assert.deepEqual(ghHeaders("https://api.github.com.evil.example/x", "tok", "feed"), {});
});
