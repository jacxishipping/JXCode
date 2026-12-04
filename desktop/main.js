// Wren desktop shell (Electron). Loads the single-file studio build.
const { app, BrowserWindow, shell, nativeTheme, Menu, ipcMain, net } = require("electron");
const path = require("path");
const http = require("http");
const fs = require("fs");
const crypto = require("crypto");
const { localMcp, stdioBridge } = require("./mcp-bridge.js");

// Same data folder as the older "No-Code Studio" builds, so projects saved there are still here after the rename.
try { const old = path.join(app.getPath("appData"), "No-Code Studio"); if (fs.existsSync(old)) app.setPath("userData", old); } catch {}

// ---- Integrations bridge (v1.0): API calls without CORS + OAuth with a loopback redirect ----
const okUrl = (u) => { try { const x = new URL(u); return x.protocol === "https:" || x.protocol === "http:"; } catch { return false; } };

ipcMain.handle("wren:fetch", async (_e, url, init) => {
  if (!okUrl(url)) throw new Error("Only http(s) URLs");
  const res = await net.fetch(url, { method: init.method || "GET", headers: init.headers || {}, body: init.body, signal: AbortSignal.timeout(20000) });
  const text = await res.text();
  if (text.length > 5_000_000) throw new Error("Reply bigger than 5 MB");
  return { status: res.status, statusText: res.statusText, headers: Object.fromEntries(res.headers.entries()), text };
});

ipcMain.handle("wren:oauth", async (_e, o) => {
  if (!okUrl(o.authorizeUrl) || !okUrl(o.tokenUrl)) throw new Error("OAuth URLs must be http(s)");
  const server = http.createServer();
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const redirect = `http://127.0.0.1:${server.address().port}/callback`;
  try {
    const code = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("Sign-in timed out")), 5 * 60_000);
      server.on("request", (req, res) => {
        const u = new URL(req.url || "/", redirect);
        if (u.pathname !== "/callback") { res.writeHead(404).end(); return; }
        const done = (msg) => { res.writeHead(200, { "Content-Type": "text/html" }).end(`<p style="font:600 16px system-ui;margin:40px;text-align:center">${msg}</p>`); };
        if (u.searchParams.get("state") !== o.state) { done("Something went wrong: start again from Wren."); return; }
        clearTimeout(timer);
        if (u.searchParams.get("error")) { done("Sign-in was cancelled."); reject(new Error(u.searchParams.get("error_description") || u.searchParams.get("error"))); return; }
        done("Signed in. You can close this tab and go back to Wren.");
        resolve(u.searchParams.get("code") || "");
      });
      const url = new URL(o.authorizeUrl);
      url.searchParams.set("response_type", "code");
      url.searchParams.set("client_id", o.clientId);
      url.searchParams.set("redirect_uri", redirect);
      if (o.scopes && o.scopes.trim()) url.searchParams.set("scope", o.scopes.trim());
      url.searchParams.set("state", o.state);
      if (o.pkce) { url.searchParams.set("code_challenge", o.challenge); url.searchParams.set("code_challenge_method", "S256"); }
      shell.openExternal(url.toString());
    });
    const form = new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: redirect, client_id: o.clientId });
    if (o.pkce) form.set("code_verifier", o.verifier);
    if (o.clientSecret) form.set("client_secret", o.clientSecret);
    const res = await net.fetch(o.tokenUrl, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" }, body: form.toString() });
    const body = await res.json().catch(() => ({}));
    if (!res.ok || !body.access_token) throw new Error(body.error_description || body.error || `Token exchange failed (${res.status})`);
    return body;
  } finally { server.close(); }
});

// One-click sign-in through Wren Connect (v1.0d): Connect sends the browser back to this loopback address.
ipcMain.handle("wren:connect-oauth", async (_e, startUrl, state) => {
  if (!okUrl(startUrl)) throw new Error("Connect address must be http(s)");
  const server = http.createServer();
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const back = `http://127.0.0.1:${server.address().port}/cb`;
  try {
    return await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("Sign-in timed out")), 5 * 60_000);
      server.on("request", (req, res) => {
        const u = new URL(req.url || "/", back);
        if (u.pathname !== "/cb") { res.writeHead(404).end(); return; }
        const page = (msg) => res.writeHead(200, { "Content-Type": "text/html" }).end(`<body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#1C1E26;color:#F3EEE8;font:600 16px system-ui"><p>${msg}</p></body>`);
        if (u.searchParams.get("state") !== String(state)) { page("Something went wrong: start again from Wren."); return; }
        clearTimeout(timer);
        const q = Object.fromEntries(["code", "error", "error_description", "accounts_server"].filter((k) => u.searchParams.get(k)).map((k) => [k, u.searchParams.get(k)]));
        page(q.code ? "Connected. You can close this tab and go back to Wren." : "Sign-in was cancelled.");
        resolve(q);
      });
      const url = new URL(startUrl);
      url.searchParams.set("return", back);
      shell.openExternal(url.toString());
    });
  } finally { server.close(); }
});

function createWindow() {
  const win = new BrowserWindow({
    width: 1440, height: 920, minWidth: 380, minHeight: 600,
    title: "JXCode",
    backgroundColor: nativeTheme.shouldUseDarkColors ? "#000000" : "#F2F2F7",
    autoHideMenuBar: true,
    icon: path.join(__dirname, "build", "icon.png"),
    webPreferences: { contextIsolation: true, sandbox: true, spellcheck: true, preload: path.join(__dirname, "preload.js") },
  });
  win.loadFile(path.join(__dirname, "app", "index.html"));
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: "deny" }; });
}

// ---- Agents on this computer (v1.0b): MCP on 127.0.0.1, answered by the studio window that has the project open ----
const mcpFile = () => path.join(app.getPath("userData"), "mcp.json");
const readMcp = () => { try { return JSON.parse(fs.readFileSync(mcpFile(), "utf8")); } catch { return {}; } };
const saveMcp = (c) => { fs.mkdirSync(path.dirname(mcpFile()), { recursive: true }); fs.writeFileSync(mcpFile(), JSON.stringify(c), { mode: 0o600 }); };
let mcp = null;
let mcpWin = null;
ipcMain.handle("wren:mcp-start", async (e) => {
  mcpWin = BrowserWindow.fromWebContents(e.sender);
  const saved = readMcp();
  const token = saved.token || crypto.randomBytes(24).toString("base64url");
  if (!mcp) mcp = await localMcp({ token, onEvent: (ev) => { if (mcpWin && !mcpWin.isDestroyed()) mcpWin.webContents.send("wren:mcp-evt", ev); } });
  saveMcp({ port: mcp.port, token });
  // Portable builds run from a temp copy: point agents at the real .exe
  return { url: mcp.url, token, exe: process.env.PORTABLE_EXECUTABLE_FILE || process.execPath };
});
ipcMain.on("wren:mcp-send", (_e, conn, msg, related) => { if (mcp) mcp.send(conn, msg, related); });
ipcMain.handle("wren:mcp-drop", (_e, conn) => (mcp ? mcp.drop(conn) : false));
ipcMain.handle("wren:mcp-stop", async () => { if (mcp) { const m = mcp; mcp = null; await m.stop(); } });

if (process.argv.includes("--mcp-stdio")) {
  // Claude Desktop and other stdio-only clients start "Wren --mcp-stdio": pass stdio through to the Wren window
  // that's sharing on this computer (the token stays in Wren's own settings, not in the client's config).
  if (app.dock) app.dock.hide();
  const c = readMcp();
  stdioBridge({ url: `http://127.0.0.1:${c.port || 7801}/mcp`, token: c.token || "", input: process.stdin, write: (line) => process.stdout.write(line) })
    .then(() => app.exit(0), () => app.exit(1));
} else {
  Menu.setApplicationMenu(null);
  app.whenReady().then(createWindow);
  app.on("window-all-closed", () => app.quit());
  app.on("before-quit", () => { if (mcp) mcp.stop(); });
}
