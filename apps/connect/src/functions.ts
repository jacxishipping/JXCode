import { spawn, type ChildProcess } from "node:child_process";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, relative, resolve, sep } from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";

/**
 * v1.1b server functions on Wren Hosting. The export's api/*.ts files (web-standard handlers:
 * `export async function POST(request: Request): Promise<Response>`) are bundled at publish time and run in their own
 * Node process per deploy, under Node's permission model: they can only read their own bundle (no Wren Connect files,
 * no child processes, no workers), get only that site's environment variables, and are stopped when idle.
 */

export const RUNNER = String.raw`import { pathToFileURL } from "node:url";
import net from "node:net";
import dns from "node:dns";
import dgram from "node:dgram";
import { syncBuiltinESMExports } from "node:module";
// Network guard (set before any user code loads): functions reach the public internet only. No localhost, no private
// networks, no cloud metadata, no unix sockets, no UDP. Checked on the address really connected to (rebinding-proof).
{
  const priv = (ip) => {
    let v = String(ip).toLowerCase().replace(/^\[|\]$/g, "");
    if (v.startsWith("::ffff:")) v = v.slice(7);
    if (net.isIP(v) === 4) { const [a, b] = v.split(".").map(Number); return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 198 && (b === 18 || b === 19)); }
    if (net.isIP(v) === 6) return v === "::" || v === "::1" || /^(fc|fd|fe8|fe9|fea|feb|ff)/.test(v);
    return true;
  };
  const refuse = () => Object.assign(new Error("Server functions can't reach private network addresses"), { code: "EACCES" });
  const look = dns.lookup;
  const safeLookup = (host, opts, cb) => { const done = typeof opts === "function" ? opts : cb; const o = typeof opts === "object" && opts ? opts : {}; look(host, { ...o, all: true }, (err, list) => { if (err) return done(err); if (!list.length || list.some((a) => priv(a.address))) return done(refuse()); o.all ? done(null, list) : done(null, list[0].address, list[0].family); }); };
  const orig = net.Socket.prototype.connect;
  const connect = function (...args) {
    const first = Array.isArray(args[0]) ? args[0][0] : args[0];
    if (first && typeof first === "object") {
      if (first.path) throw refuse();
      const host = String(first.host ?? "localhost").replace(/^\[|\]$/g, "");
      if (net.isIP(host)) { if (priv(host)) throw refuse(); } else first.lookup = safeLookup;
      return orig.apply(this, args);
    }
    if (typeof first === "string" && !/^\d+$/.test(first)) throw refuse();
    const host = typeof args[1] === "string" ? args[1] : "localhost";
    if (net.isIP(host) && priv(host)) throw refuse();
    return orig.call(this, { port: Number(first), host, ...(net.isIP(host) ? {} : { lookup: safeLookup }) }, args.find((a) => typeof a === "function"));
  };
  Object.defineProperty(net.Socket.prototype, "connect", { value: connect, writable: false, configurable: false });
  const noUdp = () => { throw refuse(); };
  Object.defineProperty(dgram, "createSocket", { value: noUdp, writable: false, configurable: false });
  syncBuiltinESMExports();
}
const mods = new Map();
const send = (x) => process.send(x);
process.on("message", async (m) => {
  if (!m || m.t !== "req") return;
  const out = (x) => send({ id: m.id, ...x });
  try {
    let mod = mods.get(m.file);
    if (!mod) { mod = await import(pathToFileURL(m.file).href); mods.set(m.file, mod); }
    const fn = mod[m.method] ?? (m.method === "HEAD" ? mod.GET : undefined) ?? (typeof mod.default === "function" ? mod.default : undefined);
    if (typeof fn !== "function") { out({ t: "head", status: 405, headers: [["content-type", "application/json"]] }); out({ t: "chunk", b: Buffer.from(JSON.stringify({ error: "method_not_allowed" })).toString("base64") }); out({ t: "end" }); return; }
    if (m.site) process.env.WREN_SITE_URL = m.site;
    const req = new Request(m.url, { method: m.method, headers: m.headers, ...(m.body ? { body: Buffer.from(m.body, "base64"), duplex: "half" } : {}) });
    const res = await fn(req, { params: {} });
    if (!(res instanceof Response)) throw new Error("The function didn't return a Response");
    out({ t: "head", status: res.status, headers: [...res.headers] });
    if (res.body && m.method !== "HEAD") { const r = res.body.getReader(); for (;;) { const { done, value } = await r.read(); if (done) break; out({ t: "chunk", b: Buffer.from(value).toString("base64") }); } }
    out({ t: "end" });
  } catch (e) { console.error(e && e.stack || String(e)); out({ t: "error", message: String(e && e.message || e).slice(0, 500) }); }
});
send({ t: "ready" });
`;

/* ---------------------------------------------------------------- build */

const walk = (d: string, out: string[] = []) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p, out); else out.push(p); } return out; };

/** Every routable function: api/a/b.ts → "a/b" (files and folders starting with _ are helpers). */
export function functionRoutes(work: string): { route: string; file: string }[] {
  const api = join(work, "api");
  if (!existsSync(api)) return [];
  return walk(api).filter((f) => /\.(ts|mts|js|mjs)$/.test(f) && !f.endsWith(".d.ts"))
    .map((f) => ({ file: f, route: relative(api, f).split(sep).join("/").replace(/\.(ts|mts|js|mjs)$/, "") }))
    .filter((x) => !x.route.split("/").some((s) => s.startsWith("_") || s.startsWith(".")));
}

type Esbuild = { build(o: Record<string, unknown>): Promise<unknown> };
export async function buildFunctions(work: string, outDir: string, nodeModules: string, log: (s: string) => void): Promise<string[]> {
  const list = functionRoutes(work);
  if (!list.length) return [];
  const esbuild = createRequire(join(nodeModules, "noop.js"))("esbuild") as Esbuild;
  mkdirSync(outDir, { recursive: true });
  for (const f of list) {
    await esbuild.build({
      absWorkingDir: work, entryPoints: [f.file], bundle: true, platform: "node", format: "esm", target: "node20", outfile: join(outDir, `${f.route}.mjs`),
      nodePaths: [nodeModules], logLevel: "silent", legalComments: "none", minify: false,
      banner: { js: "import { createRequire as __wrenCR } from 'node:module'; const require = __wrenCR(import.meta.url);" },
    }).catch((e: { errors?: { text: string; location?: { file: string; line: number } }[] }) => {
      const list2 = (e.errors ?? []).slice(0, 6).map((x) => `${x.location ? `${x.location.file}:${x.location.line}: ` : ""}${x.text}`);
      throw Object.assign(new Error(`Server function /api/${f.route} didn't build:\n${list2.join("\n") || String((e as Error).message ?? e)}`), { status: 422 });
    });
  }
  log(`Built ${list.length} server function${list.length === 1 ? "" : "s"}: ${list.map((x) => `/api/${x.route}`).join(", ")}`);
  return list.map((x) => x.route);
}

/** KEY=value lines (quotes stripped, comments skipped). */
export function parseEnv(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (!m) continue;
    let v = m[2]!;
    if (/^(['"]).*\1$/.test(v)) v = v.slice(1, -1).replace(/\\n/g, "\n");
    else v = v.replace(/\s+#.*$/, "");
    out[m[1]!] = v;
  }
  return out;
}
/** Server env from the export (.env files; never VITE_ ones, those are public) + what .env.example asks for. */
export function exportEnv(work: string): { env: Record<string, string>; needs: string[] } {
  const env: Record<string, string> = {};
  for (const f of [".env", ".env.production", ".env.local", ".env.production.local"]) { const p = join(work, f); if (existsSync(p)) Object.assign(env, parseEnv(readFileSync(p, "utf8"))); }
  for (const k of Object.keys(env)) if (k.startsWith("VITE_") || !env[k]) delete env[k];
  const ex = join(work, ".env.example");
  const needs = existsSync(ex) ? Object.keys(parseEnv(readFileSync(ex, "utf8"))).filter((k) => !k.startsWith("VITE_")) : [];
  return { env, needs };
}

/* ---------------------------------------------------------------- secrets at rest */

export function seal(secret: string, data: unknown): string {
  const key = createHash("sha256").update(`wren-hosting-env:${secret}`).digest();
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key, iv);
  const body = Buffer.concat([c.update(JSON.stringify(data), "utf8"), c.final()]);
  return `${iv.toString("base64url")}.${c.getAuthTag().toString("base64url")}.${body.toString("base64url")}`;
}
export function unseal<T>(secret: string, text: string): T | null {
  try {
    const [iv, tag, body] = text.split(".");
    const key = createHash("sha256").update(`wren-hosting-env:${secret}`).digest();
    const d = createDecipheriv("aes-256-gcm", key, Buffer.from(iv!, "base64url"));
    d.setAuthTag(Buffer.from(tag!, "base64url"));
    return JSON.parse(Buffer.concat([d.update(Buffer.from(body!, "base64url")), d.final()]).toString("utf8")) as T;
  } catch { return null; }
}

/* ---------------------------------------------------------------- runtime */

interface Proc { child: ChildProcess; ready: Promise<void>; pending: Map<number, (m: Record<string, unknown>) => void>; last: number; key: string }
export interface FunctionHost {
  handle(o: { key: string; dir: string; route: string; env: Record<string, string>; req: IncomingMessage; res: ServerResponse; url: string; site?: string; log: (line: string) => void }): Promise<void>;
  stop(prefix?: string): void;
  count(): number;
}

export function createFunctionHost(o: { runnerPath: string; maxProcs?: number; idleMs?: number; timeoutMs?: number; maxBody?: number }): FunctionHost {
  if (!existsSync(o.runnerPath) || readFileSync(o.runnerPath, "utf8") !== RUNNER) { mkdirSync(dirname(o.runnerPath), { recursive: true }); writeFileSync(o.runnerPath, RUNNER); }
  const procs = new Map<string, Proc>();
  const maxProcs = o.maxProcs ?? 12, idleMs = o.idleMs ?? 300_000, timeoutMs = o.timeoutMs ?? 30_000, maxBody = o.maxBody ?? 6_000_000;
  let seq = 0;
  const sweep = setInterval(() => { const t = Date.now(); for (const p of procs.values()) if (t - p.last > idleMs && !p.pending.size) kill(p); }, Math.min(idleMs, 30_000));
  sweep.unref?.();
  function kill(p: Proc) { procs.delete(p.key); try { p.child.kill("SIGKILL"); } catch { /* gone */ } for (const f of p.pending.values()) f({ t: "error", message: "The function stopped" }); p.pending.clear(); }
  function start(key: string, dir: string, env: Record<string, string>, log: (l: string) => void): Proc {
    if (procs.size >= maxProcs) { const oldest = [...procs.values()].filter((p) => !p.pending.size).sort((a, b) => a.last - b.last)[0]; if (oldest) kill(oldest); }
    const child = spawn(process.execPath, ["--permission", `--allow-fs-read=${resolve(dir)}`, `--allow-fs-read=${resolve(o.runnerPath)}`, "--max-old-space-size=160", "--disable-proto=delete", resolve(o.runnerPath)], {
      cwd: dir, stdio: ["ignore", "pipe", "pipe", "ipc"], env: { ...env, NODE_ENV: "production", TZ: env.TZ ?? "UTC", PATH: "/usr/bin:/bin" },
    });
    const p: Proc = { child, pending: new Map(), last: Date.now(), key, ready: Promise.resolve() };
    p.ready = new Promise<void>((ok, bad) => {
      const t = setTimeout(() => bad(new Error("The function didn't start in 10 s")), 10_000);
      child.once("message", (m: { t?: string }) => { if (m?.t === "ready") { clearTimeout(t); ok(); } });
      child.once("exit", (c) => { clearTimeout(t); bad(new Error(`The function exited (${c})`)); });
    });
    p.ready.catch(() => {});
    child.on("message", (m: Record<string, unknown>) => { const f = p.pending.get(Number(m.id)); if (f) f(m); });
    const lines = (s: NodeJS.ReadableStream | null) => { let buf = ""; s?.on("data", (d) => { buf += String(d); const parts = buf.split("\n"); buf = parts.pop() ?? ""; for (const l of parts) if (l.trim()) log(l.slice(0, 2000)); }); };
    lines(child.stdout); lines(child.stderr);
    child.on("exit", () => { if (procs.get(key) === p) procs.delete(key); for (const f of p.pending.values()) f({ t: "error", message: "The function crashed" }); p.pending.clear(); });
    procs.set(key, p);
    return p;
  }
  return {
    count: () => procs.size,
    stop(prefix = "") { for (const p of [...procs.values()]) if (p.key.startsWith(prefix)) kill(p); },
    async handle({ key, dir, route, env, req, res, url, site, log }) {
      const file = resolve(dir, `${route}.mjs`);
      if (!file.startsWith(resolve(dir) + sep) || !existsSync(file)) { res.writeHead(404, { "Content-Type": "application/json" }); res.end(JSON.stringify({ error: "not_found" })); return; }
      const chunks: Buffer[] = []; let n = 0;
      if (req.method !== "GET" && req.method !== "HEAD") for await (const ch of req) { n += (ch as Buffer).length; if (n > maxBody) { res.writeHead(413, { "Content-Type": "application/json" }); res.end(JSON.stringify({ error: "too_big" })); return; } chunks.push(ch as Buffer); }
      let p = procs.get(key);
      if (!p || p.child.exitCode !== null) p = start(key, dir, env, log);
      try { await p.ready; } catch (e) { kill(p); res.writeHead(502, { "Content-Type": "application/json" }); res.end(JSON.stringify({ error: "function_failed", message: (e as Error).message })); log((e as Error).message); return; }
      p.last = Date.now();
      const id = ++seq;
      const headers: [string, string][] = [];
      for (const [k, v] of Object.entries(req.headers)) if (v !== undefined && !/^(connection|keep-alive|transfer-encoding|upgrade|host)$/i.test(k)) for (const x of Array.isArray(v) ? v : [v]) headers.push([k, x]);
      const t0 = Date.now();
      await new Promise<void>((done) => {
        let timer = setTimeout(() => fail("The function took too long (30 s)"), timeoutMs);
        let started = false;
        const finish = () => { clearTimeout(timer); p!.pending.delete(id); p!.last = Date.now(); done(); };
        const fail = (msg: string) => { if (!started) { res.writeHead(504, { "Content-Type": "application/json" }); res.end(JSON.stringify({ error: "function_failed", message: msg })); } else res.end(); log(`${req.method} /api/${route}: ${msg}`); finish(); };
        res.on("close", () => { if (p!.pending.has(id)) finish(); });
        p!.pending.set(id, (m) => {
          if (m.t === "head") {
            started = true;
            const hs = (m.headers as [string, string][]).filter(([k]) => !/^(content-length|transfer-encoding|connection)$/i.test(k));
            const grouped: Record<string, string | string[]> = {};
            for (const [k, v] of hs) { const had = grouped[k]; grouped[k] = had === undefined ? v : Array.isArray(had) ? [...had, v] : [had, v]; }
            res.writeHead(Number(m.status), grouped);
            const sse = hs.some(([k, v]) => k.toLowerCase() === "content-type" && v.includes("text/event-stream"));
            clearTimeout(timer); timer = setTimeout(() => fail("The function stopped answering"), sse ? 300_000 : timeoutMs);
          } else if (m.t === "chunk") { res.write(Buffer.from(String(m.b), "base64")); timer.refresh?.(); }
          else if (m.t === "end") { res.end(); log(`${req.method} /api/${route} ${res.statusCode} ${Date.now() - t0} ms`); finish(); }
          else if (m.t === "error") fail(String(m.message ?? "The function failed"));
        });
        p!.child.send({ t: "req", id, site: site ?? "", file, method: req.method ?? "GET", url, headers, body: chunks.length ? Buffer.concat(chunks).toString("base64") : "" });
      });
    },
  };
}
