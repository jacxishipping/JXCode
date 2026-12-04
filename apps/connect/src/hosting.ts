import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { createReadStream, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, extname, join, normalize, resolve, sep } from "node:path";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import type { IncomingMessage, ServerResponse } from "node:http";
import { unzipSync } from "fflate";
import { promises as dnsP } from "node:dns";
import { cleanJobs, cronMatches, type CronJob } from "./cron.ts";
import { Readable } from "node:stream";
import { cacheControl, compressible, isCompressedCopy, memoryCache, negotiate, precompress, rangeOf, type Purge } from "./cdn.ts";
import { buildFunctions, createFunctionHost, exportEnv, seal, unseal, type FunctionHost } from "./functions.ts";

/**
 * v1.1a Wren Hosting: one-click publish from the studio to this server. A site is <slug>.<WREN_SITES_DOMAIN>;
 * every publish is a deploy built here from the studio's React export, kept on disk, and either made live
 * (production) or given its own preview address (<slug>--<deploy>.<domain>). Older deploys can be made live again
 * (rollback). Sites can have a password.
 *
 * The build never runs project code: esbuild bundles src/main.tsx (Vite-compatible: import.meta.env, CSS, assets,
 * public/), and the per-page HTML that the export's scripts/seo.mjs would write is produced from its route list here.
 */

interface Db {
  exec(sql: string): void;
  prepare(sql: string): { run(...a: unknown[]): { changes: number | bigint }; get(...a: unknown[]): Record<string, unknown> | undefined; all(...a: unknown[]): Record<string, unknown>[] };
}
const err = (status: number, message: string) => Object.assign(new Error(message), { status });
const SLUG = /^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/;
const RESERVED = new Set(["www", "api", "app", "admin", "mail", "smtp", "connect", "wren", "studio", "static", "assets", "cdn", "status", "docs", "help", "support", "auth", "login", "oauth", "dashboard", "ns1", "ns2", "mx"]);
export const MAX_UPLOAD = 120_000_000;
const MAX_FILES = 6000;
const KEEP_DEPLOYS = 10;
/** Per-account storage for published sites (all deploys kept), MB. */
const QUOTA_MB = () => Number(process.env.WREN_HOSTING_QUOTA_MB) > 0 ? Number(process.env.WREN_HOSTING_QUOTA_MB) : 1024;

export interface Resolver { resolveCname(h: string): Promise<string[]>; resolveTxt(h: string): Promise<string[][]>; resolve4(h: string): Promise<string[]> }
export interface HostingOptions { dir: string; domain: string; cron?: boolean; toolchain?: string; now?: () => number; secret?: string; npm?: string; dns?: Resolver; functions?: { maxProcs?: number; idleMs?: number; timeoutMs?: number }; purge?: Purge | null; onPurge?: (sid: string, r: Awaited<ReturnType<Purge>>) => void }
export interface SiteDomain { domain: string; verified: boolean; primary: boolean; created: number; checked: number | null; records: { type: "CNAME" | "A" | "TXT"; name: string; value: string }[] }
export interface Site { id: string; project: string; name: string; slug: string; url: string; live: string | null; protected: boolean; created: number; updated: number; primary: string | null }
export interface Deploy { id: string; site: string; status: "building" | "ready" | "failed"; production: boolean; message: string; created: number; finished: number | null; files: number; bytes: number; url: string; log: string; notes: string[]; functions: string[]; needs: string[]; provided: string[] }

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp", ".avif": "image/avif", ".ico": "image/x-icon",
  ".woff": "font/woff", ".woff2": "font/woff2", ".ttf": "font/ttf", ".otf": "font/otf", ".mp4": "video/mp4", ".webm": "video/webm", ".mp3": "audio/mpeg", ".wav": "audio/wav",
  ".txt": "text/plain; charset=utf-8", ".xml": "application/xml; charset=utf-8", ".webmanifest": "application/manifest+json", ".pdf": "application/pdf", ".lottie": "application/zip", ".riv": "application/octet-stream",
};

export const slugify = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").replace(/-{2,}/g, "-").slice(0, 40).replace(/-+$/, "") || "site";

export function slugProblem(slug: string): string | null {
  if (!SLUG.test(slug)) return "Use 1–40 lower-case letters, numbers and dashes (not at the start or end)";
  if (slug.includes("--")) return "Two dashes in a row are kept for preview addresses";
  if (RESERVED.has(slug)) return `"${slug}" is reserved`;
  return null;
}

/* ---------------------------------------------------------------- build */

/** Pull the route list + 404 head out of the export's scripts/seo.mjs (data only, never run). */
export function seoRoutes(src: string): { routes: { path: string; head: string; lang?: string; dir?: string }[]; notFound: string } | null {
  const r = /const ROUTES = (\[[\s\S]*?\n\]);\nconst NOT_FOUND = ("(?:[^"\\]|\\.)*");/.exec(src);
  if (!r) return null;
  try { return { routes: JSON.parse(r[1]!), notFound: JSON.parse(r[2]!) }; } catch { return null; }
}

function safeJoin(root: string, rel: string): string | null {
  const p = normalize(rel).replace(/^([/\\])+/, "");
  if (!p || p.startsWith("..") || p.includes(`..${sep}`) || /^[a-zA-Z]:/.test(p)) return null;
  const full = resolve(root, p);
  return full === root || full.startsWith(root + sep) ? full : null;
}

/** Unpack an export zip into dir (no paths outside it, limits on count + size). */
export function unpack(zip: Uint8Array, dir: string): number {
  let files: Record<string, Uint8Array>;
  try { files = unzipSync(zip); } catch { throw err(400, "That isn't a zip file"); }
  const names = Object.keys(files).filter((n) => !n.endsWith("/"));
  if (names.length > MAX_FILES) throw err(413, `Too many files (${names.length}, up to ${MAX_FILES})`);
  // Exports are zipped in a top folder or flat: strip a shared top folder.
  const top = names.length && names.every((n) => n.includes("/") && n.split("/")[0] === names[0]!.split("/")[0]) && !names.includes("package.json") ? `${names[0]!.split("/")[0]}/` : "";
  let total = 0;
  mkdirSync(dir, { recursive: true });
  for (const n of names) {
    const rel = top ? n.slice(top.length) : n;
    if (rel.startsWith("node_modules/") || rel.startsWith(".git/")) continue;
    const full = safeJoin(dir, rel);
    if (!full) throw err(400, `Unsafe path in the zip: ${n}`);
    total += files[n]!.length;
    if (total > MAX_UPLOAD * 2) throw err(413, "The site is too big");
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, files[n]!);
  }
  return names.length;
}

/** VITE_* values from the export's .env (public by Vite's rules: they end up in the browser anyway). */
function publicEnv(work: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const f of [".env", ".env.production", ".env.local", ".env.production.local"]) {
    const p = join(work, f);
    if (!existsSync(p)) continue;
    for (const line of readFileSync(p, "utf8").split(/\r?\n/)) {
      const m = /^\s*(VITE_[A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
      if (m) out[m[1]!] = m[2]!.replace(/^(['"])(.*)\1$/, "$2");
    }
  }
  return out;
}

type Esbuild = { build(o: Record<string, unknown>): Promise<{ metafile: { outputs: Record<string, { entryPoint?: string; cssBundle?: string }> }; warnings: { text: string }[] }> };

/** Build an unpacked export into work/dist. Returns notes for the deploy log. */
export async function buildSite(work: string, nodeModules: string, log: (s: string) => void): Promise<{ notes: string[]; routes: string[] }> {
  const notes: string[] = [];
  const html = readFileSync(join(work, "index.html"), "utf8");
  const entryRel = /<script[^>]*type="module"[^>]*src="\/?([^"]+)"[^>]*><\/script>/.exec(html)?.[1];
  if (!entryRel || !existsSync(join(work, entryRel))) throw err(400, "index.html has no module entry (src/main.tsx)");
  const req = createRequire(join(nodeModules, "noop.js"));
  const esbuild = req("esbuild") as Esbuild;
  const env = { ...publicEnv(work), MODE: "production", PROD: true, DEV: false, SSR: false, BASE_URL: "/" };
  const dist = join(work, "dist");
  rmSync(dist, { recursive: true, force: true });
  const file = Object.fromEntries([".png", ".jpg", ".jpeg", ".gif", ".svg", ".webp", ".avif", ".ico", ".woff", ".woff2", ".ttf", ".otf", ".eot", ".mp4", ".webm", ".mp3", ".wav", ".pdf", ".lottie", ".riv", ".glb", ".gltf"].map((e) => [e, "file"]));
  log(`Bundling ${entryRel}`);
  const t0 = Date.now();
  const r = await esbuild.build({
    absWorkingDir: work, entryPoints: [join(work, entryRel)], bundle: true, outdir: join(dist, "assets"), publicPath: "/assets/",
    entryNames: "[name]-[hash]", assetNames: "[name]-[hash]", chunkNames: "chunk-[hash]", format: "esm", splitting: true, minify: true, target: ["es2020", "chrome90", "safari15", "firefox90"],
    jsx: "automatic", loader: { ...file, ".json": "json", ".txt": "text" }, nodePaths: [nodeModules], metafile: true, logLevel: "silent", legalComments: "none",
    define: { "import.meta.env": JSON.stringify(env), "process.env.NODE_ENV": '"production"' }, tsconfigRaw: { compilerOptions: { jsx: "react-jsx", useDefineForClassFields: true } },
  }).catch((e: { errors?: { text: string; location?: { file: string; line: number } }[] }) => {
    const list = (e.errors ?? []).slice(0, 8).map((x) => `${x.location ? `${x.location.file}:${x.location.line}: ` : ""}${x.text}`);
    throw err(422, list.length ? `Build failed:\n${list.join("\n")}` : `Build failed: ${String((e as Error).message ?? e)}`);
  });
  for (const w of r.warnings.slice(0, 5)) log(`warning: ${w.text}`);
  const out = Object.entries(r.metafile.outputs).find(([, o]) => o.entryPoint && resolve(work, o.entryPoint) === join(work, entryRel));
  if (!out) throw err(500, "The bundle has no entry");
  const jsUrl = `/${out[0].slice(out[0].indexOf("dist/") + 5).replace(/\\/g, "/")}`;
  const cssOut = out[1].cssBundle ?? Object.keys(r.metafile.outputs).find((k) => k.endsWith(".css"));
  const cssUrl = cssOut ? `/${cssOut.slice(cssOut.indexOf("dist/") + 5).replace(/\\/g, "/")}` : "";
  log(`Bundled in ${Date.now() - t0} ms`);
  if (existsSync(join(work, "public"))) cpSync(join(work, "public"), dist, { recursive: true });
  const page = html.replace(/\s*<script[^>]*type="module"[^>]*src="[^"]+"[^>]*><\/script>/, "")
    .replace("</head>", `${cssUrl ? `    <link rel="stylesheet" crossorigin href="${cssUrl}">\n` : ""}    <script type="module" crossorigin src="${jsUrl}"></script>\n  </head>`);
  writeFileSync(join(dist, "index.html"), page);
  const routes: string[] = [];
  const seoFile = join(work, "scripts", "seo.mjs");
  const seo = existsSync(seoFile) ? seoRoutes(readFileSync(seoFile, "utf8")) : null;
  const MARK = /<!--head-->[\s\S]*?<!--\/head-->/;
  if (seo && MARK.test(page)) {
    const withHead = (head: string, lang?: string, dir?: string) => { const o = page.replace(MARK, () => `<!--head-->\n${head}\n    <!--/head-->`); return lang ? o.replace(/<html[^>]*>/, `<html lang="${lang}"${dir === "rtl" ? ' dir="rtl"' : ""}>`) : o; };
    for (const rt of seo.routes) {
      const parts = rt.path.split("/").filter((s) => s && s !== "." && s !== "..").map((s) => { try { return decodeURIComponent(s); } catch { return s; } }).map((s) => s.replace(/[\\/:*?"<>|]/g, "-"));
      const f = parts.length ? join(dist, ...parts, "index.html") : join(dist, "index.html");
      mkdirSync(dirname(f), { recursive: true });
      writeFileSync(f, withHead(rt.head, rt.lang, rt.dir));
      routes.push(rt.path);
    }
    writeFileSync(join(dist, "404.html"), withHead(seo.notFound));
    log(`Wrote ${seo.routes.length} page${seo.routes.length === 1 ? "" : "s"} + 404.html`);
  } else notes.push("No per-page SEO list in the export: every address gets the home page's head");
  writeFileSync(join(dist, ".wren-routes.json"), JSON.stringify(routes));
  return { notes, routes };
}

/* ---------------------------------------------------------------- redirects */

interface Rule { from: string; to: string; status: number }
export function parseRedirects(text: string): Rule[] {
  return text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("#")).map((l) => l.split(/\s+/)).filter((p) => p.length >= 2 && p[0]!.startsWith("/"))
    .map(([from, to, st]) => ({ from: from!, to: to!, status: Number(String(st ?? "301").replace(/!$/, "")) || 301 })).slice(0, 2000);
}
export function matchRedirect(rules: Rule[], path: string): Rule | null {
  for (const r of rules) {
    if (r.status === 200) continue; // rewrites: the SPA handles them
    if (r.from === path || r.from === path.replace(/\/$/, "")) return r;
    if (r.from.endsWith("/*") && (path === r.from.slice(0, -2) || path.startsWith(r.from.slice(0, -1)))) return { ...r, to: r.to.replace(":splat", path.slice(r.from.length - 1)) };
  }
  return null;
}

/* ---------------------------------------------------------------- registry */

export async function createHosting(o: HostingOptions) {
  const now = o.now ?? Date.now;
  const domain = o.domain.trim().toLowerCase().replace(/^\*\./, "").replace(/\.$/, "");
  mkdirSync(o.dir, { recursive: true });
  const secretFile = join(o.dir, "cookie-secret");
  if (!o.secret && !existsSync(secretFile)) writeFileSync(secretFile, randomBytes(32).toString("hex"), { mode: 0o600 });
  const secret = o.secret ?? readFileSync(secretFile, "utf8").trim();
  let mod: { DatabaseSync: new (path: string) => Db };
  try {
    const emit = process.emitWarning;
    process.emitWarning = ((w: unknown, ...rest: unknown[]) => { if (String((w as { message?: string })?.message ?? w).includes("SQLite")) return; return (emit as (...a: unknown[]) => void).call(process, w, ...rest); }) as typeof process.emitWarning;
    mod = (await import("node:sqlite")) as unknown as typeof mod;
    process.emitWarning = emit;
  } catch { throw new Error("Wren Hosting needs Node 22.5 or newer (built-in SQLite)"); }
  const db = new mod.DatabaseSync(join(o.dir, "hosting.db"));
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS sites (id TEXT PRIMARY KEY, owner TEXT NOT NULL, project TEXT NOT NULL, name TEXT NOT NULL, slug TEXT NOT NULL UNIQUE, live TEXT, password TEXT NOT NULL DEFAULT '', created INTEGER NOT NULL, updated INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS deploys (id TEXT PRIMARY KEY, site TEXT NOT NULL, status TEXT NOT NULL, production INTEGER NOT NULL, message TEXT NOT NULL DEFAULT '', created INTEGER NOT NULL, finished INTEGER, files INTEGER NOT NULL DEFAULT 0, bytes INTEGER NOT NULL DEFAULT 0, log TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '[]');
    CREATE TABLE IF NOT EXISTS site_env (site TEXT NOT NULL, key TEXT NOT NULL, value TEXT NOT NULL, updated INTEGER NOT NULL, PRIMARY KEY (site, key));
    CREATE TABLE IF NOT EXISTS domains (domain TEXT PRIMARY KEY, site TEXT NOT NULL, token TEXT NOT NULL, verified INTEGER NOT NULL DEFAULT 0, is_primary INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL, checked INTEGER);
    CREATE INDEX IF NOT EXISTS sites_owner ON sites(owner);
    CREATE INDEX IF NOT EXISTS deploys_site ON deploys(site, created);
  `);
  for (const col of ["functions TEXT NOT NULL DEFAULT '[]'", "needs TEXT NOT NULL DEFAULT '[]'", "provided TEXT NOT NULL DEFAULT '[]'"]) { try { db.exec(`ALTER TABLE deploys ADD COLUMN ${col}`); } catch { /* already there */ } }
  // Short timeouts: a domain that doesn't answer quickly just isn't pointed here yet.
  const resolver: Resolver = o.dns ?? new dnsP.Resolver({ timeout: 2500, tries: 2 });
  const fnHost: FunctionHost = createFunctionHost({ runnerPath: join(o.dir, "runner", "runner.mjs"), ...(o.functions ?? {}) });
  const siteLogs = new Map<string, string[]>();
  const siteLog = (sid: string, line: string) => { const l = siteLogs.get(sid) ?? []; l.push(`${new Date(now()).toISOString().slice(5, 19).replace("T", " ")} ${line}`); if (l.length > 300) l.splice(0, l.length - 300); siteLogs.set(sid, l); };
  // Deploys left "building" by a restart can't finish.
  db.prepare("UPDATE deploys SET status = 'failed', log = log || ?, finished = ? WHERE status = 'building'").run("\nThe server restarted during the build: publish again.", now());

  const siteUrl = (slug: string) => (domain ? `https://${slug}.${domain}` : "");
  const depUrl = (slug: string, dep: string) => (domain ? `https://${slug}--${dep.slice(2, 10)}.${domain}` : "");
  /**
   * v1.2k: verified custom domains as a plain list (one per line) for servers whose web server can't issue
   * certificates on demand (nginx): a root timer (wren-domains, from enable-hosting.sh) reads it, gets a certificate
   * per domain and adds its nginx block. Wren Connect itself never needs root.
   */
  const writeTlsList = () => {
    try {
      const list = db.prepare("SELECT domain FROM domains WHERE verified = 1 ORDER BY domain").all().map((r: Record<string, unknown>) => String(r.domain)).filter((d: string) => /^[a-z0-9.-]+$/.test(d));
      const f = join(o.dir, "tls-domains.txt");
      writeFileSync(`${f}.tmp`, list.length ? `${list.join("\n")}\n` : "");
      renameSync(`${f}.tmp`, f);
    } catch { /* best effort: the list is rebuilt on the next change */ }
  };
  writeTlsList();
  const primaryOf = (sid: string) => (db.prepare("SELECT domain FROM domains WHERE site = ? AND verified = 1 AND is_primary = 1").get(sid)?.domain as string | undefined) ?? null;
  const siteRow = (r: Record<string, unknown>): Site => { const pd = primaryOf(String(r.id)); return { id: String(r.id), project: String(r.project), name: String(r.name), slug: String(r.slug), url: pd ? `https://${pd}` : siteUrl(String(r.slug)), live: (r.live as string | null) ?? null, protected: !!r.password, created: Number(r.created), updated: Number(r.updated), primary: pd }; };
  const depRow = (r: Record<string, unknown>, slug: string): Deploy => ({ id: String(r.id), site: String(r.site), status: r.status as Deploy["status"], production: !!r.production, message: String(r.message), created: Number(r.created), finished: (r.finished as number | null) ?? null, files: Number(r.files), bytes: Number(r.bytes), url: depUrl(slug, String(r.id)), log: String(r.log), notes: JSON.parse(String(r.notes)) as string[], functions: JSON.parse(String(r.functions ?? "[]")) as string[], needs: JSON.parse(String(r.needs ?? "[]")) as string[], provided: JSON.parse(String(r.provided ?? "[]")) as string[] });
  const own = (owner: string, id: string) => { const r = db.prepare("SELECT * FROM sites WHERE id = ?").get(id); if (!r || r.owner !== owner) throw err(404, "No such site"); return r; };
  const dirOf = (site: string, dep: string) => join(o.dir, "sites", site, dep);

  /* ---------- toolchain (esbuild + react), installed once next to the data */
  let toolchainP: Promise<string> | null = null;
  function toolchain(): Promise<string> {
    if (o.toolchain) return Promise.resolve(o.toolchain);
    return (toolchainP ??= (async () => {
      const root = join(o.dir, "toolchain");
      const nm = join(root, "node_modules");
      if (existsSync(join(nm, "esbuild")) && existsSync(join(nm, "react-dom"))) return nm;
      mkdirSync(root, { recursive: true });
      if (!existsSync(join(root, "package.json"))) writeFileSync(join(root, "package.json"), JSON.stringify({ name: "wren-hosting-toolchain", private: true }));
      const npm = o.npm ?? join(dirname(process.execPath), process.platform === "win32" ? "npm.cmd" : "npm");
      await new Promise<void>((ok, bad) => {
        const p = spawn(existsSync(npm) ? npm : "npm", ["install", "--no-audit", "--no-fund", "--omit=optional", "esbuild@0.27", "react@19", "react-dom@19"], { cwd: root, stdio: "ignore", env: { PATH: process.env.PATH ?? "", HOME: root } });
        p.on("error", bad);
        p.on("exit", (c) => (c === 0 ? ok() : bad(new Error(`npm install exited with ${c}`))));
      });
      return nm;
    })().catch((e) => { toolchainP = null; throw e; }));
  }

  /* ---------- one build at a time */
  let queue: Promise<void> = Promise.resolve();
  function runBuild(site: Record<string, unknown>, depId: string, zip: Uint8Array, production: boolean) {
    const sid = String(site.id);
    const lines: string[] = [];
    const log = (s: string) => { lines.push(`${new Date(now()).toISOString().slice(11, 19)} ${s}`); db.prepare("UPDATE deploys SET log = ? WHERE id = ?").run(lines.join("\n").slice(-20_000), depId); };
    queue = queue.then(async () => {
      const work = join(o.dir, "work", depId);
      try {
        rmSync(work, { recursive: true, force: true });
        const files = unpack(zip, work);
        log(`Unpacked ${files} files`);
        const nm = await toolchain();
        const { notes } = await buildSite(work, nm, log);
        const fns = await buildFunctions(work, join(work, "dist-fn"), nm, log);
        const { env, needs } = exportEnv(work);
        const dest = dirOf(sid, depId);
        rmSync(dest, { recursive: true, force: true });
        mkdirSync(dirname(dest), { recursive: true });
        cpSync(join(work, "dist"), dest, { recursive: true });
        const packed = precompress(dest);
        if (packed) log(`Compressed ${packed} copies (brotli + gzip) for faster loading`);
        if (fns.length) { cpSync(join(work, "dist-fn"), join(dest, ".fn"), { recursive: true }); writeFileSync(join(dest, ".fn-env"), seal(secret, env), { mode: 0o600 }); }
        // v2.1b scheduled workflows: Wren Hosting runs them itself (wren-crons.json from the export).
        const cronFile = join(work, "wren-crons.json");
        if (fns.length && existsSync(cronFile)) {
          let jobs: CronJob[] = []; try { jobs = cleanJobs(JSON.parse(readFileSync(cronFile, "utf8"))); } catch { /* bad file: no jobs */ }
          if (jobs.length) { writeFileSync(join(dest, ".crons.json"), JSON.stringify(jobs)); log(`Scheduled ${jobs.length} job${jobs.length === 1 ? "" : "s"}: ${jobs.map((j) => `${j.path} (${j.schedule} UTC)`).join(", ")}`); }
        }
        db.prepare("UPDATE deploys SET functions = ?, needs = ?, provided = ? WHERE id = ?").run(JSON.stringify(fns), JSON.stringify(fns.length ? needs : []), JSON.stringify(Object.keys(env)), depId);
        let count = 0, bytes = 0;
        const walk = (d: string) => { for (const f of readdirSync(d)) { if (f.startsWith(".fn") || isCompressedCopy(f, d)) continue; const p = join(d, f); const st = statSync(p); if (st.isDirectory()) walk(p); else { count++; bytes += st.size; } } };
        walk(dest);
        log(`Ready: ${count} files, ${Math.round(bytes / 1024)} KB`);
        db.prepare("UPDATE deploys SET status = 'ready', finished = ?, files = ?, bytes = ?, notes = ? WHERE id = ?").run(now(), count, bytes, JSON.stringify(notes), depId);
        if (production) { db.prepare("UPDATE sites SET live = ?, updated = ? WHERE id = ?").run(depId, now(), sid); purgeSite(sid); }
        prune(sid);
      } catch (e) {
        log((e as Error).message);
        db.prepare("UPDATE deploys SET status = 'failed', finished = ? WHERE id = ?").run(now(), depId);
      } finally { rmSync(work, { recursive: true, force: true }); }
    });
    return queue;
  }
  /** v2.5b Tell the CDN in front (if any) to drop this site's pages: its Wren address + every verified domain. */
  const hot = memoryCache();
  function purgeSite(sid: string, dep?: string | null): void {
    if (!o.purge) return;
    const s = db.prepare("SELECT slug, live FROM sites WHERE id = ?").get(sid);
    if (!s) return;
    const hosts = [`${String(s.slug)}.${domain}`, ...db.prepare("SELECT domain FROM domains WHERE site = ? AND verified = 1").all(sid).map((r) => String(r.domain))];
    let paths = ["/", "/404.html"];
    const d = dep ?? (s.live as string | null);
    if (d) { try { paths = [...new Set([...paths, ...(JSON.parse(readFileSync(join(dirOf(sid, d), ".wren-routes.json"), "utf8")) as string[])])]; } catch { /* no route list */ } }
    void o.purge(hosts, paths).then((r) => o.onPurge?.(sid, r), () => undefined);
  }
  /** Keep the newest deploys (and whatever is live). */
  function prune(sid: string) {
    const live = db.prepare("SELECT live FROM sites WHERE id = ?").get(sid)?.live;
    const old = db.prepare("SELECT id FROM deploys WHERE site = ? ORDER BY created DESC").all(sid).slice(KEEP_DEPLOYS).map((r) => String(r.id)).filter((id) => id !== live);
    for (const id of old) { rmSync(dirOf(sid, id), { recursive: true, force: true }); db.prepare("DELETE FROM deploys WHERE id = ?").run(id); }
  }

  /* ---------- passwords */
  const hashPw = (pw: string) => { const salt = randomBytes(16).toString("hex"); return `${salt}:${scryptSync(pw, salt, 32).toString("hex")}`; };
  const pwOk = (stored: string, pw: string) => { const [salt, h] = stored.split(":"); if (!salt || !h) return false; const a = Buffer.from(h, "hex"), b = scryptSync(pw, salt, 32); return a.length === b.length && timingSafeEqual(a, b); };
  const cookieFor = (sid: string, stored: string) => createHmac("sha256", secret).update(`${sid}:${stored}`).digest("base64url");

  /* ---------- serving */
  function lookup(host: string): { site: Record<string, unknown>; dep: string; preview: boolean; custom?: boolean } | null {
    if (!domain) return null;
    const h = host.toLowerCase().replace(/:\d+$/, "").replace(/\.$/, "");
    if (!h.endsWith(`.${domain}`)) {
      const d = db.prepare("SELECT site FROM domains WHERE domain = ? AND verified = 1").get(h);
      const site = d ? db.prepare("SELECT * FROM sites WHERE id = ?").get(d.site) : undefined;
      return site ? { site, dep: site.live ? String(site.live) : "", preview: false, custom: true } : null;
    }
    const label = h.slice(0, -domain.length - 1);
    if (label.includes(".")) return null;
    const [slug, short] = label.split("--") as [string, string | undefined];
    const site = db.prepare("SELECT * FROM sites WHERE slug = ?").get(slug);
    if (!site) return null;
    if (short) {
      const d = db.prepare("SELECT id FROM deploys WHERE site = ? AND status = 'ready' AND substr(id, 3, 8) = ?").get(site.id, short);
      return d ? { site, dep: String(d.id), preview: true } : null;
    }
    return site.live ? { site, dep: String(site.live), preview: false } : { site, dep: "", preview: false };
  }
  const cache = new Map<string, { rules: Rule[]; routes: Set<string> | null }>();
  function meta(root: string) {
    let m = cache.get(root);
    if (!m) {
      const rf = join(root, "_redirects"), rt = join(root, ".wren-routes.json");
      let routes: Set<string> | null = null;
      try { const list = JSON.parse(readFileSync(rt, "utf8")) as string[]; routes = list.length ? new Set(list) : null; } catch { routes = null; }
      m = { rules: existsSync(rf) ? parseRedirects(readFileSync(rf, "utf8")) : [], routes };
      if (cache.size > 300) cache.clear();
      cache.set(root, m);
    }
    return m;
  }
  const lockedPage = (name: string, bad: boolean) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(name)}</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;font:16px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;background:#f2f2f7;color:#1c1c1e}form{background:#fff;padding:28px;border-radius:20px;box-shadow:0 10px 40px rgba(0,0,0,.08);width:min(340px,86vw);display:grid;gap:12px}h1{font-size:20px;margin:0}p{margin:0;color:#6e6e73;font-size:14px}input{font:inherit;padding:11px 14px;border-radius:12px;border:0;background:rgba(120,120,128,.12)}button{font:inherit;font-weight:600;padding:11px;border:0;border-radius:12px;background:#0a84ff;color:#fff;cursor:pointer}.bad{color:#ff3b30}</style></head><body><form method="post" action="/__wren/unlock"><h1>${esc(name)}</h1><p${bad ? ' class="bad"' : ""}>${bad ? "That password isn't right." : "This site is private. Enter the password to continue."}</p><input type="password" name="password" autocomplete="current-password" aria-label="Password" autofocus required><button>Continue</button></form></body></html>`;
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

  /** A site's own scheduler key: stable, never stored, different per site. Owners can still set their own. */
  const cronSecret = (sid: string) => createHmac("sha256", secret).update(`cron:${sid}`).digest("hex");
  /** v2.6a the key that signs a site's agent sign-ins (its members connecting Claude, Cursor…). Same idea as cronSecret. */
  const mcpAuthSecret = (sid: string) => createHmac("sha256", secret).update(`mcp-auth:${sid}`).digest("hex");
  function fnEnv(sid: string, dep: string): Record<string, string> {
    const own = siteEnv(sid);
    return { ...(unseal<Record<string, string>>(secret, readFileSync(join(dirOf(sid, dep), ".fn-env"), "utf8")) ?? {}), ...own, CRON_SECRET: own.CRON_SECRET || cronSecret(sid), MCP_AUTH_SECRET: own.MCP_AUTH_SECRET || mcpAuthSecret(sid) };
  }
  /** Calls a site's function from inside (the scheduler): a stand-in request + response, same sandboxed runner. */
  async function callInside(sid: string, dep: string, slug: string, path: string, headers: Record<string, string>): Promise<{ status: number; body: string; ms: number }> {
    const fnDir = join(dirOf(sid, dep), ".fn");
    const route = path.replace(/^\/api\//, "");
    const req = Object.assign(Readable.from([]), { method: "POST", url: path, headers: { ...headers, "content-type": "application/json", "user-agent": "Wren Hosting scheduler" } }) as unknown as IncomingMessage;
    const chunks: Buffer[] = []; const t0 = Date.now();
    let status = 0; const listeners: (() => void)[] = [];
    const res = {
      statusCode: 200, headersSent: false,
      writeHead(st: number) { status = st; this.statusCode = st; this.headersSent = true; return this; },
      write(b: Buffer | string) { chunks.push(Buffer.from(b)); return true; },
      end(b?: Buffer | string) { if (b) chunks.push(Buffer.from(b)); for (const f of listeners.splice(0)) f(); return this; },
      on(ev: string, f: () => void) { if (ev === "close") listeners.push(f); return this; },
    } as unknown as ServerResponse;
    const origin = `https://${slug}.${o.domain || "site.local"}`;
    await fnHost.handle({ key: `${sid}:${dep}`, dir: fnDir, route, env: fnEnv(sid, dep), req, res, url: `${origin}${path}`, site: origin, log: (l) => siteLog(sid, l) });
    return { status: status || res.statusCode, body: Buffer.concat(chunks).toString("utf8").slice(0, 2000), ms: Date.now() - t0 };
  }
  /** Runs every live site's jobs that are due at this minute (UTC). Returns what ran, for logs + tests. */
  async function runDue(at: Date): Promise<{ site: string; path: string; status: number }[]> {
    const ran: { site: string; path: string; status: number }[] = [];
    for (const r of db.prepare("SELECT id, slug, live FROM sites WHERE live IS NOT NULL").all()) {
      const sid = String(r.id), dep = String(r.live), file = join(dirOf(sid, dep), ".crons.json");
      if (!existsSync(file)) continue;
      let jobs: CronJob[] = []; try { jobs = cleanJobs(JSON.parse(readFileSync(file, "utf8"))); } catch { continue; }
      for (const j of jobs.filter((x) => cronMatches(x.schedule, at))) {
        const key = `${sid}${j.path}`;
        if (cronBusy.has(key)) { siteLog(sid, `Schedule ${j.path}: still running from last time, skipped`); continue; }
        cronBusy.add(key);
        try {
          const out = await callInside(sid, dep, String(r.slug), j.path, { authorization: `Bearer ${fnEnv(sid, dep).CRON_SECRET}` });
          siteLog(sid, `Schedule ${j.path}: ${out.status} in ${out.ms} ms`);
          ran.push({ site: sid, path: j.path, status: out.status });
        } catch (e) { siteLog(sid, `Schedule ${j.path} failed: ${(e as Error).message}`); ran.push({ site: sid, path: j.path, status: 0 }); }
        finally { cronBusy.delete(key); }
      }
    }
    return ran;
  }
  const cronBusy = new Set<string>();
  let lastMinute = Math.floor(now() / 60_000);
  const cronTimer = o.cron === false ? null : setInterval(() => {
    const m = Math.floor(now() / 60_000);
    if (m === lastMinute) return;
    lastMinute = m;
    void runDue(new Date(m * 60_000)).catch(() => {});
  }, 10_000);
  cronTimer?.unref?.();

  function siteEnv(sid: string): Record<string, string> {
    const out: Record<string, string> = {};
    for (const r of db.prepare("SELECT key, value FROM site_env WHERE site = ?").all(sid)) { const v = unseal<string>(secret, String(r.value)); if (v !== null) out[String(r.key)] = v; }
    return out;
  }
  const DOMAIN = /^(?=.{4,253}$)(?!-)[a-z0-9-]{1,63}(?<!-)(\.(?!-)[a-z0-9-]{1,63}(?<!-))+$/;
  const cleanDomain = (d: string) => d.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/[/?#].*$/, "").replace(/:\d+$/, "").replace(/\.$/, "");
  const isApex = (d: string) => d.split(".").length === 2 || /\.(co|com|org|net|gov|ac|edu)\.[a-z]{2}$/.test(d) && d.split(".").length === 3;
  async function recordsFor(d: string, slug: string, token: string): Promise<SiteDomain["records"]> {
    const target = `${slug}.${domain}`;
    const out: SiteDomain["records"] = [];
    if (isApex(d)) {
      const ips = await resolver.resolve4(target).catch(() => [] as string[]);
      out.push({ type: "A", name: d, value: ips[0] ?? "(this server's IP address)" });
    } else out.push({ type: "CNAME", name: d, value: target });
    out.push({ type: "TXT", name: `_wren-verify.${d}`, value: `wren-site=${token}` });
    return out;
  }
  async function domainRow(r: Record<string, unknown>, slug: string): Promise<SiteDomain> {
    return { domain: String(r.domain), verified: !!r.verified, primary: !!r.is_primary, created: Number(r.created), checked: (r.checked as number | null) ?? null, records: await recordsFor(String(r.domain), slug, String(r.token)) };
  }
  async function verify(d: string, slug: string, token: string): Promise<boolean> {
    const target = `${slug}.${domain}`;
    const [txt, cname, mine, theirs] = await Promise.all([
      resolver.resolveTxt(`_wren-verify.${d}`).catch(() => [] as string[][]), resolver.resolveCname(d).catch(() => [] as string[]),
      resolver.resolve4(target).catch(() => [] as string[]), resolver.resolve4(d).catch(() => [] as string[]),
    ]);
    if (txt.some((parts) => parts.join("") === `wren-site=${token}`)) return true;
    if (cname.some((c) => c.toLowerCase().replace(/\.$/, "") === target)) return true;
    return mine.length > 0 && theirs.length > 0 && theirs.every((ip) => mine.includes(ip));
  }

  async function serve(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    const hit = lookup(String(req.headers.host ?? ""));
    if (!hit) return false;
    const url = new URL(req.url ?? "/", "http://site.local");
    const base = { "X-Content-Type-Options": "nosniff", "Referrer-Policy": "strict-origin-when-cross-origin", ...(hit.preview ? { "X-Robots-Tag": "noindex" } : {}) };
    const sid = String(hit.site.id);
    // The site's own domain is the address: its Wren address forwards there (previews stay put).
    const primary = !hit.preview && !hit.custom ? primaryOf(sid) : null;
    if (primary && !url.pathname.startsWith("/api/")) { res.writeHead(301, { ...base, "Cache-Control": "public, max-age=0, s-maxage=60", Location: `https://${primary}${url.pathname}${url.search}` }); res.end(); return true; }
    // Server functions (their own auth; webhooks must reach them even on password-protected sites).
    // v2.6a agents discover a site's member sign-in at the root /.well-known addresses (MCP authorization spec).
    const wellKnown = !!hit.dep && /^\/\.well-known\/(oauth-protected-resource|oauth-authorization-server|openid-configuration)(\/.*)?$/.test(url.pathname) && existsSync(join(dirOf(sid, hit.dep), ".fn", "mcp-auth", "metadata.mjs"));
    if (hit.dep && (url.pathname.startsWith("/api/") || wellKnown)) {
      const fnDir = join(dirOf(sid, hit.dep), ".fn");
      const route = wellKnown ? "mcp-auth/metadata" : url.pathname.slice(5).replace(/\/+$/, "");
      if (existsSync(fnDir) && /^[A-Za-z0-9_-]+(\/[A-Za-z0-9_-]+)*$/.test(route)) {
        const env = fnEnv(sid, hit.dep);
        const origin = `https://${String(req.headers.host ?? "site.local").replace(/:\d+$/, "")}`;
        await fnHost.handle({ key: `${sid}:${hit.dep}`, dir: fnDir, route, env, req, res, url: `${origin}${url.pathname}${url.search}`, site: origin, log: (l) => siteLog(sid, l) });
        return true;
      }
    }
    const pw = String(hit.site.password ?? "");
    if (pw) {
      const want = cookieFor(String(hit.site.id), pw);
      if (url.pathname === "/__wren/unlock" && req.method === "POST") {
        let body = ""; for await (const ch of req) { body += ch; if (body.length > 4000) break; }
        const given = new URLSearchParams(body).get("password") ?? "";
        if (pwOk(pw, given)) { res.writeHead(303, { ...base, Location: "/", "Set-Cookie": `wren_site=${want}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=2592000`, "Cache-Control": "no-store" }); res.end(); return true; }
        res.writeHead(401, { ...base, "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" }); res.end(lockedPage(String(hit.site.name), true)); return true;
      }
      const cookie = /(?:^|;\s*)wren_site=([^;]+)/.exec(String(req.headers.cookie ?? ""))?.[1] ?? "";
      if (!(cookie.length === want.length && timingSafeEqual(Buffer.from(cookie), Buffer.from(want)))) {
        res.writeHead(401, { ...base, "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" }); res.end(lockedPage(String(hit.site.name), false)); return true;
      }
    }
    if (!hit.dep) { res.writeHead(404, { ...base, "Content-Type": "text/html; charset=utf-8" }); res.end(`<!doctype html><meta charset="utf-8"><title>Not published yet</title><p style="font:16px system-ui;padding:40px">${esc(String(hit.site.name))} isn't published yet.</p>`); return true; }
    if (req.method !== "GET" && req.method !== "HEAD") { res.writeHead(405, { ...base, Allow: "GET, HEAD" }); res.end(); return true; }
    const root = dirOf(String(hit.site.id), hit.dep);
    let path: string;
    try { path = decodeURIComponent(url.pathname); } catch { res.writeHead(400, base); res.end(); return true; }
    const m = meta(root);
    const rd = matchRedirect(m.rules, path);
    if (rd) { res.writeHead(rd.status >= 300 && rd.status < 400 ? rd.status : 301, { ...base, ...cacheControl({ immutable: false, html: true, private: !!pw, preview: hit.preview, status: 301 }), Location: rd.to }); res.end(); return true; }
    const send = (file: string, status = 200) => {
      const ext = extname(file).toLowerCase();
      const immutable = file.startsWith(join(root, "assets") + sep);
      // v2.5b brotli/gzip copies made at publish, byte ranges (video seeking, CDN fetches), edge-friendly cache rules.
      const pick = negotiate(file, String(req.headers["accept-encoding"] ?? ""));
      const st = statSync(pick.path);
      const etag = `"${st.size.toString(36)}-${Math.floor(st.mtimeMs).toString(36)}${pick.encoding ? `-${pick.encoding}` : ""}"`;
      const head: Record<string, string> = { ...base, "Content-Type": TYPES[ext] ?? "application/octet-stream", ETag: etag, "Last-Modified": new Date(st.mtimeMs).toUTCString(), "Accept-Ranges": pick.encoding ? "none" : "bytes", ...cacheControl({ immutable, html: ext === ".html", private: !!pw, preview: hit.preview, status }) };
      if (compressible(file)) head.Vary = "Accept-Encoding";
      if (pick.encoding) head["Content-Encoding"] = pick.encoding;
      const inm = String(req.headers["if-none-match"] ?? "");
      if (status === 200 && inm && inm.split(/\s*,\s*/).some((t) => t === etag || t === `W/${etag}` || t === "*")) { const { "Content-Type": _t, ...rest } = head; res.writeHead(304, rest); res.end(); return true; }
      const range = status === 200 && !pick.encoding ? rangeOf(req.headers.range, st.size) : null;
      if (range === "bad") { res.writeHead(416, { ...base, "Content-Range": `bytes */${st.size}` }); res.end(); return true; }
      if (range) {
        res.writeHead(206, { ...head, "Content-Range": `bytes ${range.start}-${range.end}/${st.size}`, "Content-Length": String(range.end - range.start + 1) });
        if (req.method === "HEAD") { res.end(); return true; }
        if (st.size <= 2_000_000) res.end(hot.read(pick.path, st.size, st.mtimeMs).subarray(range.start, range.end + 1));
        else createReadStream(pick.path, { start: range.start, end: range.end }).pipe(res);
        return true;
      }
      res.writeHead(status, { ...head, "Content-Length": String(st.size) });
      if (req.method === "HEAD") { res.end(); return true; }
      if (st.size <= 2_000_000) res.end(hot.read(pick.path, st.size, st.mtimeMs));
      else createReadStream(pick.path).pipe(res);
      return true;
    };
    const rel = path.replace(/^\/+/, "");
    if (rel === ".wren-routes.json" || rel.split("/").some((s) => s.startsWith(".") && s !== ".well-known")) { const nf = join(root, "404.html"); return existsSync(nf) ? send(nf, 404) : (res.writeHead(404, base), res.end(), true); }
    const direct = rel ? safeJoin(root, rel) : join(root, "index.html");
    if (direct && existsSync(direct) && statSync(direct).isFile()) return send(direct);
    const asDir = direct && safeJoin(root, join(rel, "index.html"));
    if (asDir && existsSync(asDir)) return send(asDir);
    // An address the app knows (dynamic routes too) gets the app; anything else the 404 page.
    const known = !m.routes || [...m.routes].some((r) => routeMatches(r, path));
    if (!extname(rel) && known) return send(join(root, "index.html"));
    const nf = join(root, "404.html");
    if (existsSync(nf)) return send(nf, 404);
    if (!extname(rel)) return send(join(root, "index.html"));
    res.writeHead(404, base); res.end(); return true;
  }

  return {
    domain,
    enabled: !!domain,
    list(owner: string, project?: string) { return (project ? db.prepare("SELECT * FROM sites WHERE owner = ? AND project = ? ORDER BY created").all(owner, project) : db.prepare("SELECT * FROM sites WHERE owner = ? ORDER BY updated DESC").all(owner)).map(siteRow); },
    slugFree(slug: string) { const p = slugProblem(slug); if (p) return { ok: false, message: p }; return db.prepare("SELECT 1 FROM sites WHERE slug = ?").get(slug) ? { ok: false, message: "That address is taken" } : { ok: true }; },
    create(owner: string, b: { project?: unknown; name?: unknown; slug?: unknown }): Site {
      if (!domain) throw err(503, "Hosting isn't set up on this server yet (WREN_SITES_DOMAIN)");
      const name = String(b.name ?? "").trim().slice(0, 80) || "My site";
      const project = String(b.project ?? "").slice(0, 80);
      if (!project) throw err(400, "Which project?");
      if (Number(db.prepare("SELECT COUNT(*) AS n FROM sites WHERE owner = ?").get(owner)!.n) >= 50) throw err(429, "50 sites per account for now");
      let slug = b.slug ? String(b.slug).toLowerCase() : slugify(name);
      if (b.slug) { const p = slugProblem(slug); if (p) throw err(400, p); if (db.prepare("SELECT 1 FROM sites WHERE slug = ?").get(slug)) throw err(409, "That address is taken"); }
      else { const base = slugProblem(slug) ? `site-${slug}`.slice(0, 40).replace(/-+$/, "") : slug; slug = base; for (let i = 2; db.prepare("SELECT 1 FROM sites WHERE slug = ?").get(slug); i++) slug = `${base.slice(0, 36)}-${i}`; }
      const id = `st${randomBytes(9).toString("base64url").toLowerCase().replace(/[^a-z0-9]/g, "")}`.slice(0, 16).padEnd(16, "0");
      db.prepare("INSERT INTO sites (id, owner, project, name, slug, created, updated) VALUES (?, ?, ?, ?, ?, ?, ?)").run(id, owner, project, name, slug, now(), now());
      return siteRow(db.prepare("SELECT * FROM sites WHERE id = ?").get(id)!);
    },
    update(owner: string, id: string, b: { name?: unknown; slug?: unknown; password?: unknown }): Site {
      const s = own(owner, id);
      const visible = (b.slug !== undefined && b.slug !== s.slug) || b.password !== undefined;
      if (visible) purgeSite(id);
      if (b.slug !== undefined && b.slug !== s.slug) {
        const slug = String(b.slug).toLowerCase(); const p = slugProblem(slug); if (p) throw err(400, p);
        if (db.prepare("SELECT 1 FROM sites WHERE slug = ? AND id != ?").get(slug, id)) throw err(409, "That address is taken");
        db.prepare("UPDATE sites SET slug = ? WHERE id = ?").run(slug, id);
      }
      if (b.name !== undefined) db.prepare("UPDATE sites SET name = ? WHERE id = ?").run(String(b.name).trim().slice(0, 80) || String(s.name), id);
      if (b.password !== undefined) {
        const pw = b.password === null || b.password === "" ? "" : String(b.password);
        if (pw && pw.length < 6) throw err(400, "Use at least 6 characters");
        db.prepare("UPDATE sites SET password = ? WHERE id = ?").run(pw ? hashPw(pw) : "", id);
      }
      db.prepare("UPDATE sites SET updated = ? WHERE id = ?").run(now(), id);
      if (visible) purgeSite(id);
      return siteRow(db.prepare("SELECT * FROM sites WHERE id = ?").get(id)!);
    },
    remove(owner: string, id: string) {
      own(owner, id);
      purgeSite(id);
      fnHost.stop(`${id}:`);
      db.prepare("DELETE FROM deploys WHERE site = ?").run(id);
      db.prepare("DELETE FROM site_env WHERE site = ?").run(id);
      db.prepare("DELETE FROM domains WHERE site = ?").run(id);
      db.prepare("DELETE FROM sites WHERE id = ?").run(id);
      writeTlsList();
      rmSync(join(o.dir, "sites", id), { recursive: true, force: true });
      return { ok: true };
    },
    deploy(owner: string, id: string, zip: Uint8Array, opts: { production: boolean; message?: string }): Deploy {
      const s = own(owner, id);
      if (zip.length < 22 || zip[0] !== 0x50 || zip[1] !== 0x4b) throw err(400, "Upload the export as a .zip");
      if (db.prepare("SELECT 1 FROM deploys WHERE site = ? AND status = 'building'").get(id)) throw err(409, "A publish is already building for this site");
      // Fair use: a couple of builds per account at a time, a capped queue, and a storage quota per account.
      const mine = Number(db.prepare("SELECT COUNT(*) AS n FROM deploys d JOIN sites s ON s.id = d.site WHERE s.owner = ? AND d.status = 'building'").get(owner)?.n ?? 0);
      if (mine >= 2) throw err(429, "You already have 2 publishes building: wait for them to finish");
      if (Number(db.prepare("SELECT COUNT(*) AS n FROM deploys WHERE status = 'building'").get()?.n ?? 0) >= 20) throw err(503, "Wren Hosting is busy right now: try again in a minute");
      const used = Number(db.prepare("SELECT COALESCE(SUM(d.bytes), 0) AS b FROM deploys d JOIN sites s ON s.id = d.site WHERE s.owner = ?").get(owner)?.b ?? 0);
      if (used + zip.length > QUOTA_MB() * 1_048_576) throw err(413, `Your sites use ${Math.round(used / 1_048_576)} MB of your ${QUOTA_MB()} MB: delete old sites to publish more`);
      const dep = `dp${createHash("sha256").update(`${id}:${now()}:${randomBytes(8).toString("hex")}`).digest("hex").slice(0, 14)}`;
      db.prepare("INSERT INTO deploys (id, site, status, production, message, created) VALUES (?, ?, 'building', ?, ?, ?)").run(dep, id, opts.production ? 1 : 0, String(opts.message ?? "").slice(0, 200), now());
      void runBuild(s, dep, zip, opts.production);
      return depRow(db.prepare("SELECT * FROM deploys WHERE id = ?").get(dep)!, String(s.slug));
    },
    deploys(owner: string, id: string): Deploy[] { const s = own(owner, id); return db.prepare("SELECT * FROM deploys WHERE site = ? ORDER BY created DESC").all(id).map((r) => depRow(r, String(s.slug))); },
    deployOf(owner: string, id: string, dep: string): Deploy { const s = own(owner, id); const r = db.prepare("SELECT * FROM deploys WHERE id = ? AND site = ?").get(dep, id); if (!r) throw err(404, "No such deploy"); return depRow(r, String(s.slug)); },
    /** Make a ready deploy the live one (publish a preview, or roll back). */
    promote(owner: string, id: string, dep: string): Site {
      own(owner, id);
      const r = db.prepare("SELECT status FROM deploys WHERE id = ? AND site = ?").get(dep, id);
      if (!r) throw err(404, "No such deploy");
      if (r.status !== "ready") throw err(409, "Only finished deploys can go live");
      db.prepare("UPDATE sites SET live = ?, updated = ? WHERE id = ?").run(dep, now(), id);
      purgeSite(id, dep);
      return siteRow(db.prepare("SELECT * FROM sites WHERE id = ?").get(id)!);
    },
    unpublish(owner: string, id: string): Site { own(owner, id); purgeSite(id); db.prepare("UPDATE sites SET live = NULL, updated = ? WHERE id = ?").run(now(), id); return siteRow(db.prepare("SELECT * FROM sites WHERE id = ?").get(id)!); },
    env(owner: string, id: string) {
      own(owner, id);
      const keys = db.prepare("SELECT key, updated FROM site_env WHERE site = ? ORDER BY key").all(id).map((r) => ({ key: String(r.key), updated: Number(r.updated) }));
      const s = db.prepare("SELECT live FROM sites WHERE id = ?").get(id);
      const last = s?.live ? db.prepare("SELECT needs, provided FROM deploys WHERE id = ?").get(s.live) : db.prepare("SELECT needs, provided FROM deploys WHERE site = ? AND status = 'ready' ORDER BY created DESC").get(id);
      const needs = JSON.parse(String(last?.needs ?? "[]")) as string[], provided = JSON.parse(String(last?.provided ?? "[]")) as string[];
      return { keys, needs, fromExport: provided, missing: needs.filter((k) => !provided.includes(k) && !keys.some((x) => x.key === k)) };
    },
    setEnv(owner: string, id: string, vars: Record<string, unknown>) {
      own(owner, id);
      for (const [k, v] of Object.entries(vars ?? {})) {
        if (!/^[A-Za-z_][A-Za-z0-9_]{0,99}$/.test(k)) throw err(400, `"${k}" isn't a valid variable name`);
        if (/^(NODE_OPTIONS|NODE_PATH|PATH|LD_PRELOAD|WREN_SITE_URL)$/.test(k)) throw err(400, `${k} can't be set`);
        if (v === null || v === undefined || v === "") db.prepare("DELETE FROM site_env WHERE site = ? AND key = ?").run(id, k);
        else { const val = String(v); if (val.length > 32_000) throw err(400, `${k} is too long`); db.prepare("INSERT OR REPLACE INTO site_env (site, key, value, updated) VALUES (?, ?, ?, ?)").run(id, k, seal(secret, val), now()); }
      }
      fnHost.stop(`${id}:`);
      return this.env(owner, id);
    },
    logs(owner: string, id: string) { own(owner, id); return siteLogs.get(id) ?? []; },
    async domains(owner: string, id: string): Promise<SiteDomain[]> { const s = own(owner, id); return Promise.all(db.prepare("SELECT * FROM domains WHERE site = ? ORDER BY created").all(id).map((r) => domainRow(r, String(s.slug)))); },
    async addDomain(owner: string, id: string, raw: string): Promise<SiteDomain> {
      const s = own(owner, id);
      const d = cleanDomain(raw);
      if (!DOMAIN.test(d)) throw err(400, "That doesn't look like a domain (like example.com or www.example.com)");
      if (domain && (d === domain || d.endsWith(`.${domain}`))) throw err(400, `Addresses on ${domain} are set with the site's address instead`);
      const have = db.prepare("SELECT site FROM domains WHERE domain = ?").get(d);
      if (have) throw err(409, have.site === id ? "Already added" : "That domain is connected to another site");
      if (Number(db.prepare("SELECT COUNT(*) AS n FROM domains WHERE site = ?").get(id)!.n) >= 10) throw err(429, "Up to 10 domains per site");
      const token = randomBytes(12).toString("hex");
      const first = !db.prepare("SELECT 1 FROM domains WHERE site = ?").get(id);
      db.prepare("INSERT INTO domains (domain, site, token, is_primary, created) VALUES (?, ?, ?, ?, ?)").run(d, id, token, first ? 1 : 0, now());
      if (await verify(d, String(s.slug), token)) db.prepare("UPDATE domains SET verified = 1, checked = ? WHERE domain = ?").run(now(), d);
      writeTlsList();
      return domainRow(db.prepare("SELECT * FROM domains WHERE domain = ?").get(d)!, String(s.slug));
    },
    async checkDomain(owner: string, id: string, d: string): Promise<SiteDomain> {
      const s = own(owner, id);
      const r = db.prepare("SELECT * FROM domains WHERE domain = ? AND site = ?").get(d, id);
      if (!r) throw err(404, "No such domain on this site");
      const ok = await verify(d, String(s.slug), String(r.token));
      db.prepare("UPDATE domains SET verified = ?, checked = ? WHERE domain = ?").run(ok ? 1 : 0, now(), d);
      writeTlsList();
      return domainRow(db.prepare("SELECT * FROM domains WHERE domain = ?").get(d)!, String(s.slug));
    },
    removeDomain(owner: string, id: string, d: string) {
      own(owner, id);
      const r = db.prepare("SELECT is_primary FROM domains WHERE domain = ? AND site = ?").get(d, id);
      if (!r) throw err(404, "No such domain on this site");
      purgeSite(id);
      db.prepare("DELETE FROM domains WHERE domain = ?").run(d);
      writeTlsList();
      if (r.is_primary) { const next = db.prepare("SELECT domain FROM domains WHERE site = ? ORDER BY verified DESC, created LIMIT 1").get(id); if (next) db.prepare("UPDATE domains SET is_primary = 1 WHERE domain = ?").run(next.domain); }
      return { ok: true };
    },
    setPrimary(owner: string, id: string, d: string | null) {
      own(owner, id);
      if (d && !db.prepare("SELECT 1 FROM domains WHERE domain = ? AND site = ?").get(d, id)) throw err(404, "No such domain on this site");
      db.prepare("UPDATE domains SET is_primary = 0 WHERE site = ?").run(id);
      if (d) db.prepare("UPDATE domains SET is_primary = 1 WHERE domain = ?").run(d);
      purgeSite(id);
      return siteRow(db.prepare("SELECT * FROM sites WHERE id = ?").get(id)!);
    },
    /** Caddy on-demand TLS: only issue certificates for addresses that are real sites. */
    ask(host: string) { return !!lookup(host); },
    serve,
    idle: () => queue,
    deleteOwner(uid: string) { try { for (const s of db.prepare("SELECT id FROM sites WHERE owner = ?").all(uid)) { const id = String(s.id); purgeSite(id); fnHost.stop(`${id}:`); rmSync(join(o.dir, "sites", id), { recursive: true, force: true }); for (const t of ["deploys", "site_env", "domains"]) db.prepare(`DELETE FROM ${t} WHERE site = ?`).run(id); } db.prepare("DELETE FROM sites WHERE owner = ?").run(uid);  } finally { writeTlsList(); } },
    stopFunctions: () => fnHost.stop(),
    functionCount: () => fnHost.count(),
    runDue,
    close() { if (cronTimer) clearInterval(cronTimer); fnHost.stop(); (db as unknown as { close?: () => void }).close?.(); },
  };
}
export type Hosting = Awaited<ReturnType<typeof createHosting>>;

/** "/blog/:slug" matches "/blog/hello"; "/" only "/". */
export function routeMatches(pattern: string, path: string): boolean {
  const a = pattern.split("/").filter(Boolean), b = path.replace(/\/+$/, "").split("/").filter(Boolean);
  if (a.length !== b.length) return a.at(-1) === "*" && b.length >= a.length - 1 && a.slice(0, -1).every((s, i) => s.startsWith(":") || s === b[i]);
  return a.every((s, i) => s.startsWith(":") || s === "*" || s === b[i]);
}
