// Wren desktop bridge: the studio page asks the main process for things a browser page can't do.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("wrenNative", {
  platform: "desktop",
  /** API calls without browser CORS limits (only http/https). */
  fetch: (url, init) => ipcRenderer.invoke("wren:fetch", String(url), init ?? {}),
  /** OAuth 2 sign-in in the system browser with a loopback redirect (RFC 8252) + PKCE. */
  oauth: (app) => ipcRenderer.invoke("wren:oauth", app),
  /** One-click sign-in through Wren Connect: system browser, back to a loopback address (v1.0d). */
  connectOAuth: (startUrl, state) => ipcRenderer.invoke("wren:connect-oauth", String(startUrl), String(state)),
  /** Agents on this computer: MCP on 127.0.0.1, answered by this window (v1.0b). */
  mcp: {
    start: () => ipcRenderer.invoke("wren:mcp-start"),
    stop: () => ipcRenderer.invoke("wren:mcp-stop"),
    send: (conn, msg, related) => ipcRenderer.send("wren:mcp-send", String(conn), msg, related),
    drop: (conn) => ipcRenderer.invoke("wren:mcp-drop", String(conn)),
    onEvent: (cb) => {
      const h = (_e, ev) => cb(ev);
      ipcRenderer.on("wren:mcp-evt", h);
      return () => ipcRenderer.removeListener("wren:mcp-evt", h);
    },
  },
});
