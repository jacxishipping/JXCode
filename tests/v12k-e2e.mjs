// v1.2k: exports open with a double-click. React (default) + Vue zips carry preview/ (the plain HTML site) and their
// index.html jumps there from file://; Meridian's photos come from Wren's own starter set, not picsum.
import { createRequire } from "node:module";
import http from "node:http";
import { readFileSync, mkdirSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { execSync } from "node:child_process";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const html = readFileSync(process.argv[2]);
const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
const STUDIO = 4407;
const results = []; const check = (n, ok, d = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${n}${d ? " :: " + String(d).slice(0, 400) : ""}`); };
const step = async (name, fn) => { try { await fn(); } catch (e) { check(`${name} (step crashed)`, false, String(e.message).split("\n").slice(0, 4).join(" / ")); } };
const srv = http.createServer((q, r) => { r.writeHead(200, { "content-type": "text/html" }); r.end(html); }).listen(STUDIO);
const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome" });
const errors = [];
const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, acceptDownloads: true });
let picsum = 0, starter = 0;
await ctx.route(/picsum/, (r) => { picsum++; r.abort(); });
await ctx.route(/wren\.osian\.tech\/starter\//, (r) => { starter++; const n = new URL(r.request().url()).pathname.split("/").pop(); const f = `/tmp/starter/${n}`; existsSync(f) ? r.fulfill({ status: 200, contentType: "image/webp", body: readFileSync(f) }) : r.fulfill({ status: 200, contentType: "image/svg+xml", body: "<svg xmlns='http://www.w3.org/2000/svg' width='4' height='3'/>" }); });
await ctx.route(/fonts\.googleapis|fonts\.gstatic/, (r) => r.abort());
const studio = await ctx.newPage(); studio.setDefaultTimeout(8000); studio.on("pageerror", (e) => errors.push(`studio: ${e.message}`));
await studio.goto(`http://localhost:${STUDIO}/`); await studio.waitForTimeout(400);
await studio.evaluate(() => localStorage.removeItem("nb.prefs.v1"));
await studio.click(".tpl--meridian"); await studio.waitForTimeout(2200);
const st = (fn, arg) => studio.evaluate(fn, arg);
await step("photos", async () => {
  const f = studio.frameLocator("iframe[title=Canvas]").first();
  await f.locator("img").first().waitFor({ timeout: 8000 });
  const imgs = await f.locator("img").evaluateAll((els) => els.map((e) => e.src));
  check("Meridian's photos are Wren's own (none from picsum)", imgs.length > 3 && imgs.every((s) => !/picsum/.test(s)) && imgs.some((s) => /wren\.osian\.tech\/starter\//.test(s)), imgs.slice(0, 3).join(" "));
  const proj = await st(() => JSON.stringify(window.__nbStudio.getState().project));
  check("…and nothing in the project points at picsum", !/picsum/.test(proj));
});
async function exportAs(lang, label, fw) {
  const dir = `/tmp/v12k-${fw}`; rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
  await st((l) => window.__nbStudio.getState().commit((p) => ({ ...p, targets: { ...p.targets, language: l[0], framework: l[1] } })), [lang, fw]); await studio.waitForTimeout(300);
  const lng = await st(() => window.__nbStudio.getState().project.targets.language);
  const [dl] = await Promise.all([studio.waitForEvent("download", { timeout: 30000 }), studio.locator("button", { hasText: /^Export$/ }).first().click()]);
  const zip = `${dir}/out.zip`; await dl.saveAs(zip);
  execSync(`cd ${dir} && unzip -q out.zip`);
  const root = execSync(`ls -d ${dir}/*/ | head -1`).toString().trim();
  return { root, lng };
}
for (const [lang, label, fw] of [["typescript", "React", "react"], ["typescript", "Vue", "vue"]]) {
  await step(`export ${label}`, async () => {
    const { root, lng } = await exportAs(lang, label, fw);
    console.log(label, "language:", lng, "root:", root);
    check(`${label} export: preview/ with the plain HTML site`, existsSync(`${root}preview/index.html`) && existsSync(`${root}preview/styles.css`) && existsSync(`${root}preview/work/index.html`));
    const ix = readFileSync(`${root}index.html`, "utf8");
    check(`${label} export: index.html jumps to the preview from disk`, /location\.protocol === "file:"/.test(ix) && /preview\/index\.html/.test(ix));
    const pg = await ctx.newPage(); pg.on("pageerror", (e) => errors.push(`${label} file: ${e.message}`));
    await pg.goto(`file://${root}index.html`); await pg.waitForTimeout(1500);
    const text = await pg.locator("body").innerText();
    check(`${label} export: double-clicking index.html shows the site (not blank)`, /preview\/index\.html$/.test(pg.url()) && /age well/i.test(text), `${pg.url()} :: ${text.slice(0, 120)}`);
    await pg.locator("a:visible", { hasText: "Work" }).first().click(); await pg.waitForTimeout(800);
    check(`${label} export: links between pages work from disk`, /preview\/work\/(index\.html)?$/.test(pg.url()) && /Selected projects/i.test(await pg.locator("body").innerText()), pg.url());
    await pg.screenshot({ path: `${shots}/${fw}-preview.png` });
    await pg.close();
    const readme = readFileSync(`${root}README.md`, "utf8");
    check(`${label} export: README says how to just look`, /Just want to look\?/.test(readme));
  });
}
check("no picsum requests at all", picsum === 0, picsum);
check("no page errors", errors.length === 0, errors.join(" | "));
console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
await browser.close(); srv.close(); process.exit(results.every(Boolean) ? 0 : 1);
