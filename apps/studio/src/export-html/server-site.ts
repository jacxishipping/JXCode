import { connSpec, envVarsOf, type Project } from "../../../../packages/core/src/index.ts";
import { buildHtmlSite } from "./html.ts";
import { SERVER_TEMPLATES } from "./servers/templates.ts";

/**
 * v1.1p: the website with its own server, in Python, PHP, Go or Java (v1.1q: Ruby, C#, Rust, C and C++ too). site/ is the plain HTML export (pages,
 * styles, wren.js); the server serves it with clean addresses, keeps form sends, and runs the saved API requests
 * that need a key (/api/connect, same contract as the React export's server function), so keys stay on the server.
 * Almost every server uses only its language's standard library (Rust adds three small crates, since std has no
 * HTTP or TLS). The C/C++ server is experimental: site + forms only, /api/connect answers 501.
 */
export type ServerLang = "python" | "php" | "go" | "java" | "ruby" | "csharp" | "rust" | "c" | "cpp";
export const SERVER_LANGS: Record<ServerLang, { label: string; run: string; file: string; template?: string; deps: string; full: boolean }> = {
  python: { label: "Python", run: "python3 server.py", file: "server.py", deps: "Only Python's standard library: nothing to install.", full: true },
  php: { label: "PHP", run: "php -S 0.0.0.0:8080 index.php", file: "index.php", deps: "Only PHP's standard library: nothing to install.", full: true },
  go: { label: "Go", run: "go run .", file: "main.go", deps: "Only Go's standard library: nothing to install.", full: true },
  java: { label: "Java", run: "java Server.java", file: "Server.java", deps: "Only the JDK (17+): nothing to install, no build step.", full: true },
  ruby: { label: "Ruby", run: "ruby server.rb", file: "server.rb", deps: "Only Ruby's standard library (3.0+): no gems.", full: true },
  csharp: { label: "C#", run: "dotnet run", file: "Program.cs", deps: "Only the .NET 8 SDK (ASP.NET Core minimal API): no NuGet packages.", full: true },
  rust: { label: "Rust", run: "cargo run --release", file: "src/main.rs", template: "main.rs", deps: "Three small crates (tiny_http, ureq, serde_json): Rust's std has no HTTP client or TLS. Cargo fetches them on the first build.", full: true },
  c: { label: "C", run: "make && ./server", file: "server.c", deps: "Plain C with POSIX sockets and pthreads: any cc and make. Experimental.", full: false },
  cpp: { label: "C++", run: "make && ./server", file: "server.cpp", template: "server.c", deps: "C++17 with POSIX sockets and pthreads (the same code as the C server): any c++ and make. Experimental.", full: false },
};
export const isServerLang = (l: string): l is ServerLang => l in SERVER_LANGS;

const DOCKER: Record<ServerLang, string> = {
  python: `FROM python:3.12-slim\nWORKDIR /app\nCOPY . .\nENV PORT=8080\nEXPOSE 8080\nCMD ["python3", "server.py"]\n`,
  php: `FROM php:8.3-cli\nWORKDIR /app\nCOPY . .\nEXPOSE 8080\nCMD ["php", "-S", "0.0.0.0:8080", "index.php"]\n`,
  go: `FROM golang:1.22 AS build\nWORKDIR /src\nCOPY . .\nRUN CGO_ENABLED=0 go build -o /site-server .\n\nFROM gcr.io/distroless/static\nWORKDIR /app\nCOPY --from=build /site-server /app/site-server\nCOPY site ./site\nCOPY wren-server.json .\nENV PORT=8080 WREN_ROOT=/app\nEXPOSE 8080\nCMD ["/app/site-server"]\n`,
  java: `FROM eclipse-temurin:21-jdk\nWORKDIR /app\nCOPY . .\nENV PORT=8080\nEXPOSE 8080\nCMD ["java", "Server.java"]\n`,
  ruby: `FROM ruby:3.3-slim\nWORKDIR /app\nCOPY . .\nENV PORT=8080\nEXPOSE 8080\nCMD ["ruby", "server.rb"]\n`,
  csharp: `FROM mcr.microsoft.com/dotnet/sdk:8.0 AS build\nWORKDIR /src\nCOPY . .\nRUN dotnet publish Site.csproj -c Release -o /out\n\nFROM mcr.microsoft.com/dotnet/aspnet:8.0\nWORKDIR /app\nCOPY --from=build /out ./bin\nCOPY site ./site\nCOPY wren-server.json .\nENV PORT=8080 WREN_ROOT=/app\nEXPOSE 8080\nCMD ["dotnet", "bin/Site.dll"]\n`,
  rust: `FROM rust:1.82 AS build\nWORKDIR /src\nCOPY . .\nRUN cargo build --release\n\nFROM debian:bookworm-slim\nWORKDIR /app\nCOPY --from=build /src/target/release/wren-site /app/wren-site\nCOPY site ./site\nCOPY wren-server.json .\nENV PORT=8080 WREN_ROOT=/app\nEXPOSE 8080\nCMD ["/app/wren-site"]\n`,
  c: `FROM gcc:14 AS build\nWORKDIR /src\nCOPY . .\nRUN make\n\nFROM debian:bookworm-slim\nRUN apt-get update && apt-get install -y --no-install-recommends curl ca-certificates && rm -rf /var/lib/apt/lists/*\nWORKDIR /app\nCOPY --from=build /src/server /app/server\nCOPY site ./site\nCOPY wren-server.json .\nENV PORT=8080 WREN_ROOT=/app\nEXPOSE 8080\nCMD ["/app/server"]\n`,
  cpp: "",
};
DOCKER.cpp = DOCKER.c;

const MAKEFILE = (lang: "c" | "cpp") => lang === "c"
  ? `# Builds the server: make && ./server\nCC ?= cc\nCFLAGS ?= -O2 -Wall -Wextra\n\nserver: server.c\n\t$(CC) $(CFLAGS) -o server server.c -lpthread\n\nclean:\n\trm -f server\n`
  : `# Builds the server: make && ./server\nCXX ?= c++\nCXXFLAGS ?= -std=c++17 -O2 -Wall -Wextra\n\nserver: server.cpp\n\t$(CXX) $(CXXFLAGS) -o server server.cpp -lpthread\n\nclean:\n\trm -f server\n`;

const CHECK: Record<ServerLang, string> = {
  python: "      - uses: actions/setup-python@v5\n        with:\n          python-version: '3.12'\n      - run: python -m py_compile server.py\n",
  php: "      - run: php -l index.php\n",
  go: "      - uses: actions/setup-go@v5\n        with:\n          go-version: '1.22'\n      - run: go vet ./... && go build ./...\n",
  java: "      - uses: actions/setup-java@v4\n        with:\n          distribution: temurin\n          java-version: '21'\n      - run: javac -d /tmp/out Server.java\n",
  ruby: "      - uses: ruby/setup-ruby@v1\n        with:\n          ruby-version: '3.3'\n      - run: ruby -c server.rb\n",
  csharp: "      - uses: actions/setup-dotnet@v4\n        with:\n          dotnet-version: '8.0.x'\n      - run: dotnet build Site.csproj -warnaserror\n",
  rust: "      - run: cargo build --release\n      - run: cargo clippy -- -D warnings || true\n",
  c: "      - run: make CFLAGS='-O2 -Wall -Wextra -Werror'\n",
  cpp: "      - run: make CXXFLAGS='-std=c++17 -O2 -Wall -Wextra -Werror'\n",
};

export function buildServerSite(project: Project, lang: ServerLang, extraEnv: string[] = []): { files: Record<string, string>; notes: string[] } {
  const html = buildHtmlSite(project, { server: true });
  const files: Record<string, string> = {};
  for (const [k, v] of Object.entries(html.files)) if (k !== "README.md") files[`site/${k}`] = v;
  const conns = project.integrations.filter((c) => c.api && (c.provider ?? c.id) !== "mcp" && c.api.auth !== "none");
  const connections = Object.fromEntries(conns.map((c) => connSpec(project, c)).filter(Boolean).map((s) => [s!.id, s]));
  files["wren-server.json"] = JSON.stringify({ name: project.name, connections }, null, 2) + "\n";
  // The name lands inside string literals and comments of nine languages: keep only characters that are plain in all.
  const name = project.name.replace(/[^\p{L}\p{N} .,_()!:+@&-]+/gu, " ").replace(/\s+/g, " ").trim() || "Site";
  const L = SERVER_LANGS[lang];
  files[L.file] = SERVER_TEMPLATES[L.template ?? L.file]!.replace(/__NAME__/g, name);
  if (lang === "csharp") files["Site.csproj"] = SERVER_TEMPLATES["Site.csproj"]!;
  if (lang === "rust") files["Cargo.toml"] = SERVER_TEMPLATES["Cargo.toml"]!.replace(/__NAME__/g, name);
  if (lang === "c" || lang === "cpp") files["Makefile"] = MAKEFILE(lang);
  if (lang === "php") files[".htaccess"] = "# Apache: every address goes to index.php (it serves site/ and the API).\nRewriteEngine On\nRewriteRule ^ index.php [L,QSA]\n";
  if (lang === "go") files["go.mod"] = "module wren-site\n\ngo 1.22\n";
  files["Dockerfile"] = DOCKER[lang];
  const built: Partial<Record<ServerLang, string>> = { go: "site-server\n", csharp: "bin/\nobj/\n", rust: "target/\n", c: "server\n", cpp: "server\n" };
  files[".gitignore"] = `.env\ndata/\n${built[lang] ?? ""}`;
  const vars = conns.flatMap((c) => envVarsOf(project, c));
  files[".env.example"] = ["# Copy to .env (or set these in your host). Keys never reach the browser.", "PORT=8080", "# Forward every form send to a webhook too (optional)", "FORMS_WEBHOOK_URL=", ...vars.map((v) => `# ${v.label}\n${v.key}=`)].join("\n") + "\n";
  if (extraEnv.length) files[".env"] = ["# Filled in by Wren for your one-click connections. Keep this file private.", ...extraEnv].join("\n") + "\n";
  files[".github/workflows/check.yml"] = `name: Check\non: [push, pull_request, workflow_dispatch]\njobs:\n  check:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n${CHECK[lang]}`;
  const notes = L.full ? html.notes.filter((n) => !/Saved requests with keys/.test(n)) : html.notes;
  files["README.md"] = `# ${project.name}

Exported from Wren: the website with its own ${L.label} server. ${L.deps}

## Run it
\`\`\`
${L.run}
\`\`\`
Then open http://localhost:8080 (set \`PORT\` for another port). Or build the Dockerfile and run it anywhere.

## What the server does
- Serves \`site/\` (every page, \`styles.css\`, \`wren.js\`, your uploaded files) with clean addresses and a real 404 page.
- \`POST /api/forms\`: every form on the site sends here. Entries go to \`data/submissions.jsonl\` (one JSON per line) and, when \`FORMS_WEBHOOK_URL\` is set, to that webhook too${L.full ? "" : " (sent with \`curl\`, so keep it installed)"}.
${L.full ? `- \`POST /api/connect\`: runs the saved API requests that need a key${conns.length ? ` (${conns.map((c) => c.name ?? c.id).join(", ")})` : ""}, adding the secret on the server. Only requests saved in Wren can run, and only their declared parameters are filled in.` : `- \`POST /api/connect\` answers 501: this experimental ${L.label} server doesn't run saved API requests yet.${conns.length ? ` This project has some (${conns.map((c) => c.name ?? c.id).join(", ")}), so export the Python, Go or Rust server if the site needs them.` : ""}`}
- \`GET /api/health\`: \`{"ok": true}\`.

## Settings
Put secrets in env vars or a \`.env\` file next to the server (see \`.env.example\`; \`.env\` is git-ignored).${vars.length ? `\n\n${vars.map((v) => `- \`${v.key}\`: ${v.label}`).join("\n")}` : ""}
${notes.length ? `\n## Notes\n${notes.map((n) => `- ${n}`).join("\n")}\n` : ""}`;
  return { files, notes };
}
