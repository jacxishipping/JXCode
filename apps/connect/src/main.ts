/** wren-connect entry: reads .env (if present) + the environment, then serves. */
import { createServer } from "node:http";
import { readFileSync, existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { BUILD, configFromEnv, createConnect, VERSION } from "./server.ts";
import { checkForUpdate } from "./updater.ts";

const envFile = resolve(process.env.WREN_ENV_FILE ?? ".env");
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, "utf8").split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (!m || line.trim().startsWith("#")) continue;
    let v = m[2]!;
    if (/^(['"]).*\1$/.test(v)) v = v.slice(1, -1);
    else v = v.replace(/\s+#.*$/, "");
    if (process.env[m[1]!] === undefined) process.env[m[1]!] = v;
  }
}
const cfg = configFromEnv(process.env);
const app = createConnect(cfg);
const port = Number(process.env.PORT ?? 8787);
const host = process.env.HOST ?? "127.0.0.1";
const server = createServer((req, res) => { void app.handle(req, res); });
server.listen(port, host, () => {
  const providers = Object.values(cfg.providers).map((p) => p.name);
  process.stderr.write(`JXCode Connect ${VERSION} (build ${BUILD}) on http://${host}:${port}  (public: ${cfg.publicUrl})\n`);
  process.stderr.write(`  MCP relay: on${cfg.relayKey ? " (relay key required)" : ""} · max ${cfg.maxRelays} shared projects\n`);
  process.stderr.write(`  Sign-in providers: ${providers.length ? providers.join(", ") : "none yet (add WREN_OAUTH_<ID>_CLIENT_ID / _CLIENT_SECRET)"}\n`);
  if (cfg.studioDir) process.stderr.write(`  Web studio: ${cfg.studioDir}\n`);
});
const stop = () => { app.close(); server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 2000); };

// ---- Auto-update: a newer build in the feed is downloaded, checked, test-booted, swapped in, then we restart.
// The feed lives in the private repo; the server reads it with the GitHub token from install.sh --github.
const FEED = process.env.UPDATE_URL ?? "https://api.github.com/repos/jinnysudo/nocode-studio/contents/connect/latest.json?ref=main";
if (!/^(0|false|no|off)$/i.test(process.env.AUTO_UPDATE ?? "1") && BUILD > 0 && FEED) {
  const every = Math.max(1, Number(process.env.UPDATE_EVERY_MIN ?? 15)) * 60_000;
  const tick = async () => {
    const r = await checkForUpdate({ dir: dirname(resolve(process.argv[1] ?? ".")), feedUrl: FEED, build: BUILD, node: process.execPath, ...(process.env.GITHUB_TOKEN ? { token: process.env.GITHUB_TOKEN } : {}), busy: () => app.activeAgents() > 0, log: (m) => process.stderr.write(`  update: ${m}\n`) });
    if (r.status === "updated") { process.stderr.write(`Updated to build ${r.to} (${r.version}). Restarting.\n`); stop(); }
    else if (r.status === "failed") process.stderr.write(`  update skipped: ${r.reason}\n`);
    setTimeout(() => void tick(), every);
  };
  setTimeout(() => void tick(), Number(process.env.UPDATE_FIRST_MS ?? 60_000));
}
process.on("SIGTERM", stop);
process.on("SIGINT", stop);
