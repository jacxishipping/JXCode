// v1.1w Git sync: Settings → Git against a fake Wren Connect + in-memory GitHub (real Git blob hashes). Make a repo,
// push the export (no secrets, the project file + a manifest, split into smaller trees when the server takes less),
// push only what changed, spot edits made on GitHub, pull the project back (old version saved), remove files Wren
// stopped writing while yours stay, auto-push after an edit, the palette entry and a revoked sign-in.
import { createRequire } from "node:module";
import http from "node:http";
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, dirname, extname } from "node:path";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const esbuild = require("esbuild");
const ROOT = "/home/user/work/builder";
const html = readFileSync(process.argv[2]);
const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
const STUDIO = 4397, GH = 4398;
const results = []; const check = (n, ok, d = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${n}${d ? " :: " + String(d).slice(0, 400) : ""}`); };
const step = async (name, fn) => { try { await fn(); } catch (e) { check(`${name} (step crashed)`, false, String(e.message).split("\n").slice(0, 4).join(" / ")); } };

// ---- A fake Wren Connect whose /vault/call talks to an in-memory GitHub (real Git blob hashes). ----
const sha1 = (b) => createHash("sha1").update(b).digest("hex");
const blobSha = (buf) => sha1(Buffer.concat([Buffer.from(`blob ${buf.length}\0`), buf]));
const G = { blobs: new Map(), trees: new Map(), commits: new Map(), repos: new Map(), calls: [], treePosts: [], limit: 600_000 };
const putBlob = (buf) => { const s = blobSha(buf); G.blobs.set(s, buf); return s; };
const putTree = (files) => { const s = sha1("tree" + JSON.stringify([...files].sort())); G.trees.set(s, new Map(files)); return s; };
const putCommit = (tree, parents, message) => { const s = sha1(`commit ${tree} ${parents.join(",")} ${message} ${Math.random()}`); G.commits.set(s, { tree, parents, message }); return s; };
const filesAt = (commit) => G.trees.get(G.commits.get(commit).tree);
function makeRepo(owner, name) {
  const tree = putTree([["README.md", putBlob(Buffer.from(`# ${name}\n`))]]);
  const c = putCommit(tree, [], "Initial commit");
  const r = { owner, name, refs: new Map([["main", c]]), private: true };
  G.repos.set(`${owner}/${name}`, r); return r;
}
makeRepo("dhyanam", "old-site");
/** A commit made "on GitHub" (someone editing there). */
function ghEdit(full, edits) {
  const r = G.repos.get(full); const head = r.refs.get("main"); const files = new Map(filesAt(head));
  for (const [p, text] of Object.entries(edits)) files.set(p, putBlob(Buffer.from(text)));
  r.refs.set("main", putCommit(putTree([...files]), [head], "Edit on GitHub"));
}
const info = (r) => ({ full_name: `${r.owner}/${r.name}`, name: r.name, owner: { login: r.owner }, private: r.private, default_branch: "main", html_url: `https://github.com/${r.owner}/${r.name}` });
function github(method, url, body, accept) {
  const u = new URL(url); const p = u.pathname;
  G.calls.push(`${method} ${p}`);
  if (p === "/user") return [200, { login: "dhyanam" }];
  if (p === "/user/repos" && method === "GET") return [200, [...G.repos.values()].map(info)];
  if (p === "/user/repos" && method === "POST") return [201, info(makeRepo("dhyanam", body.name))];
  const m = /^\/repos\/([^/]+)\/([^/]+)(\/.*)?$/.exec(p); if (!m) return [404, { message: "Not Found" }];
  const r = G.repos.get(`${m[1]}/${m[2]}`); if (!r) return [404, { message: "Not Found" }];
  const rest = m[3] ?? "";
  let x;
  if (!rest) return [200, info(r)];
  if ((x = /^\/git\/ref\/heads\/(.+)$/.exec(rest))) { const s = r.refs.get(decodeURIComponent(x[1])); return s ? [200, { object: { sha: s } }] : [404, { message: "Not Found" }]; }
  if ((x = /^\/git\/refs\/heads\/(.+)$/.exec(rest)) && method === "PATCH") { r.refs.set(decodeURIComponent(x[1]), body.sha); return [200, { object: { sha: body.sha } }]; }
  if (rest === "/git/refs" && method === "POST") { r.refs.set(body.ref.replace("refs/heads/", ""), body.sha); return [201, {}]; }
  if ((x = /^\/git\/commits\/([0-9a-f]+)$/.exec(rest))) { const c = G.commits.get(x[1]); return c ? [200, { sha: x[1], tree: { sha: c.tree } }] : [404, {}]; }
  if (rest === "/git/commits" && method === "POST") { const s = putCommit(body.tree, body.parents, body.message); return [201, { sha: s, html_url: `https://github.com/x/commit/${s}` }]; }
  if ((x = /^\/git\/trees\/([0-9a-f]+)$/.exec(rest))) { const t = G.trees.get(x[1]); return [200, { sha: x[1], tree: [...t].map(([path, sha]) => ({ path, type: "blob", sha, mode: "100644" })) }]; }
  if (rest === "/git/trees" && method === "POST") {
    G.treePosts.push(body.tree.length);
    const files = new Map(G.trees.get(body.base_tree));
    G.lastTree = body.tree.map((e) => e.path);
    for (const e of body.tree) { if (e.sha === null) files.delete(e.path); else files.set(e.path, e.content !== undefined ? putBlob(Buffer.from(e.content, "utf8")) : e.sha); }
    return [201, { sha: putTree([...files]) }];
  }
  if (rest === "/git/blobs" && method === "POST") return [201, { sha: putBlob(Buffer.from(body.content, "base64")) }];
  if ((x = /^\/git\/blobs\/([0-9a-f]+)$/.exec(rest))) return [200, G.blobs.get(x[1]).toString("utf8"), true];
  if ((x = /^\/compare\/([0-9a-f]+)\.\.\.([0-9a-f]+)$/.exec(rest))) {
    const a = filesAt(x[1]), b = filesAt(x[2]); const files = [];
    for (const [k, v] of b) if (a.get(k) !== v) files.push({ filename: k });
    for (const k of a.keys()) if (!b.has(k)) files.push({ filename: k });
    return [200, { files }];
  }
  if ((x = /^\/contents\/(.+)$/.exec(rest)) && method === "GET") { const f = filesAt(u.searchParams.get("ref") ?? r.refs.get("main")).get(decodeURIComponent(x[1])); return f ? [200, G.blobs.get(f).toString("utf8"), true] : [404, { message: "Not Found" }]; }
  return [404, { message: `mock: ${method} ${rest}` }];
}
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "POST, GET, OPTIONS" };
const ghSrv = http.createServer((q, r) => {
  if (q.method === "OPTIONS") { r.writeHead(204, cors); r.end(); return; }
  let n = 0; const parts = [];
  q.on("data", (c) => { n += c.length; parts.push(c); });
  q.on("end", () => {
    if (n > G.limit) { r.writeHead(413, { ...cors, "content-type": "application/json" }); r.end(JSON.stringify({ error: "Body too large" })); return; }
    const b = JSON.parse(Buffer.concat(parts).toString("utf8") || "{}");
    if (q.url === "/vault/revoke") { r.writeHead(200, cors); r.end("{}"); return; }
    if (b.key !== "wk_test") { r.writeHead(401, { ...cors, "x-wren-vault": "1", "content-type": "application/json" }); r.end(JSON.stringify({ message: "This sign-in was removed: connect again in Wren" })); return; }
    const [status, out, raw] = github(b.method, b.url, b.body ? JSON.parse(b.body) : undefined, b.headers?.Accept);
    r.writeHead(status, { ...cors, "content-type": raw ? "text/plain" : "application/json" }); r.end(raw ? out : JSON.stringify(out));
  });
}).listen(GH);
const CONNECT = `http://localhost:${GH}`;
const studioSrv = http.createServer((q, r) => { r.writeHead(200, { "content-type": "text/html" }); r.end(html); }).listen(STUDIO);
const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome" });
const errors = [];
const stub = (c) => c.route(/picsum|wren\.osian\.tech\/starter|fonts\.googleapis|fonts\.gstatic|unsplash/, (r) => r.fulfill({ status: 200, contentType: "text/css", body: "/* stub */" }));
const sctx = await browser.newContext({ viewport: { width: 1440, height: 900 } }); await stub(sctx);
const studio = await sctx.newPage(); studio.setDefaultTimeout(6000); studio.on("pageerror", (e) => errors.push(`studio: ${e.message}`));
await studio.goto(`http://localhost:${STUDIO}/`); await studio.waitForTimeout(400);
await studio.evaluate(() => localStorage.removeItem("nb.prefs.v1"));
await studio.click(".tpl--meridian"); await studio.waitForTimeout(1400);
const st = (fn, arg) => studio.evaluate(fn, arg);
const pid = await st(() => window.__nbStudio.getState().project.id);
await st(([p, u]) => window.__wrenGitKey(p, "wk_test", u), [pid, CONNECT]);
const openGit = async () => { await st(() => { const s = window.__nbStudio.getState(); s.setSettingsTab("git"); s.setSheet("settings"); }); await studio.waitForTimeout(900); };
const repoFiles = (full) => { const r = G.repos.get(full); return filesAt(r.refs.get("main")); };
const text = (full, path) => { const f = repoFiles(full).get(path); return f ? G.blobs.get(f).toString("utf8") : null; };
const toastWait = async (re, ms = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const s = await studio.evaluate(() => document.body.innerText); if (re.test(s)) return s.match(re)[0]; await studio.waitForTimeout(150); } return ""; };

await step("repository picker + new repository", async () => {
  await openGit();
  const body = await studio.locator(".git-settings").innerText();
  check("signed in: the repo picker lists your repositories", /Pick a repository/.test(body) && (await studio.locator(".git-settings select option", { hasText: "dhyanam/old-site" }).count()) === 1, body.slice(0, 200));
  await studio.locator(".git-settings input[aria-label='New repository name']").fill("meridian-site");
  await studio.locator(".git-settings button", { hasText: "Create" }).click(); await studio.waitForTimeout(900);
  const g = await st(() => window.__nbStudio.getState().project.git);
  check("Create makes the repo and picks it", g?.owner === "dhyanam" && g?.repo === "meridian-site" && g?.branch === "main" && G.repos.has("dhyanam/meridian-site"), JSON.stringify(g));
  check("the repo card shows up", /dhyanam\/meridian-site/.test(await studio.locator(".git-repo").innerText()) && /Not pushed yet/.test(await studio.locator(".git-repo").innerText()));
});

await step("first push", async () => {
  G.treePosts = [];
  await studio.locator(".git-settings button", { hasText: "Push now" }).click();
  const msg = await toastWait(/Pushed \d+ changed files[^\n]*/, 20000);
  const files = repoFiles("dhyanam/meridian-site");
  check("the push lands as one commit on main", !!msg && G.commits.get(G.repos.get("dhyanam/meridian-site").refs.get("main")).message.startsWith("Update from Wren"), msg);
  check("exactly the export: package.json, the pages, the project file, the manifest", files.has("package.json") && [...files.keys()].some((k) => /^src\/pages\/Home(Page)?\.tsx$/.test(k)) && files.has("wren.project.json") && files.has(".wren/manifest.json") && files.size > 20, [...files.keys()].slice(0, 12).join(","));
  check("no slug folder prefix, no secrets", ![...files.keys()].some((k) => k.startsWith("meridian") || /\.env(\.local)?$/.test(k)));
  check("the repo's own README stays", text("dhyanam/meridian-site", "README.md") !== null);
  check("big pushes split into smaller trees when the server takes less", G.treePosts.length >= 2, G.treePosts.join(","));
  const proj = JSON.parse(text("dhyanam/meridian-site", "wren.project.json"));
  check("wren.project.json holds the project (no push bookkeeping)", proj.wren === 1 && Array.isArray(proj.project.pages) && proj.project.git?.repo === "meridian-site" && !proj.project.git.lastSha);
  const g = await st(() => window.__nbStudio.getState().project.git);
  check("last push remembered", g.lastSha === G.repos.get("dhyanam/meridian-site").refs.get("main") && g.lastFiles > 20);
});

await step("only what changed", async () => {
  await studio.locator(".git-settings button", { hasText: "Push now" }).click();
  check("pushing again with no edits: nothing to send", !!(await toastWait(/Nothing changed since the last push/)), `${(await studio.evaluate(() => document.body.innerText)).match(/Pushed[^\n]*/)?.[0]} :: ${(G.lastTree ?? []).join(",")}`);
  await st(() => window.__nbStudio.getState().commit((p) => { const q = structuredClone(p); const walk = (n) => { if (n.type === "element.heading" && !q.__done) { n.props.text = "Pushed from Wren heading"; q.__done = 1; } (n.children ?? []).forEach(walk); }; walk(q.pages[0].root); delete q.__done; return q; }));
  await studio.waitForTimeout(300);
  G.treePosts = [];
  await studio.locator(".git-settings input[aria-label='Commit message']").fill("New hero heading");
  await studio.locator(".git-settings button", { hasText: "Push now" }).click();
  const msg = await toastWait(/Pushed \d+ changed files?[^\n]*/, 15000);
  const n = Number(/Pushed (\d+)/.exec(msg)?.[1] ?? 99);
  check("an edit sends only the files it touched", n >= 1 && n <= 8, `${msg} trees=${G.treePosts.join(",")}`);
  const head = G.repos.get("dhyanam/meridian-site").refs.get("main");
  check("with your commit message", G.commits.get(head).message === "New hero heading");
  check("the new text is in the pushed code", [...repoFiles("dhyanam/meridian-site").entries()].some(([k, s]) => /pages\//.test(k) && G.blobs.get(s).toString().includes("Pushed from Wren heading")));
});

await step("edits on GitHub + pull", async () => {
  const proj = JSON.parse(text("dhyanam/meridian-site", "wren.project.json"));
  proj.project.name = "Renamed on GitHub";
  const page = [...repoFiles("dhyanam/meridian-site").keys()].find((k) => /^src\/pages\/Home(Page)?\.tsx$/.test(k));
  ghEdit("dhyanam/meridian-site", { "wren.project.json": JSON.stringify(proj), [page]: "// edited on GitHub\n" });
  await studio.locator(".git-settings button", { hasText: "Check" }).click(); await studio.waitForTimeout(900);
  const banner = await studio.locator(".git-remote").innerText().catch(() => "");
  check("Check spots the newer project + the edited file", /project on GitHub is newer/.test(banner) && /1 file edited on GitHub/.test(banner) && banner.includes(page), banner);
  await studio.locator(".git-settings button", { hasText: "Pull" }).click();
  await toastWait(/Brought in the project/);
  const s = await st(() => ({ name: window.__nbStudio.getState().project.name, id: window.__nbStudio.getState().project.id, git: window.__nbStudio.getState().project.git }));
  check("Pull brings the project in (same project, git settings kept)", s.name === "Renamed on GitHub" && s.id === pid && s.git.repo === "meridian-site" && s.git.lastSha === G.repos.get("dhyanam/meridian-site").refs.get("main"), JSON.stringify(s).slice(0, 200));
  await st(() => { const s = window.__nbStudio.getState(); s.setSettingsTab("versions"); }); await studio.waitForTimeout(600);
  check("your previous version went into Versions first", await studio.evaluate(() => document.querySelector(".settings").innerText.includes("Before pull from GitHub") || [...document.querySelectorAll(".settings input")].some((i) => i.value === "Before pull from GitHub")));
});

await step("files Wren stops writing are removed, yours stay", async () => {
  ghEdit("dhyanam/meridian-site", { "NOTES.md": "mine\n" });
  await st((sha) => window.__nbStudio.getState().commit((p) => ({ ...p, git: { ...p.git, lastSha: sha } })), G.repos.get("dhyanam/meridian-site").refs.get("main"));
  await st(() => { const s = window.__nbStudio.getState(); s.setSettingsTab("general"); s.setSheet("settings"); }); await studio.waitForTimeout(500);
  await studio.locator("button.lang-row", { has: studio.locator(".lang-row__name", { hasText: /^HTML/ }) }).first().click(); await studio.waitForTimeout(500);
  await openGit();
  G.calls = [];
  await studio.locator(".git-settings button", { hasText: "Push now" }).click();
  const msg = await toastWait(/Pushed \d+ changed files?, removed \d+[^\n]*/, 20000);
  const files = repoFiles("dhyanam/meridian-site");
  check("switching to HTML: the React files are removed", !!msg && files.has("index.html") && !files.has("package.json") && ![...files.keys()].some((k) => k.startsWith("src/")), `${msg} :: ${(await studio.locator(".git-settings").innerText()).slice(-300)} :: ${[...files.keys()].slice(0, 8).join(",")}`);
  check("files you added on GitHub stay", files.has("NOTES.md") && files.has("README.md"));
});

await step("auto-push", async () => {
  await st(() => { window.__gitAutoMs = 700; });
  await studio.locator(".git-settings button[role=switch][aria-label='Push by itself']").click(); await studio.waitForTimeout(200);
  const before = G.repos.get("dhyanam/meridian-site").refs.get("main");
  await st(() => window.__nbStudio.getState().commit((p) => ({ ...p, name: "Auto pushed name" })));
  await studio.waitForTimeout(3500);
  const after = G.repos.get("dhyanam/meridian-site").refs.get("main");
  check("an edit pushes by itself a moment later", after !== before && G.commits.get(after).message === "Auto-push from Wren" && JSON.parse(text("dhyanam/meridian-site", "wren.project.json")).project.name === "Auto pushed name");
});

await step("palette + sign-in errors", async () => {
  await st(() => { const s = window.__nbStudio.getState(); s.setSheet(null); s.setPalette(true); }); await studio.waitForTimeout(400);
  await studio.keyboard.type("push to github"); await studio.waitForTimeout(300);
  check("the command palette can push", (await studio.locator("text=Push to GitHub (dhyanam/meridian-site)").count()) >= 1);
  await studio.keyboard.press("Escape");
  await st(([p, u]) => window.__wrenGitKey(p, "wk_revoked", u), [pid, CONNECT]);
  await openGit();
  await studio.locator(".git-settings button", { hasText: "Push now" }).click(); await studio.waitForTimeout(1500);
  check("a removed sign-in says so", /connect again in Wren/.test(await studio.locator(".git-settings").innerText()));
  await studio.screenshot({ path: `${shots}/git.png` });
});

check("no page errors", errors.length === 0, errors.slice(0, 3).join(" | "));
await browser.close(); studioSrv.close(); ghSrv.close();
const failed = results.filter((x) => !x).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
