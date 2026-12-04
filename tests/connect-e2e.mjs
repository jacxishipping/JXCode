// Exported v1.0a app "Connect": a list loaded from an open API on page load, a secret header-key API and a bearer
// GraphQL API called through the app's own /api/connect function, secrets only on the server.
import { createRequire } from "node:module";
import http from "node:http";
import { readFileSync, mkdirSync, writeFileSync, existsSync } from "node:fs";
import { join, extname } from "node:path";
import { startMockApi } from "./mock-api.mjs";
const require = createRequire("/opt/sd-artifact/node_modules/");
const esbuild = require("esbuild");
const { chromium } = require("playwright");
const appDir = process.argv[2], shotDir = process.argv[3];
mkdirSync(shotDir, { recursive: true });
const dist = join(appDir, ".e2e"); mkdirSync(dist, { recursive: true });
await esbuild.build({ entryPoints: [join(appDir, "src/main.tsx")], bundle: true, outdir: dist, format: "esm", splitting: true, jsx: "automatic", nodePaths: ["/opt/sd-artifact/node_modules"], loader: { ".css": "css" }, define: { "process.env.NODE_ENV": '"production"' }, logLevel: "error" });
await esbuild.build({ entryPoints: [join(appDir, "api/connect.ts")], bundle: true, platform: "node", format: "esm", outfile: join(dist, "server/connect.mjs"), logLevel: "error" });
writeFileSync(join(dist, "index.html"), readFileSync(join(appDir, "index.html"), "utf8").replace('<script type="module" src="/src/main.tsx"></script>', '<link rel="stylesheet" href="/main.css"><script type="module" src="/main.js"></script>'));
process.env.WEATHER_API_KEY = "s3cret"; process.env.GRAPH_TOKEN = "gtok";
const { POST } = await import(join(dist, "server/connect.mjs"));
const api = startMockApi(4231);
const types = { ".js": "text/javascript", ".css": "text/css", ".html": "text/html" };
const server = http.createServer(async (req, res) => {
  if (req.url === "/api/connect") {
    let body = ""; for await (const ch of req) body += ch;
    const out = await POST(new Request("http://localhost/api/connect", { method: req.method, body: req.method === "POST" ? body : undefined }));
    res.writeHead(out.status, { "content-type": out.headers.get("content-type") ?? "application/json" }); res.end(await out.text()); return;
  }
  const f = join(dist, req.url.split("?")[0]);
  if (extname(f) && existsSync(f)) { res.writeHead(200, { "content-type": types[extname(f)] ?? "application/octet-stream" }); res.end(readFileSync(f)); }
  else if (extname(f)) { res.writeHead(404); res.end(); } else { res.writeHead(200, { "content-type": "text/html" }); res.end(readFileSync(join(dist, "index.html"))); }
}).listen(4232);
const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome" });
const results = []; const check = (n, ok, d = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${n}${d ? " :: " + d : ""}`); };
const step = async (name, fn) => { try { await fn(); } catch (e) { check(`${name} (step crashed)`, false, String(e.message).split("\n").slice(0, 2).join(" / ")); } };
const page = await browser.newPage({ viewport: { width: 1280, height: 860 } }); const errors = []; page.on("pageerror", (e) => errors.push(e.message));
const direct = []; page.on("request", (r) => { if (r.url().startsWith("http://localhost:4231")) direct.push(r.url()); });
await page.goto("http://localhost:4232/"); await page.waitForTimeout(900);

await step("data source on page load", async () => {
  const names = await page.locator(".l-repeat").first().locator("p").allTextContents();
  check("list filled from the open API when the page opens", names.join("|") === "Brass lamp|Oak stool|Linen throw", names.join("|"));
  check("open API called straight from the browser", direct.some((u) => u.startsWith("http://localhost:4231/products")), direct.join(" "));
});
await step("secret REST via /api/connect", async () => {
  await page.locator("button.btn", { hasText: "Get forecast" }).click(); await page.waitForTimeout(500);
  check("header-key API answered through the server", (await page.locator("p", { hasText: /^Temp: / }).textContent()) === "Temp: 31", await page.locator("p", { hasText: /^Temp: / }).textContent());
  const up = api.log.find((x) => x.path === "/forecast/Pune");
  check("server added the key, the browser never called it", up?.headers["x-api-key"] === "s3cret" && !direct.some((u) => u.includes("/forecast")));
});
await step("GraphQL with a bearer token", async () => {
  await page.locator("button.btn", { hasText: "Load users" }).click(); await page.waitForTimeout(500);
  const names = await page.locator(".l-repeat").nth(1).locator("p").allTextContents();
  check("GraphQL variables typed (limit 2) + list mapped", names.join("|") === "Ada|Grace", names.join("|"));
});
await step("no secrets in the browser bundle", async () => {
  const js = readFileSync(join(dist, "main.js"), "utf8") + [...new Set(readFileSync(join(dist, "main.js"), "utf8").match(/chunk-[\w]+\.js/g) ?? [])].map((c) => existsSync(join(dist, c)) ? readFileSync(join(dist, c), "utf8") : "").join("");
  check("keys + secret connection specs stay server-side", !js.includes("s3cret") && !js.includes("gtok") && !js.includes('"WEATHER"') && !js.includes("/forecast/{city}"));
});
check("no runtime errors", errors.length === 0, errors.slice(0, 3).join(" | "));
console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
await browser.close(); server.close(); await api.close();
process.exit(results.every(Boolean) ? 0 : 1);
