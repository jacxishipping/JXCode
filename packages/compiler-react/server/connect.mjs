#!/usr/bin/env node
// npm run connect -- <name>: sign in to an OAuth 2 API once (on your computer) and print the refresh token
// to put in your host's env vars. Uses your own OAuth app: <NAME>_CLIENT_ID (+ _CLIENT_SECRET if it has one).
import http from "node:http";
import { readFileSync } from "node:fs";
import { createHash, randomBytes } from "node:crypto";

const conns = JSON.parse(readFileSync(new URL("./connections.json", import.meta.url), "utf8"));
const want = (process.argv[2] ?? "").toUpperCase().replace(/-/g, "_");
const c = conns.find((x) => x.env === want) ?? (conns.length === 1 ? conns[0] : undefined);
if (!c) { console.log(`Which one? npm run connect -- ${conns.map((x) => x.env.toLowerCase()).join(" | ")}`); process.exit(1); }
const clientId = process.env[`${c.env}_CLIENT_ID`] || c.clientId;
const secret = process.env[`${c.env}_CLIENT_SECRET`];
const verifier = randomBytes(32).toString("base64url");
const state = randomBytes(12).toString("hex");
const port = Number(process.env.CONNECT_PORT || 8765);
const redirect = `http://127.0.0.1:${port}/callback`;
const url = new URL(c.authorizeUrl);
const q = { response_type: "code", client_id: clientId, redirect_uri: redirect, state, ...(c.scopes ? { scope: c.scopes } : {}), access_type: "offline", prompt: "consent" };
for (const [k, v] of Object.entries(q)) url.searchParams.set(k, v);
if (c.pkce) { url.searchParams.set("code_challenge", createHash("sha256").update(verifier).digest("base64url")); url.searchParams.set("code_challenge_method", "S256"); }

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url ?? "/", redirect);
  if (u.pathname !== "/callback") { res.writeHead(404).end(); return; }
  if (u.searchParams.get("state") !== state) { res.writeHead(400).end("State mismatch: start again."); return; }
  const form = new URLSearchParams({ grant_type: "authorization_code", code: u.searchParams.get("code") ?? "", redirect_uri: redirect, client_id: clientId });
  if (c.pkce) form.set("code_verifier", verifier);
  if (secret) form.set("client_secret", secret);
  const r = await fetch(c.tokenUrl, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" }, body: form });
  const t = await r.json().catch(() => ({}));
  res.writeHead(200, { "Content-Type": "text/html" }).end(t.refresh_token ? "<h2>Connected. You can close this tab.</h2>" : "<h2>No refresh token came back: check the terminal.</h2>");
  if (t.refresh_token) console.log(`\nAdd this to your host's env vars (never commit it):\n\n${c.env}_REFRESH_TOKEN=${t.refresh_token}\n`);
  else console.log("The provider didn't send a refresh token:", t);
  server.close();
});
server.listen(port, "127.0.0.1", () => console.log(`Sign in to ${c.name} with this link (callback: ${redirect}):\n\n${url}\n`));
