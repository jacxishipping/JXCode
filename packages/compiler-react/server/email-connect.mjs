#!/usr/bin/env node
// Connect Gmail or Outlook with OAuth and print the refresh token api/form-email needs.
// Usage: npm run email:connect   (reads GOOGLE_* or MS_* client id + secret from .env.local / .env)
import { createServer } from "node:http";
import { existsSync, readFileSync } from "node:fs";

const env = { ...process.env };
for (const f of [".env.local", ".env"]) {
  if (!existsSync(f)) continue;
  for (const line of readFileSync(f, "utf8").split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (m && !env[m[1]]) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

const PROVIDER = process.argv[2] || "__PROVIDER__";
const PORT = 5179;
const REDIRECT = `http://localhost:${PORT}/callback`;
const tenant = env.MS_TENANT || "common";
const cfg = PROVIDER === "outlook"
  ? { id: env.MS_CLIENT_ID, secret: env.MS_CLIENT_SECRET, out: "MS_REFRESH_TOKEN", auth: `https://login.microsoftonline.com/${tenant}/oauth2/v2.0/authorize`, token: `https://login.microsoftonline.com/${tenant}/oauth2/v2.0/token`, scope: "offline_access https://graph.microsoft.com/Mail.Send", extra: {} }
  : { id: env.GOOGLE_CLIENT_ID, secret: env.GOOGLE_CLIENT_SECRET, out: "GOOGLE_REFRESH_TOKEN", auth: "https://accounts.google.com/o/oauth2/v2/auth", token: "https://oauth2.googleapis.com/token", scope: "https://www.googleapis.com/auth/gmail.send", extra: { access_type: "offline", prompt: "consent" } };

if (!cfg.id || !cfg.secret) {
  console.error(`Put ${PROVIDER === "outlook" ? "MS_CLIENT_ID + MS_CLIENT_SECRET" : "GOOGLE_CLIENT_ID + GOOGLE_CLIENT_SECRET"} in .env.local first. Redirect URI to register: ${REDIRECT}`);
  process.exit(1);
}
const consent = `${cfg.auth}?${new URLSearchParams({ client_id: cfg.id, redirect_uri: REDIRECT, response_type: "code", scope: cfg.scope, ...cfg.extra })}`;

createServer(async (req, res) => {
  const u = new URL(req.url ?? "/", REDIRECT);
  if (u.pathname !== "/callback") { res.writeHead(302, { Location: consent }); res.end(); return; }
  const code = u.searchParams.get("code");
  if (!code) { res.end(`Sign-in failed: ${u.searchParams.get("error") ?? "no code"}`); return; }
  const r = await fetch(cfg.token, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "authorization_code", code, client_id: cfg.id, client_secret: cfg.secret, redirect_uri: REDIRECT, scope: cfg.scope }) });
  const data = await r.json();
  if (!data.refresh_token) { res.end("No refresh token came back. Try again and allow offline access."); console.error(data); return; }
  res.end("Connected! Close this tab and head back to the terminal.");
  console.log(`\nAdd this to your hosting env vars (and .env.local):\n\n${cfg.out}=${data.refresh_token}\n`);
  process.exit(0);
}).listen(PORT, () => console.log(`Open http://localhost:${PORT} to connect ${PROVIDER === "outlook" ? "Outlook" : "Gmail"} with OAuth.`));
