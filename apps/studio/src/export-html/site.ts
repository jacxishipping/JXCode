/** wren.js for the plain HTML export (v1.1n): every page boots the site runtime on load. */
import { createWrenApp, type PageData } from "./app.ts";

const json = <T,>(id: string): T | null => { try { return JSON.parse(document.getElementById(id)?.textContent || "null") as T; } catch { return null; } };
function boot() {
  // Opened straight from disk: folder links need their index.html.
  if (location.protocol === "file:") for (const a of document.querySelectorAll<HTMLAnchorElement>("a[href]")) { const h = a.getAttribute("href")!; if (!/^[a-z]+:|^#|^\/\//i.test(h) && /(^|\/)$|^\.\.?$/.test(h.split(/[?#]/)[0]!)) a.setAttribute("href", h.replace(/^([^?#]*?)\/?([?#].*)?$/, (_m, p: string, rest = "") => `${p ? `${p}/` : ""}index.html${rest}`)); }
  const data = json<PageData>("wren-page") ?? { root: "./", nodes: {} };
  createWrenApp({ bundle: document.getElementById("wren-bundle")?.textContent, server: !!data.server }).mount(document.body, data);
}
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
