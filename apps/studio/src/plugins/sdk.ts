/**
 * v1.0o: what runs inside a plugin's sandbox. The iframe has sandbox="allow-scripts" only (opaque origin: no
 * studio storage, cookies, popups, forms or navigation) and a CSP with default-src 'none', so its only way out
 * is postMessage to the studio, which checks every call against what the user granted.
 */

const SDK = String.raw`(() => {
  "use strict";
  const MODE = document.documentElement.dataset.mode || "worker";
  let seq = 0;
  const pending = new Map();
  const handlers = { commands: {}, tools: {}, exporters: {} };
  const panels = {};
  const listeners = {};
  const post = (m) => parent.postMessage(Object.assign({ wrenPlugin: 1 }, m), "*");
  const call = (method, params) => new Promise((resolve, reject) => { const id = ++seq; pending.set(id, { resolve, reject }); post({ kind: "call", id, method, params: params === undefined ? null : JSON.parse(JSON.stringify(params)) }); });
  const plain = (v) => { try { return v === undefined ? null : JSON.parse(JSON.stringify(v)); } catch { return String(v); } };
  window.addEventListener("message", (e) => {
    if (e.source !== parent) return;
    const m = e.data;
    if (!m || m.wrenPlugin !== 1) return;
    if (m.kind === "reply") {
      const p = pending.get(m.id); if (!p) return; pending.delete(m.id);
      if (m.error) p.reject(new Error(m.error)); else p.resolve(m.result);
    } else if (m.kind === "event") {
      if (m.name === "theme") document.documentElement.dataset.theme = m.data;
      for (const f of listeners[m.name] || []) { try { f(m.data); } catch (err) { console.error(err); } }
    } else if (m.kind === "invoke") {
      const h = (handlers[m.what] || {})[m.key];
      if (!h) { post({ kind: "result", id: m.id, error: "This plugin doesn't handle " + m.what.replace(/s$/, "") + " \"" + m.key + "\"" }); return; }
      Promise.resolve().then(() => h(m.args)).then((r) => post({ kind: "result", id: m.id, result: plain(r) }), (err) => post({ kind: "result", id: m.id, error: String(err && err.message || err) }));
    }
  });
  const log = (level) => (...args) => { post({ kind: "log", level, text: args.map((a) => typeof a === "string" ? a : (() => { try { return JSON.stringify(a); } catch { return String(a); } })()).join(" ").slice(0, 2000) }); };
  console.log = log("info"); console.info = log("info"); console.warn = log("warn"); console.error = log("error"); console.debug = log("info");
  window.addEventListener("error", (e) => log("error")(e.message + (e.lineno ? " (line " + e.lineno + ")" : "")));
  window.addEventListener("unhandledrejection", (e) => log("error")("Unhandled: " + (e.reason && e.reason.message || e.reason)));
  const fn = (f, what) => { if (typeof f !== "function") throw new TypeError(what + " needs a function"); return f; };
  const wren = Object.freeze({
    mode: MODE,
    call: (tool, args) => call("call", { tool, args: args || {} }),
    project: Object.freeze({ summary: () => call("project.summary"), get: () => call("project.get") }),
    selection: Object.freeze({ get: () => call("selection.get"), set: (ids) => call("selection.set", { ids: [].concat(ids) }) }),
    layers: Object.freeze({
      get: (id) => call("layers.get", { id }),
      find: (q) => call("layers.find", q || {}),
      update: (id, change) => call("layers.update", { id, change: change || {} }),
      add: (parent, layer) => call("layers.add", { parent, layer: layer || {} }),
      remove: (id) => call("layers.remove", { id }),
    }),
    blocks: Object.freeze({ insert: (block, values) => call("blocks.insert", { block, values: values || {} }) }),
    export: Object.freeze({ files: () => call("export.files") }),
    net: Object.freeze({ fetch: (url, init) => call("net.fetch", { url: String(url), init: init || {} }) }),
    storage: Object.freeze({
      get: (key) => call("storage.get", { key }), set: (key, value) => call("storage.set", { key, value: plain(value) }),
      remove: (key) => call("storage.remove", { key }), keys: () => call("storage.keys"),
    }),
    ui: Object.freeze({
      notify: (text) => call("ui.notify", { text: String(text) }),
      openPanel: (id) => call("ui.openPanel", { id }),
      panel: (id, render) => { panels[id] = fn(render, "ui.panel"); if (MODE === "panel:" + id) Promise.resolve().then(() => render(document.getElementById("root"))).catch((err) => log("error")(String(err && err.message || err))); },
    }),
    commands: Object.freeze({ handle: (id, f) => { handlers.commands[id] = fn(f, "commands.handle"); }, run: (id) => call("commands.run", { id }) }),
    tools: Object.freeze({ handle: (name, f) => { handlers.tools[name] = fn(f, "tools.handle"); } }),
    exporters: Object.freeze({ handle: (id, f) => { handlers.exporters[id] = fn(f, "exporters.handle"); } }),
    on: (name, f) => { (listeners[name] = listeners[name] || []).push(fn(f, "on")); return () => { listeners[name] = (listeners[name] || []).filter((x) => x !== f); }; },
  });
  Object.defineProperty(window, "wren", { value: wren, writable: false, configurable: false });
  window.addEventListener("load", () => post({ kind: "ready" }));
})();`;

const CSS = `
:root{color-scheme:light dark;--fg:#1c1c1e;--sub:#6e6e73;--bg:#fff;--fill:rgba(120,120,128,.12);--line:rgba(60,60,67,.18);--accent:#0a84ff}
:root[data-theme=dark]{--fg:#f2f2f7;--sub:#98989f;--bg:#1c1c1e;--fill:rgba(120,120,128,.24);--line:rgba(84,84,88,.6)}
*{box-sizing:border-box}html,body{margin:0;background:var(--bg);color:var(--fg);font:14px/1.45 -apple-system,BlinkMacSystemFont,"SF Pro Text","Segoe UI",Roboto,system-ui,sans-serif}
#root{padding:16px}h1,h2,h3{margin:0 0 8px;font-weight:700;letter-spacing:-.01em}h3{font-size:17px}p{margin:0 0 10px;color:var(--sub)}
button{font:inherit;font-weight:600;border:0;border-radius:999px;padding:7px 14px;background:var(--tint);color:#fff;cursor:pointer}button.gray{background:var(--fill);color:var(--fg)}button:disabled{opacity:.45}
input,select,textarea{font:inherit;color:inherit;background:var(--fill);border:0;border-radius:10px;padding:7px 10px;width:100%}label{display:block;margin:8px 0 4px;font-weight:600;font-size:13px}
.row{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:8px 0}.card{background:var(--fill);border-radius:12px;padding:10px 12px;margin:8px 0}
table{border-collapse:collapse;width:100%}td,th{text-align:left;padding:6px 4px;border-bottom:1px solid var(--line);font-size:13px}`;

/** The iframe document for a plugin: "worker" (commands, tools, exporters) or "panel:<id>". */
export function pluginDoc(main: string, mode: string, theme: "light" | "dark"): string {
  const safe = main.replace(/<\/script/gi, "<\\/script").replace(/<!-{2}/g, "<\\!-" + "-");
  return `<!doctype html><html data-mode="${mode.replace(/[^a-z0-9:-]/gi, "")}" data-theme="${theme}"><head><meta charset="utf-8">`
    + `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:">`
    + `<meta name="viewport" content="width=device-width,initial-scale=1"><style>${CSS}</style></head><body><div id="root"></div>`
    + `<script>${SDK}</script><script>${safe}\n</script></body></html>`;
}

export const SANDBOX = "allow-scripts";
