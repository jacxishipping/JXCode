// Stand-in APIs for the v1.0 tests: open REST, header-key REST, bearer GraphQL, and an OAuth 2 provider (PKCE).
import http from "node:http";
import { createHash } from "node:crypto";
export function startMockApi(port = 4231) {
  const codes = new Map(); // code -> { challenge, redirect }
  const log = [];
  const server = http.createServer(async (req, res) => {
    const u = new URL(req.url, `http://localhost:${port}`);
    const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS" };
    if (req.method === "OPTIONS") { res.writeHead(204, cors); res.end(); return; }
    let body = ""; for await (const ch of req) body += ch;
    log.push({ method: req.method, path: u.pathname, query: u.search, headers: req.headers, body });
    const send = (status, obj, type = "application/json") => { res.writeHead(status, { ...cors, "Content-Type": type }); res.end(typeof obj === "string" ? obj : JSON.stringify(obj)); };
    const ITEMS = [{ id: 1, name: "Brass lamp", price: 40 }, { id: 2, name: "Oak stool", price: 85 }, { id: 3, name: "Linen throw", price: 30 }];
    if (u.pathname === "/products") { const q = (u.searchParams.get("q") ?? "").toLowerCase(); return send(200, { items: ITEMS.filter((i) => i.name.toLowerCase().includes(q)), total: 3 }); }
    if (u.pathname.startsWith("/forecast/")) return req.headers["x-api-key"] === "s3cret" ? send(200, { city: decodeURIComponent(u.pathname.slice(10)), temp: 31 }) : send(401, { error: "bad key" });
    if (u.pathname === "/graphql") {
      if (req.headers.authorization !== "Bearer gtok") return send(401, { errors: [{ message: "Unauthorized" }] });
      const q = JSON.parse(body || "{}");
      return send(200, { data: { users: [{ id: "u1", name: "Ada" }, { id: "u2", name: "Grace" }, { id: "u3", name: "Linus" }].slice(0, q.variables?.limit ?? 3) } });
    }
    if (u.pathname === "/oauth/authorize") {
      const code = `c${Math.random().toString(36).slice(2, 10)}`;
      codes.set(code, { challenge: u.searchParams.get("code_challenge"), redirect: u.searchParams.get("redirect_uri"), scope: u.searchParams.get("scope") });
      const to = new URL(u.searchParams.get("redirect_uri"));
      to.searchParams.set("code", code); to.searchParams.set("state", u.searchParams.get("state") ?? "");
      res.writeHead(302, { Location: to.toString() }); res.end(); return;
    }
    if (u.pathname === "/oauth/token") {
      const f = new URLSearchParams(body);
      if (f.get("grant_type") === "refresh_token") return f.get("refresh_token") === "r1" ? send(200, { access_token: "acc2", expires_in: 3600, token_type: "Bearer" }) : send(400, { error: "invalid_grant" });
      const c = codes.get(f.get("code"));
      if (!c) return send(400, { error: "invalid_grant" });
      const ok = c.challenge === createHash("sha256").update(f.get("code_verifier") ?? "").digest("base64url") && c.redirect === f.get("redirect_uri") && f.get("client_id") === "wren-test";
      return ok ? send(200, { access_token: "acc1", refresh_token: "r1", expires_in: 3600, scope: c.scope, token_type: "Bearer" }) : send(400, { error: "invalid_request", detail: "PKCE or redirect mismatch" });
    }
    const bearer = String(req.headers.authorization ?? "");
    if (u.pathname === "/me") return bearer === "Bearer acc1" || bearer === "Bearer acc2" ? send(200, { email: "ada@example.com" }) : send(401, { error: "no token" });
    if (u.pathname === "/tasks") return bearer === "Bearer acc1" || bearer === "Bearer acc2" ? send(200, { tasks: [{ id: 1, title: "Ship v1.0" }] }) : send(401, { error: "no token" });
    send(404, { error: "not found" });
  }).listen(port);
  return { server, log, close: () => new Promise((r) => server.close(r)) };
}
