// v2.6a the exported app's MCP server: forms as tools, and agents signing in as the app's own members (OAuth 2.1).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { addPage, appForms, appMcpToolNames, createNode, createProject, defaultAuth, setAppMcp, usesMembers, usesToken, type Project } from "../packages/core/src/index.ts";
import { compileReact } from "../packages/compiler-react/src/index.ts";

const SB = 7961, HOOK = 7962;
function clubProject(opts: { access?: "token" | "members" | "both" | "open"; roles?: string[]; auth?: boolean } = {}): Project {
  let p = createProject("Book Club");
  const field = (type: string, props: Record<string, unknown>) => createNode(type, { props });
  const form = createNode("layout.form", { props: { name: "Join", endpoint: `http://127.0.0.1:${HOOK}/hook`, successText: "Welcome aboard!" }, children: [
    field("element.input", { name: "name", label: "Your name", required: true }),
    field("element.input", { name: "email", label: "Email", inputType: "email", required: true }),
    field("element.select", { name: "genre", label: "Favourite genre", options: "Fiction\nHistory\nScience" }),
    field("element.slider", { name: "books", label: "Books a year", min: 0, max: 100 }),
    field("element.checkbox", { name: "rules", label: "I agree to the rules", required: true }),
    field("element.fileUpload", { name: "photo", label: "Photo" }),
  ] });
  const quiet = createNode("layout.form", { props: { name: "Quiet" }, children: [field("element.input", { name: "x", label: "X" })] });
  p.pages[0]!.root.children = [form, quiet];
  if (opts.auth !== false) p = addPage(p, "Sign in", "/sign-in");
  if (opts.auth !== false) p = { ...p, auth: { ...defaultAuth(), enabled: true, backend: "supabase", config: { url: `http://127.0.0.1:${SB}`, anonKey: "anon-key" }, roles: ["member", "admin"], defaultRole: "member" } };
  return setAppMcp(p, { enabled: true, pages: false, forms: ["Join", "Quiet"], access: opts.access ?? "members", ...(opts.roles ? { memberRoles: opts.roles } : {}) });
}

test("core: forms become tools with the site's own fields", () => {
  const p = clubProject();
  const join = appForms(p).find((f) => f.name === "Join")!;
  assert.deepEqual(join.fields.map((f) => [f.key, f.type, f.required ?? false]), [["name", "string", true], ["email", "string", true], ["genre", "string", false], ["books", "number", false], ["rules", "boolean", true]]);
  assert.equal(join.fields[1]!.format, "email");
  assert.deepEqual(join.fields[2]!.enum, ["Fiction", "History", "Science"]);
  assert.deepEqual(join.skipped, ["photo"], "files can't come through MCP");
  assert.deepEqual(appMcpToolNames(p).filter((t) => t.kind === "form").map((t) => t.name), ["submit_join", "submit_quiet"]);
  assert.ok(usesMembers(p) && !usesToken(p));
  assert.ok(usesToken(clubProject({ access: "members", auth: false })), "no sign-in on the app: members falls back to the token");
});

let runs = 0;
async function exported(p: Project) {
  const dir = `/tmp/wren-v26a-${process.pid}-${++runs}`;
  rmSync(dir, { recursive: true, force: true });
  const { files } = compileReact(p, undefined, { today: "2026-11-21" });
  for (const [f, src] of Object.entries(files)) { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), src); }
  const esbuild = createRequire("/opt/sd-artifact/node_modules/")("esbuild");
  const names = ["mcp", ...(files["api/mcp-auth/token.ts"] ? ["mcp-auth/metadata", "mcp-auth/register", "mcp-auth/authorize", "mcp-auth/approve", "mcp-auth/token"] : [])];
  const fns: Record<string, { GET?(r: Request): Promise<Response>; POST(r: Request): Promise<Response> }> = {};
  for (const n of names) {
    await esbuild.build({ entryPoints: [join(dir, `api/${n}.ts`)], bundle: true, platform: "node", format: "esm", outfile: join(dir, `${n.replace("/", "-")}.mjs`), logLevel: "error" });
    fns[n] = await import(join(dir, `${n.replace("/", "-")}.mjs`));
  }
  return { files, fns };
}

const SITE = "https://club.example";
const rpc = (body: unknown, token?: string) => new Request(`${SITE}/api/mcp`, { method: "POST", headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
const b64u = (b: Buffer) => b.toString("base64url");

test("export: member sign-in files, routes, page, env + README", async () => {
  const { files } = await exported(clubProject({ roles: ["admin"] }));
  for (const op of ["metadata", "register", "authorize", "approve", "token"]) {
    assert.ok(files[`api/mcp-auth/${op}.ts`], op);
    assert.ok(files[`netlify/functions/mcp-auth-${op}.ts`], `netlify ${op}`);
  }
  assert.match(files["netlify/functions/mcp-auth-metadata.ts"]!, /\/\.well-known\/oauth-protected-resource/);
  const vc = JSON.parse(files["vercel.json"]!) as { rewrites: { source: string; destination: string }[] };
  assert.equal(vc.rewrites[0]!.source, "/.well-known/oauth-protected-resource");
  assert.equal(vc.rewrites.at(-1)!.source, "/(.*)", "the single-page fallback stays last");
  assert.match(files["src/App.tsx"]!, /"\/mcp\/authorize": \{ component: McpAuthorizePage \}/);
  assert.ok(files["src/pages/McpAuthorizePage.tsx"] && files["src/runtime/mcp-authorize.tsx"]);
  assert.match(files[".env.example"] ?? files[".env.local"] ?? "", /MCP_AUTH_SECRET=/);
  assert.doesNotMatch(files[".env.example"] ?? "", /^MCP_TOKEN=/m, "members only: no shared token");
  assert.match(files["README.md"]!, /signing in as one of your members/);
  assert.match(files["README.md"]!, /only admin can/);
  const site = files["api/_site.ts"]!;
  assert.match(site, /"access": "members"/);
  assert.match(site, /"anonKey": "anon-key"/);
  assert.doesNotMatch(site, /service_role|MCP_AUTH_SECRET=/);
  // Token-only apps don't get any of it.
  const tok = compileReact(clubProject({ access: "token" }), undefined, { today: "2026-11-21" }).files;
  assert.ok(!tok["api/mcp-auth/token.ts"] && !tok["src/pages/McpAuthorizePage.tsx"]);
  assert.doesNotMatch(tok["src/App.tsx"]!, /McpAuthorize/);
});

test("agents sign in as a member (OAuth 2.1 + PKCE), then send a form", async () => {
  const hooks: unknown[] = [];
  const users: Record<string, { id: string; email: string; app_metadata: { role?: string } }> = {
    "sess-admin": { id: "u-1", email: "ada@club.example", app_metadata: { role: "admin" } },
    "sess-member": { id: "u-2", email: "bo@club.example", app_metadata: {} },
  };
  const srv = createServer(async (req, res) => {
    let body = ""; for await (const c of req) body += c;
    if (req.url === "/hook") { hooks.push(JSON.parse(body)); res.writeHead(200); return res.end("ok"); }
    if (req.url === "/auth/v1/user") {
      const tok = String(req.headers.authorization ?? "").replace("Bearer ", "");
      const u = req.headers.apikey === "anon-key" ? users[tok] : undefined;
      res.writeHead(u ? 200 : 401, { "Content-Type": "application/json" });
      return res.end(JSON.stringify(u ?? { msg: "bad jwt" }));
    }
    res.writeHead(404); res.end();
  });
  await new Promise<void>((r) => srv.listen(SB, "127.0.0.1", () => r()));
  const hook = createServer(async (req, res) => { let body = ""; for await (const c of req) body += c; hooks.push(JSON.parse(body)); res.writeHead(200); res.end("ok"); });
  await new Promise<void>((r) => hook.listen(HOOK, "127.0.0.1", () => r()));
  const g = globalThis as unknown as { process: { env: Record<string, string | undefined> } };
  try {
    const { fns } = await exported(clubProject({ roles: ["admin"] }));
    delete g.process.env.MCP_TOKEN;
    g.process.env.MCP_AUTH_SECRET = "test-secret-please-change";

    // 1. No token: 401 that names the discovery document.
    const r401 = await fns.mcp!.POST(rpc({ jsonrpc: "2.0", id: 1, method: "tools/list" }));
    assert.equal(r401.status, 401);
    assert.match(r401.headers.get("www-authenticate") ?? "", /resource_metadata="https:\/\/club\.example\/\.well-known\/oauth-protected-resource"/);
    // 2. Discovery: resource → authorization server.
    const pr = await (await fns["mcp-auth/metadata"]!.GET!(new Request(`${SITE}/.well-known/oauth-protected-resource`))).json() as { resource: string; authorization_servers: string[] };
    assert.equal(pr.resource, `${SITE}/api/mcp`);
    const as = await (await fns["mcp-auth/metadata"]!.GET!(new Request(`${SITE}/api/mcp-auth/metadata?doc=server`))).json() as Record<string, unknown>;
    assert.equal(as.token_endpoint, `${SITE}/api/mcp-auth/token`);
    assert.deepEqual(as.code_challenge_methods_supported, ["S256"]);
    // 3. Dynamic client registration.
    const bad = await fns["mcp-auth/register"]!.POST(new Request(`${SITE}/api/mcp-auth/register`, { method: "POST", body: JSON.stringify({ redirect_uris: ["javascript:alert(1)"] }) }));
    assert.equal(bad.status, 400);
    const reg = await (await fns["mcp-auth/register"]!.POST(new Request(`${SITE}/api/mcp-auth/register`, { method: "POST", body: JSON.stringify({ client_name: "Claude", redirect_uris: ["http://127.0.0.1:33418/callback"] }) }))).json() as { client_id: string };
    // 4. Authorize hands over to the app's own Allow page.
    const verifier = b64u(Buffer.alloc(40, 7)), chall = b64u(createHash("sha256").update(verifier).digest());
    const az = (redirect: string, extra = "") => fns["mcp-auth/authorize"]!.GET!(new Request(`${SITE}/api/mcp-auth/authorize?response_type=code&client_id=${encodeURIComponent(reg.client_id)}&redirect_uri=${encodeURIComponent(redirect)}&code_challenge=${chall}&code_challenge_method=S256&state=xyz&resource=${encodeURIComponent(`${SITE}/api/mcp`)}${extra}`));
    assert.equal((await az("https://evil.example/cb")).status, 400, "unregistered redirect");
    const go = await az("http://127.0.0.1:50123/callback");
    assert.equal(go.status, 302, "loopback port can change (RFC 8252)");
    const page = new URL(go.headers.get("location")!);
    assert.equal(page.origin + page.pathname, `${SITE}/mcp/authorize`);
    const req = page.searchParams.get("req")!;
    // 5. The page asks who's asking, then the member answers.
    assert.equal(((await (await fns["mcp-auth/approve"]!.GET!(new Request(`${SITE}/api/mcp-auth/approve?req=${encodeURIComponent(req)}`))).json()) as { client: string }).client, "Claude");
    const approve = (b: unknown) => fns["mcp-auth/approve"]!.POST(new Request(`${SITE}/api/mcp-auth/approve`, { method: "POST", body: JSON.stringify(b) }));
    assert.equal((await approve({ req, allow: true, token: "nope" })).status, 401, "not signed in");
    assert.equal((await approve({ req, allow: true, token: "sess-member" })).status, 403, "only admins may connect");
    const no = new URL(((await (await approve({ req, allow: false })).json()) as { redirect: string }).redirect);
    assert.equal(no.searchParams.get("error"), "access_denied");
    const yes = new URL(((await (await approve({ req, allow: true, token: "sess-admin" })).json()) as { redirect: string }).redirect);
    assert.equal(yes.searchParams.get("state"), "xyz");
    const code = yes.searchParams.get("code")!;
    // 6. Token swap with PKCE.
    const tokenCall = (form: Record<string, string>) => fns["mcp-auth/token"]!.POST(new Request(`${SITE}/api/mcp-auth/token`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(form).toString() }));
    assert.equal((await tokenCall({ grant_type: "authorization_code", code, code_verifier: "wrong".repeat(10), client_id: reg.client_id })).status, 400);
    const t = await (await tokenCall({ grant_type: "authorization_code", code, code_verifier: verifier, client_id: reg.client_id, redirect_uri: "http://127.0.0.1:50123/callback" })).json() as { access_token: string; refresh_token: string; expires_in: number };
    assert.equal(t.expires_in, 3600);
    assert.equal((await fns.mcp!.POST(rpc({ jsonrpc: "2.0", id: 1, method: "ping" }, code))).status, 401, "a code is not a token");
    // 7. The agent works as Ada: lists tools and sends the form.
    const ask = async (method: string, params?: unknown, tok = t.access_token) => (await (await fns.mcp!.POST(rpc({ jsonrpc: "2.0", id: 2, method, ...(params ? { params } : {}) }, tok))).json()) as any;
    const tools = (await ask("tools/list")).result.tools as { name: string; inputSchema: { required?: string[]; properties: Record<string, { enum?: string[] }> }; annotations: { readOnlyHint: boolean } }[];
    const submit = tools.find((x) => x.name === "submit_join")!;
    assert.deepEqual(submit.inputSchema.required, ["name", "email", "rules"]);
    assert.deepEqual(submit.inputSchema.properties.genre!.enum, ["Fiction", "History", "Science"]);
    assert.equal(submit.annotations.readOnlyHint, false);
    const missing = (await ask("tools/call", { name: "submit_join", arguments: { name: "Ada", email: "not-an-email", genre: "Poetry", books: 500 } })).result;
    assert.equal(missing.isError, true);
    for (const w of ["Email must be an email address", "Favourite genre must be one of", "Books a year must be at most 100", "I agree to the rules must be checked"]) assert.match(missing.content[0].text, new RegExp(w));
    assert.equal(hooks.length, 0, "nothing sent while it doesn't check out");
    const sent = (await ask("tools/call", { name: "submit_join", arguments: { name: "Ada", email: " ada@club.example ", genre: "History", books: "12", rules: true, sneaky: "x" } })).result;
    assert.equal(sent.isError, undefined);
    assert.equal(sent.structuredContent.message, "Welcome aboard!");
    const h = hooks[0] as { form: string; values: Record<string, unknown>; source: string; member: { email: string } };
    assert.equal(h.form, "Join");
    assert.deepEqual(h.values, { name: "Ada", email: "ada@club.example", genre: "History", books: 12, rules: true }, "trimmed, typed, unknown keys dropped");
    assert.equal(h.source, "mcp");
    assert.equal(h.member.email, "ada@club.example");
    const quiet = (await ask("tools/call", { name: "submit_quiet", arguments: { x: "1" } })).result;
    assert.equal(quiet.isError, true, "a form with no webhook or emails says so");
    // 8. Refresh, and a changed secret signs everyone out.
    const t2 = await (await tokenCall({ grant_type: "refresh_token", refresh_token: t.refresh_token, client_id: reg.client_id })).json() as { access_token: string };
    assert.ok((await ask("tools/list", undefined, t2.access_token)).result.tools.length);
    g.process.env.MCP_AUTH_SECRET = "rotated";
    assert.equal((await fns.mcp!.POST(rpc({ jsonrpc: "2.0", id: 1, method: "ping" }, t2.access_token))).status, 401);
  } finally {
    srv.close(); hook.close();
    delete g.process.env.MCP_AUTH_SECRET;
  }
});

test("both: the shared token still works next to member sign-in", async () => {
  const g = globalThis as unknown as { process: { env: Record<string, string | undefined> } };
  const { fns, files } = await exported(clubProject({ access: "both" }));
  assert.match(files[".env.example"] ?? "", /MCP_TOKEN=/);
  g.process.env.MCP_TOKEN = "tok-123"; g.process.env.MCP_AUTH_SECRET = "s";
  try {
    assert.equal((await fns.mcp!.POST(rpc({ jsonrpc: "2.0", id: 1, method: "ping" }, "tok-123"))).status, 200);
    const r = await fns.mcp!.POST(rpc({ jsonrpc: "2.0", id: 1, method: "ping" }, "nope"));
    assert.equal(r.status, 401);
    assert.match(r.headers.get("www-authenticate") ?? "", /resource_metadata=/);
  } finally { delete g.process.env.MCP_TOKEN; delete g.process.env.MCP_AUTH_SECRET; }
});
