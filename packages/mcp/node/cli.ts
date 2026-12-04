/**
 * wren-mcp: Wren's MCP server without the studio, on a project file. For Claude Desktop, Cursor, VS Code or CI.
 *   wren-mcp my-site.wren.json                 stdio (add it to your MCP client's config)
 *   wren-mcp my-site.wren.json --http 7801     Streamable HTTP on 127.0.0.1 (prints the URL + token)
 *   --read-only   no edits      --no-export   no code export      --token <t>   fixed HTTP token
 * Accepts a project JSON or an exported app's builder.project.json. Edits are written back to the file.
 */
import { readFileSync, writeFileSync, renameSync } from "node:fs";
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { createInterface } from "node:readline";
import { McpSession, type Message, type Scope } from "../src/protocol.ts";
import { wrenServer, type ProjectHost } from "../src/wren.ts";
import { streamableHttp } from "./http.ts";
import { compileReact } from "../../compiler-react/src/index.ts";
import type { Project } from "../../core/src/index.ts";

const args = process.argv.slice(2);
const flag = (f: string) => args.includes(f);
const value = (f: string) => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : undefined; };
const file = args.find((a, i) => !a.startsWith("--") && !["--http", "--token"].includes(args[i - 1] ?? ""));
if (!file) { process.stderr.write("Usage: wren-mcp <project.json> [--http [port]] [--token t] [--read-only] [--no-export]\n"); process.exit(2); }
const readOnly = flag("--read-only"), noExport = flag("--no-export");

let project = JSON.parse(readFileSync(file, "utf8")) as Project;
if (!project.pages || !project.theme) { process.stderr.write(`${file} isn't a Wren project\n`); process.exit(2); }
const sessions = new Set<McpSession>();

const host: ProjectHost = {
  name: project.name,
  project: () => project,
  edit(_label, fn) {
    if (readOnly) throw new Error("This server is read-only (--read-only)");
    const next = fn(project);
    project = next;
    const tmp = `${file}.tmp`;
    writeFileSync(tmp, JSON.stringify(next, null, 2));
    renameSync(tmp, file!);
    for (const s of sessions) { for (const u of ["wren://project", "wren://project/tree", "wren://issues", ...next.pages.map((pg) => `wren://pages/${pg.id}`)]) s.resourceUpdated(u); }
    return next;
  },
  allowed: (_s, scope: Scope) => scope === "read" || (scope === "edit" && !readOnly) || (scope === "export" && !noExport),
  compile: (p) => compileReact(p),
};
const def = wrenServer(host);

if (flag("--http")) {
  const port = Number(value("--http") && /^\d+$/.test(value("--http")!) ? value("--http") : 7801);
  const token = value("--token") ?? randomBytes(24).toString("hex");
  const handle = streamableHttp({
    open: (_sid, send) => { const s = new McpSession(def, send); sessions.add(s); return { receive: (m: Message) => s.receive(m), close: () => { s.close(); sessions.delete(s); } }; },
    auth: (t) => t === token,
  });
  createServer((req, res) => { if ((req.url ?? "").split("?")[0] === "/mcp") void handle(req, res); else { res.writeHead(404); res.end(); } })
    .listen(port, "127.0.0.1", () => process.stderr.write(`Wren MCP (${project.name}) on http://127.0.0.1:${port}/mcp\nAuthorization: Bearer ${token}\n`));
} else {
  // stdio: one JSON-RPC message per line in, one per line out. Logs go to stderr.
  const s = new McpSession(def, (m) => { process.stdout.write(`${JSON.stringify(m)}\n`); });
  sessions.add(s);
  const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
  void (async () => {
    for await (const line of rl) {
      if (!line.trim()) continue;
      let m: Message;
      try { m = JSON.parse(line) as Message; } catch { process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Invalid JSON" } })}\n`); continue; }
      void s.receive(m);
    }
    process.exit(0);
  })();
}
