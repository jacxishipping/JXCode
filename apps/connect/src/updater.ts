/**
 * Wren Connect keeps itself up to date. Every UPDATE_EVERY_MIN minutes it reads a small public feed
 * ({ build, version, url, sha256 }), and when there's a newer build it:
 *   1. downloads the kit, checks its SHA-256,
 *   2. unpacks wren-connect.mjs + the studio into a staging folder (no path tricks allowed),
 *   3. boots the new server on a spare local port and checks /health,
 *   4. only then swaps the files in (keeping the previous ones as *.prev) and restarts (systemd brings it back).
 * Anything failing along the way leaves the running version untouched. No root needed: it only writes its own folder.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, writeFileSync, statSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { inflateRawSync } from "node:zlib";
import { spawn } from "node:child_process";

export interface Feed { build: number; version: string; url: string; sha256: string; notes?: string }
export interface UpdateOpts {
  dir: string;              // the app folder (/opt/wren-connect)
  feedUrl: string;
  build: number;            // the running build
  node: string;             // node binary for the test boot
  busy?: () => boolean;     // agents connected right now? then wait (up to maxDeferMs)
  maxDeferMs?: number;
  log?: (msg: string) => void;
  fetch?: typeof fetch;
  /** GitHub token (private repo feeds + release assets). Only ever sent to GitHub. */
  token?: string;
}

const GH = /^https:\/\/(api\.github\.com|github\.com|raw\.githubusercontent\.com)\//;
/** Headers for a GitHub URL: the token (only to GitHub), raw file contents, release assets as bytes. */
export function ghHeaders(url: string, token: string | undefined, kind: "feed" | "asset"): Record<string, string> {
  if (!GH.test(url)) return {};
  return {
    "User-Agent": "wren-connect",
    "X-GitHub-Api-Version": "2022-11-28",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(kind === "feed" && url.startsWith("https://api.github.com/") ? { Accept: "application/vnd.github.raw+json" } : {}),
    ...(kind === "asset" && /\/releases\/assets\/\d+$/.test(url) ? { Accept: "application/octet-stream" } : {}),
  };
}
export type UpdateResult =
  | { status: "current"; build: number }
  | { status: "deferred"; build: number }
  | { status: "updated"; from: number; to: number; version: string }
  | { status: "failed"; reason: string };

const MAX_KIT = 60 * 1024 * 1024;
let deferredSince = 0;

/** Minimal ZIP reader (stored + deflate), enough for our own kits. Rejects absolute paths and "..". */
export function unzip(zip: Uint8Array): Map<string, Uint8Array> {
  const dv = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  let eocd = -1;
  for (let i = zip.length - 22; i >= Math.max(0, zip.length - 22 - 65_535); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error("Not a zip file");
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const out = new Map<string, Uint8Array>();
  const dec = new TextDecoder();
  for (let n = 0; n < count; n++) {
    if (dv.getUint32(p, true) !== 0x02014b50) throw new Error("Broken zip directory");
    const method = dv.getUint16(p + 10, true);
    const csize = dv.getUint32(p + 20, true);
    const nameLen = dv.getUint16(p + 28, true), extraLen = dv.getUint16(p + 30, true), commentLen = dv.getUint16(p + 32, true);
    const local = dv.getUint32(p + 42, true);
    const name = dec.decode(zip.subarray(p + 46, p + 46 + nameLen)).replace(/\\/g, "/");
    p += 46 + nameLen + extraLen + commentLen;
    if (name.endsWith("/")) continue;
    if (name.startsWith("/") || name.split("/").some((part) => part === ".." || part === "") || /^[A-Za-z]:/.test(name)) throw new Error(`Unsafe path in kit: ${name}`);
    if (dv.getUint32(local, true) !== 0x04034b50) throw new Error("Broken zip entry");
    const start = local + 30 + dv.getUint16(local + 26, true) + dv.getUint16(local + 28, true);
    const raw = zip.subarray(start, start + csize);
    out.set(name, method === 0 ? raw.slice() : method === 8 ? new Uint8Array(inflateRawSync(raw)) : (() => { throw new Error(`Unsupported zip method ${method}`); })());
  }
  return out;
}

const sha256 = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");

/** Boot a candidate on a spare port and ask /health. */
async function testBoot(node: string, dir: string, f: typeof fetch): Promise<string | null> {
  const port = 20_000 + Math.floor(Math.random() * 9_000);
  const child = spawn(node, [join(dir, "wren-connect.mjs")], {
    cwd: dir, stdio: ["ignore", "ignore", "pipe"],
    env: { PATH: process.env.PATH ?? "", PORT: String(port), HOST: "127.0.0.1", PUBLIC_URL: `http://127.0.0.1:${port}`, WREN_ENV_FILE: join(dir, "no.env"), STUDIO_DIR: join(dir, "studio"), AUTO_UPDATE: "0" },
  });
  let err = "";
  child.stderr?.on("data", (d: unknown) => { err += String(d); });
  try {
    for (let i = 0; i < 100; i++) {
      if (child.exitCode !== null) return `the new version exited at start: ${err.trim().split("\n").slice(-2).join(" ")}`;
      try {
        const r = await f(`http://127.0.0.1:${port}/health`);
        const j = (await r.json()) as { ok?: boolean; name?: string };
        if (j.ok && j.name === "wren-connect") return null;
      } catch { /* not up yet */ }
      await new Promise((r) => setTimeout(r, 100));
    }
    return "the new version didn't answer /health within 10 s";
  } finally { child.kill(); }
}

export async function checkForUpdate(o: UpdateOpts): Promise<UpdateResult> {
  const f = o.fetch ?? fetch;
  const log = o.log ?? (() => {});
  let feed: Feed;
  try {
    const r = await f(o.feedUrl, { headers: { "Cache-Control": "no-cache", ...ghHeaders(o.feedUrl, o.token, "feed") } });
    if (r.status === 401 || (r.status === 404 && GH.test(o.feedUrl) && !o.token)) return { status: "failed", reason: `GitHub refused the feed (${r.status}): sign in again with install.sh --github` };
    if (!r.ok) return { status: "failed", reason: `feed answered ${r.status}` };
    feed = (await r.json()) as Feed;
  } catch (e) { return { status: "failed", reason: `couldn't read the feed: ${(e as Error).message}` }; }
  if (!Number.isInteger(feed.build) || !/^[0-9a-f]{64}$/.test(String(feed.sha256)) || !/^https?:\/\//.test(String(feed.url))) return { status: "failed", reason: "the feed looks wrong" };
  if (feed.build <= o.build) { deferredSince = 0; return { status: "current", build: o.build }; }
  if (o.busy?.()) {
    deferredSince ||= Date.now();
    if (Date.now() - deferredSince < (o.maxDeferMs ?? 6 * 3600_000)) { log(`Update ${feed.build} waits: agents are connected`); return { status: "deferred", build: o.build }; }
  }
  log(`Updating ${o.build} -> ${feed.build} (${feed.version})`);
  let zip: Uint8Array;
  try {
    // Release assets redirect to a signed download URL; fetch drops the token on that cross-site hop.
    const r = await f(feed.url, { headers: ghHeaders(feed.url, o.token, "asset") });
    if (!r.ok) return { status: "failed", reason: `download answered ${r.status}` };
    zip = new Uint8Array(await r.arrayBuffer());
  } catch (e) { return { status: "failed", reason: `download failed: ${(e as Error).message}` }; }
  if (zip.length > MAX_KIT) return { status: "failed", reason: "the kit is too big" };
  if (sha256(zip) !== feed.sha256) return { status: "failed", reason: "the download doesn't match its checksum" };
  let files: Map<string, Uint8Array>;
  try { files = unzip(zip); } catch (e) { return { status: "failed", reason: (e as Error).message }; }
  if (!files.has("wren-connect.mjs")) return { status: "failed", reason: "the kit has no wren-connect.mjs" };

  const dir = resolve(o.dir);
  const stage = join(dir, ".update", String(feed.build));
  rmSync(stage, { recursive: true, force: true });
  for (const [name, data] of files) {
    if (name !== "wren-connect.mjs" && !name.startsWith("studio/")) continue; // installer files only change on a manual run
    const target = resolve(stage, name);
    if (!target.startsWith(stage + sep)) return { status: "failed", reason: `unsafe path ${name}` };
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, data);
  }
  const bad = await testBoot(o.node, stage, f);
  if (bad) { rmSync(stage, { recursive: true, force: true }); return { status: "failed", reason: bad }; }

  // Swap: keep the previous version next to it, so going back is two renames.
  for (const name of ["wren-connect.mjs", "studio"]) {
    const cur = join(dir, name), prev = join(dir, `${name}.prev`), next = join(stage, name);
    if (!existsSync(next)) continue;
    rmSync(prev, { recursive: true, force: true });
    if (existsSync(cur)) renameSync(cur, prev);
    renameSync(next, cur);
  }
  rmSync(join(dir, ".update"), { recursive: true, force: true });
  writeFileSync(join(dir, "BUILD"), `${feed.build}\n`);
  deferredSince = 0;
  return { status: "updated", from: o.build, to: feed.build, version: feed.version };
}

/** Housekeeping for tests + the health endpoint: what's installed. */
export function installed(dir: string): { files: string[]; studio: boolean } {
  return { files: existsSync(dir) ? readdirSync(dir) : [], studio: existsSync(join(dir, "studio")) && statSync(join(dir, "studio"))?.isDirectory() === true };
}
