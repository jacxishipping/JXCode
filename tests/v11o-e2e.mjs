// v1.1o Vue / Svelte / Angular exports. The frameworks aren't installed here, so each project is checked offline:
// files + routes, every import resolves, framework template rules (escaped braces + @; since v1.1t only Wren's own
// w.… bindings, ifs + loops are live syntax), TypeScript type-check against small framework stubs, and the runtime driving a real page in the
// browser (motion, tabs, counters, a button action going through the app's navigate). Plus the studio's Framework
// picker, Export button and palette.
import { createRequire } from "node:module";
import http from "node:http";
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const esbuild = require("esbuild");
const html = readFileSync(process.argv[2]);
const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
const ROOT = new URL("..", import.meta.url).pathname;
const STUDIO = 4311, SMOKE = 4312;
const studioSrv = http.createServer((q, r) => { r.writeHead(200, { "content-type": "text/html" }); r.end(html); }).listen(STUDIO);
const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome" });
const results = []; const check = (n, ok, d = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${n}${d ? " :: " + String(d).slice(0, 400) : ""}`); };
const step = async (name, fn) => { try { await fn(); } catch (e) { check(`${name} (step crashed)`, false, String(e.message).split("\n").slice(0, 3).join(" / ")); } };
const errors = [];
const stub = (c) => c.route(/picsum|wren\.osian\.tech\/starter|fonts\.googleapis|fonts\.gstatic|unsplash/, (r) => r.fulfill({ status: 200, contentType: "text/css", body: "/* stub */" }));
const sctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true }); await stub(sctx);
const studio = await sctx.newPage(); studio.setDefaultTimeout(6000); studio.on("pageerror", (e) => errors.push(`studio: ${e.message}`));
await studio.goto(`http://localhost:${STUDIO}/`); await studio.waitForTimeout(400);
await studio.evaluate(() => localStorage.removeItem("nb.prefs.v1"));
await studio.click(".tpl--meridian"); await studio.waitForTimeout(1400);
const base = "/tmp/wren-v11o";
rmSync(base, { recursive: true, force: true });

const write = (dir, files) => { for (const [k, v] of Object.entries(files)) { mkdirSync(dirname(join(dir, k)), { recursive: true }); writeFileSync(join(dir, k), v); } };
const imports = (src) => [...src.matchAll(/(?:import|from)\s*\(?\s*["'](\.{1,2}\/[^"']+)["']/g)].map((m) => m[1]);
const resolves = (dir, from, spec) => { const p = resolve(dirname(join(dir, from)), spec); return [p, `${p}.ts`, `${p}.js`, `${p}/index.ts`].some((x) => existsSync(x)); };
function typecheck(dir, fw, files) {
  const tc = join(dir, ".tc"); mkdirSync(tc, { recursive: true });
  const include = ["../tests-stubs.d.ts"];
  writeFileSync(join(dir, "tests-stubs.d.ts"), readFileSync(join(ROOT, "tests/fw-stubs/stubs.d.ts")));
  for (const [k, v] of Object.entries(files)) {
    if (k.endsWith(".ts") && !k.endsWith(".d.ts") && !k.startsWith("vite.config")) include.push(`../${k}`);
    const sfc = /<script[^>]*lang="ts"[^>]*>([\s\S]*?)<\/script>/.exec(v);
    if (sfc && (k.endsWith(".vue") || k.endsWith(".svelte"))) {
      const prelude = k.endsWith(".svelte") ? "declare const $path: string;\ndeclare function $derived<T>(v: T): T;\ndeclare function $effect(fn: () => void): void;\n" : "";
      const out = join(dir, `${k}.check.ts`); writeFileSync(out, prelude + sfc[1].replace(/from "\.\.\//g, 'from "../').replace(/from "\.\//g, 'from "./') + "\nexport {};\n");
      include.push(`../${k}.check.ts`);
    }
  }
  writeFileSync(join(tc, "tsconfig.json"), JSON.stringify({ compilerOptions: { target: "ES2022", module: "ESNext", moduleResolution: "bundler", strict: true, noEmit: true, skipLibCheck: true, experimentalDecorators: true, lib: ["ES2022", "DOM", "DOM.Iterable"], types: [], allowImportingTsExtensions: false, noImplicitReturns: true }, files: include }));
  const r = spawnSync(process.execPath, ["/opt/sd-artifact/node_modules/typescript/bin/tsc", "-p", tc], { encoding: "utf8" });
  return (r.stdout + r.stderr).trim();
}

const sites = {};
for (const fw of ["vue", "svelte", "angular"]) {
  await step(fw, async () => {
    const files = await studio.evaluate((f) => window.__wrenFrameworkSite(window.__nbStudio.getState().project, f), fw);
    sites[fw] = files;
    const dir = join(base, fw); write(dir, files);
    const keys = Object.keys(files);
    const pageDir = fw === "angular" ? "src/app/pages" : "src/pages";
    const ext = fw === "vue" ? ".vue" : fw === "svelte" ? ".svelte" : ".component.ts";
    const pageFiles = keys.filter((k) => k.startsWith(pageDir) && k.endsWith(ext));
    check(`${fw}: a component per page + not found`, pageFiles.length === 5, pageFiles.join(" "));
    check(`${fw}: package.json, runtime, styles, logic engine, CI`, ["package.json", "src/styles.css", "public/wren-logic.js", ".github/workflows/build.yml", "README.md", "public/_redirects"].every((k) => keys.includes(k)) && keys.some((k) => k.endsWith("wren-app.js")) && keys.some((k) => k.endsWith("wren-app.d.ts")));
    const pkg = JSON.parse(files["package.json"]);
    const deps = { ...pkg.dependencies, ...pkg.devDependencies };
    check(`${fw}: framework dependencies`, fw === "vue" ? deps.vue && deps["vue-router"] && deps.vite && deps["@vitejs/plugin-vue"] : fw === "svelte" ? deps.svelte && deps.vite && deps["@sveltejs/vite-plugin-svelte"] : deps["@angular/core"] && deps["@angular/router"] && deps["@angular/build"] && deps["@angular/cli"], JSON.stringify(deps));
    const bad = [];
    for (const [k, v] of Object.entries(files)) if (/\.(ts|vue|svelte)$/.test(k) && !k.endsWith(".d.ts")) for (const spec of imports(v)) if (!resolves(dir, k, spec)) bad.push(`${k} → ${spec}`);
    check(`${fw}: every relative import resolves`, bad.length === 0, bad.slice(0, 4).join(", "));
    const home = files[fw === "angular" ? "src/app/pages/home.component.html" : `${pageDir}/Home${fw === "vue" ? ".vue" : ".svelte"}`] ?? "";
    check(`${fw}: home template holds the drawn page`, home.includes("Brands that") && home.includes("b-navbar__link"));
    // v1.1t: templates hold Vue syntax only where Wren put it (w.… helpers); the drawn text's own {{ is escaped.
    if (fw === "vue") check("vue: no stray {{ }} in the templates", pageFiles.every((k) => !/\{\{/.test(files[k].split("<script")[0].replace(/\{\{ w\.[^}]*\}\}/g, "").replace(/\{\{ '\{\{' \}\}/g, ""))) && pageFiles.every((k) => !files[k].includes("v-pre")));
    if (fw === "svelte") {
      const loose = pageFiles.filter((k) => { const m = files[k].split("</script>").slice(1).join("</script>"); return /[{}]/.test(m.replace("bind:this={root}", "").replace(/\{(#if|#each|:else) w\.[^}]*\}|\{\/(if|each)\}|\{!?w\.[^}]*\}/g, "")); });
      check("svelte: no raw braces in markup", loose.length === 0, loose.join(" "));
    }
    if (fw === "angular") {
      const tpls = keys.filter((k) => k.endsWith(".component.html"));
      const strip = (h) => h.replace(/@(if|for) \((?:[^()]|\([^()]*\))*\) \{/g, "").replace(/\{\{ w\.[^}]*\}\}/g, "").replace(/\[attr\.\w+\]="w\.[^"]*"/g, "");
      check("angular: templates escape { } @ (except Wren's own @if / @for / {{ w.… }})", tpls.length === 5 && tpls.every((k) => !/[{@]/.test(strip(files[k]))), tpls.find((k) => /[{@]/.test(strip(files[k]))) ?? "");
      check("angular: routes + standalone components", files["src/app/app.routes.ts"].includes('path: "work"') && files["src/app/pages/work.component.ts"].includes("standalone: true") && files["src/app/pages/work.component.ts"].includes("CUSTOM_ELEMENTS_SCHEMA"));
      const ng = JSON.parse(files["angular.json"]);
      check("angular: angular.json builds with @angular/build", ng.projects.site.architect.build.builder === "@angular/build:application");
    }
    if (fw === "vue") check("vue: router has every page + catch-all", ["\"/\"", "\"/work\"", "\"/studio\"", "\"/contact\"", "/:pathMatch(.*)*"].every((x) => files["src/router.ts"].includes(x)));
    const tsOut = typecheck(dir, fw, files);
    check(`${fw}: TypeScript type-checks (against framework stubs)`, tsOut === "", tsOut.split("\n").slice(0, 4).join(" | "));
    check(`${fw}: CSS keeps absolute /assets links (bundler-safe)`, !/url\((["']?)assets\//.test(files["src/styles.css"]));
  });
}

// The runtime driving a page the way the frameworks do: mount on the page element, links through navigate.
await step("runtime in a page", async () => {
  const dir = join(base, "svelte");
  writeFileSync(join(dir, "smoke-entry.ts"), `import { createWrenApp } from "./src/wren/wren-app.js";\nimport { PAGES } from "./src/wren/pages";\nimport { BUNDLE } from "./src/wren/bundle";\nconst went: string[] = []; (window as any).__went = went;\nconst app = createWrenApp({ bundle: BUNDLE, navigate: (to) => { went.push(to); } });\nconst root = document.getElementById("page")!;\n(window as any).__stop = app.mount(root, PAGES["/"]!);\n`);
  await esbuild.build({ entryPoints: [join(dir, "smoke-entry.ts")], bundle: true, outfile: join(dir, "smoke.js"), format: "iife", logLevel: "error" });
  const markup = /class="wren-page">([\s\S]*)<\/div>\s*$/.exec(sites.svelte["src/pages/Home.svelte"])?.[1] ?? "";
  const page = `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="/src/styles.css"><script src="/public/wren-logic.js"></script></head><body><div id="page" class="wren-page">${markup.replace(/&#123;/g, "{").replace(/&#125;/g, "}")}</div><script src="/smoke.js"></script></body></html>`;
  writeFileSync(join(dir, "smoke.html"), page);
  const srv = http.createServer((q, r) => { const f = join(dir, q.url.split("?")[0]); if (!existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { "content-type": f.endsWith(".js") ? "text/javascript" : f.endsWith(".css") ? "text/css" : "text/html" }); r.end(readFileSync(f)); }).listen(SMOKE);
  const c = await browser.newContext({ viewport: { width: 1440, height: 900 } }); await stub(c);
  const p = await c.newPage(); p.on("pageerror", (e) => errors.push(`smoke: ${e.message}`));
  await p.goto(`http://localhost:${SMOKE}/smoke.html`); await p.waitForTimeout(1500);
  check("runtime: appear motion runs", (await p.locator("[data-appear].is-in, [data-appeared]").count()) >= 3);
  const tabs = p.locator(".l-tabs").first(); await tabs.scrollIntoViewIfNeeded(); await tabs.locator(".l-tabs__tab").nth(1).click(); await p.waitForTimeout(150);
  check("runtime: tabs switch", await tabs.locator(":scope > .l-tabs__pane").nth(1).isVisible());
  await p.locator(".el-counter").first().scrollIntoViewIfNeeded(); await p.waitForTimeout(2100);
  check("runtime: counters count", (await p.locator(".el-counter").first().innerText()).trim() === "16 weeks");
  await p.click("button:has-text('Start a project')"); await p.waitForTimeout(300);
  await p.click(".b-navbar__link:has-text('Work')"); await p.waitForTimeout(200);
  const went = await p.evaluate(() => window.__went);
  check("runtime: button action + links go through the app's router", went.includes("/contact") && went.includes("/work") && new URL(p.url()).pathname === "/smoke.html", JSON.stringify(went));
  await p.evaluate(() => window.__stop());
  check("runtime: unmount cleans up without errors", true);
  await p.screenshot({ path: `${shots}/runtime.png` });
  await c.close(); srv.close();
});

await step("studio: Framework picker + Export", async () => {
  await studio.evaluate(() => window.__nbStudio.getState().setSheet("settings")); await studio.waitForTimeout(500);
  check("Settings has a Framework picker", (await studio.locator("[data-framework-picker] .seg__opt").count()) === 4);
  await studio.locator("[data-framework-picker] .seg__opt:has-text('Svelte')").click(); await studio.waitForTimeout(300);
  check("picking Svelte is saved", (await studio.evaluate(() => window.__nbStudio.getState().project.targets.framework)) === "svelte");
  check("Export button says Svelte", (await studio.locator(".settings button:has-text('Export Svelte project')").count()) === 1);
  const dl = studio.waitForEvent("download", { timeout: 8000 });
  await studio.click(".settings button:has-text('Export Svelte project')");
  check("downloads -svelte.zip", (await dl).suggestedFilename().endsWith("-svelte.zip"));
  await studio.evaluate(() => window.__nbStudio.getState().setSheet(null)); await studio.waitForTimeout(400);
  await studio.keyboard.press("Control+k"); await studio.waitForTimeout(300); await studio.keyboard.type("Angular"); await studio.waitForTimeout(300);
  check("palette: Export as Angular project", (await studio.locator("text=Export as Angular project").count()) >= 1);
  await studio.keyboard.press("Escape");
});

check("no page errors", errors.length === 0, errors.slice(0, 3).join(" | "));
await browser.close(); studioSrv.close();
const failed = results.filter((x) => !x).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
