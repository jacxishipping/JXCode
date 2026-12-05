import http from "node:http";
import { readFileSync } from "node:fs";

const studio = new URL("../../apps/studio/dist/index.html", import.meta.url);
const port = Number(process.argv[2] ?? 4178);
const controls = `<aside aria-label="Recovery test controls" style="position:fixed;z-index:2000;top:62px;right:12px;padding:8px;background:#fff;color:#111;border:1px solid #999;border-radius:8px;font:12px system-ui">
<strong>Recovery test fixture</strong> <span id="fixture-status">Local saves blocked</span>
<button id="fixture-allow" type="button">Allow local saves</button></aside>`;
const fault = `<script>
let blockLocal = true;
let blockRecovery = new URL(location.href).searchParams.get("failure") === "all";
const originalSet = Storage.prototype.setItem;
Storage.prototype.setItem = function(key, value) {
  if (blockLocal && key === "nb.projects.v1") throw new DOMException("Simulated quota error", "QuotaExceededError");
  return originalSet.call(this, key, value);
};
const originalPut = IDBObjectStore.prototype.put;
IDBObjectStore.prototype.put = function(...args) {
  if (blockRecovery && this.name === "versions") throw new DOMException("Simulated IndexedDB failure", "QuotaExceededError");
  return originalPut.apply(this, args);
};
document.getElementById("fixture-status").textContent = blockRecovery ? "All project saves blocked" : "Local saves blocked";
document.getElementById("fixture-allow").addEventListener("click", () => {
  blockLocal = false; blockRecovery = false;
  document.getElementById("fixture-status").textContent = "Project saves allowed";
});
</script>`;
http.createServer((_request, response) => {
  response.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
  response.end(readFileSync(studio, "utf8").replace('<div id="app">', controls + '<div id="app">').replace("<script>", fault + "<script>"));
}).listen(port, "127.0.0.1", () => console.log(`Recovery fixture ready at http://127.0.0.1:${port}`));
