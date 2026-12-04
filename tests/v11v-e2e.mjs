// v1.1v code view: the exported code next to the canvas, live; the selected layer lit up in it (and clicking code
// selects the layer); custom code (a code component, an HTML embed, layer CSS) flagged with what each language does
// with it, in the code view and in the language-switch report. Checks React, Swift, Markdown + Vue.
import { createRequire } from "node:module";
import http from "node:http";
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { join, dirname, extname } from "node:path";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const esbuild = require("esbuild");
const ROOT = "/home/user/work/builder";
const html = readFileSync(process.argv[2]);
const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
const STUDIO = 4395;
const results = []; const check = (n, ok, d = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${n}${d ? " :: " + String(d).slice(0, 400) : ""}`); };
const step = async (name, fn) => { try { await fn(); } catch (e) { check(`${name} (step crashed)`, false, String(e.message).split("\n").slice(0, 4).join(" / ")); } };
const studioSrv = http.createServer((q, r) => { r.writeHead(200, { "content-type": "text/html" }); r.end(html); }).listen(STUDIO);
const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome" });
const errors = [];
const stub = (c) => c.route(/picsum|wren\.osian\.tech\/starter|fonts\.googleapis|fonts\.gstatic|unsplash/, (r) => r.fulfill({ status: 200, contentType: "text/css", body: "/* stub */" }));
const sctx = await browser.newContext({ viewport: { width: 1440, height: 900 } }); await stub(sctx);
const studio = await sctx.newPage(); studio.setDefaultTimeout(6000); studio.on("pageerror", (e) => errors.push(`studio: ${e.message}`));
await studio.goto(`http://localhost:${STUDIO}/`); await studio.waitForTimeout(400);
await studio.evaluate(() => localStorage.removeItem("nb.prefs.v1"));
await studio.click(".tpl--meridian"); await studio.waitForTimeout(1400);
await studio.evaluate(() => {
  const s = window.__nbStudio.getState();
  s.commit((p) => {
    const home = p.pages.find((x) => x.route === "/");
    const t = (id, type, props, extra = {}) => ({ id, type, props, ...extra });
    const sec = t("v_sec", "layout.stack", {}, { children: [
      t("v_head", "element.heading", { text: "Code view heading test", level: 2 }, { style: { css: "letter-spacing: 2px;" } }),
      t("v_txt", "element.text", { text: "Second line of the code view" }, { style: { padding: 12 } }),
      t("v_code", "code.component", { component: "cc1" }),
      t("v_html", "element.html", { code: "<div>chat</div>", mode: "inline", height: 0 }, { name: "Chat widget" }),
    ] });
    home.root = { ...home.root, children: [sec, ...(home.root.children ?? [])] };
    return { ...p, codeComponents: [...(p.codeComponents ?? []), { id: "cc1", name: "PriceTicker", source: "export default function PriceTicker() {\n  return <div className=\"ticker\">Ticker</div>;\n}\n", props: [] }] };
  });
  s.select(null);
});
await studio.waitForTimeout(400);
const st = (fn) => studio.evaluate(fn);
const pane = () => studio.locator(".codepane");

await step("opens with Shift+C", async () => {
  await studio.keyboard.press("Shift+C"); await studio.waitForTimeout(1500);
  check("Shift+C opens the code view next to the canvas", (await pane().count()) === 1 && (await st(() => window.__nbStudio.getState().codeView)) === true);
  const geo = await st(() => { const m = document.querySelector(".stage__main").getBoundingClientRect(), c = document.querySelector(".codepane").getBoundingClientRect(); return { mainRight: Math.round(m.right), paneLeft: Math.round(c.left), w: Math.round(c.width) }; });
  check("the canvas makes room (side by side, no overlap)", geo.mainRight <= geo.paneLeft + 12 && geo.w > 300, JSON.stringify(geo));
  const file = await studio.locator(".codepane__file").inputValue();
  check("the open page's file is picked", /src\/pages\/Home(Page)?\.tsx$/.test(file), file);
  const text = await studio.locator(".codepane__code").innerText();
  check("its code is the React export of the page", text.includes("Code view heading test") && /export default function|function Home/.test(text), text.slice(0, 200));
  check("syntax highlighted", (await studio.locator(".codepane__code .tk-kw").count()) > 5 && (await studio.locator(".codepane__code .tk-str").count()) > 2);
});

await step("follows the selection", async () => {
  await st(() => window.__nbStudio.getState().select("v_head")); await studio.waitForTimeout(500);
  const lit = await studio.evaluate(() => [...document.querySelectorAll(".cl.is-lit")].map((e) => e.textContent).join("\n"));
  check("the selected layer's lines light up", lit.includes("Code view heading test"), lit.slice(0, 200));
  const foot = await studio.locator(".codepane__foot").innerText();
  check("the footer says where", /layer at line \d+/.test(foot), foot);
  await st(() => window.__nbStudio.getState().select(null)); await studio.waitForTimeout(200);
  const idx = await studio.evaluate(() => [...document.querySelectorAll(".cl")].findIndex((e) => e.textContent.includes("n-v_txt")));
  check("the other layer has its class in the code", idx >= 0);
  if (idx >= 0) await studio.locator(".cl").nth(idx).click();
  await studio.waitForTimeout(300);
  check("clicking its line selects that layer", (await st(() => window.__nbStudio.getState().selectedId)) === "v_txt");
});

await step("live after edits", async () => {
  await st(() => window.__nbStudio.getState().commit((p) => { const walk = (n) => { if (n.id === "v_head") n.props = { ...n.props, text: "Edited live heading" }; (n.children ?? []).forEach(walk); }; const q = structuredClone(p); q.pages.forEach((pg) => walk(pg.root)); return q; }));
  await studio.waitForTimeout(1300);
  const text = await studio.locator(".codepane__code").innerText();
  check("the code follows an edit within a moment", text.includes("Edited live heading") && !text.includes("Code view heading test"));
});

await step("custom code (React)", async () => {
  const head = await studio.locator(".codepane__flags-head").innerText();
  check("custom code counted: all kept as written in React", /\d+ pieces of custom code · all kept as written/.test(head), head);
  await studio.locator(".codepane__flags-head").click(); await studio.waitForTimeout(200);
  const list = await studio.locator(".codepane__flag-list").innerText();
  check("each piece listed with its kind", /PriceTicker[\s\S]*Code component/.test(list) && /Chat widget[\s\S]*HTML embed/.test(list) && /CSS on \d+ layers?[\s\S]*Layer CSS/.test(list) && (list.match(/Layer CSS/g) ?? []).length <= 8, list.slice(0, 300));
  await studio.locator(".codepane__flag-list li", { hasText: "Chat widget" }).locator("button").click(); await studio.waitForTimeout(300);
  check("clicking one selects its layer", (await st(() => window.__nbStudio.getState().selectedId)) === "v_html");
});

const switchTo = async (label) => {
  await st(() => window.__nbStudio.getState().setSheet("settings")); await studio.waitForTimeout(500);
  await studio.locator("button.lang-row", { has: studio.locator(".lang-row__name", { hasText: new RegExp(`^${label}`) }) }).first().click();
  await studio.waitForTimeout(600);
};

await step("switch to Swift", async () => {
  await switchTo("Swift");
  const rep = await studio.locator(".report__flags").innerText();
  check("the switch report flags custom code for Swift", /Custom code in Swift/.test(rep) && /PriceTicker[\s\S]*Web view/.test(rep) && /Chat widget[\s\S]*Web view/.test(rep) && /Website only/.test(rep), rep.slice(0, 400));
  await st(() => window.__nbStudio.getState().setSheet(null)); await studio.waitForTimeout(1500);
  const lang = await studio.locator(".codepane__lang").innerText();
  const file = await studio.locator(".codepane__file").inputValue();
  const text = await studio.locator(".codepane__code").innerText();
  check("the code view turns into the SwiftUI screen", /Swift/.test(lang) && /\.swift$/.test(file) && text.includes("Edited live heading") && /struct|View/.test(text), `${lang} ${file}`);
  check("the strip says what isn't kept", /not kept as written in Swift/.test(await studio.locator(".codepane__flags-head").innerText()));
});

await step("Markdown + Vue", async () => {
  await switchTo("Markdown");
  const rep = await studio.locator(".report__flags").innerText();
  check("Markdown: embeds + CSS left out, the code component read as text", /Chat widget[\s\S]*Left out/.test(rep) && /PriceTicker[\s\S]*Static markup/.test(rep), rep.slice(0, 300));
  await st(() => window.__nbStudio.getState().setSheet(null)); await studio.waitForTimeout(1500);
  check("the code view shows the page's .md", /\.md$/.test(await studio.locator(".codepane__file").inputValue()) && (await studio.locator(".codepane__code").innerText()).includes("Edited live heading"));
  await st(() => window.__nbStudio.getState().commit((p) => ({ ...p, targets: { ...p.targets, language: "typescript", framework: "vue", mobile: null } })));
  await studio.waitForTimeout(2000);
  const file = await studio.locator(".codepane__file").inputValue();
  check("Vue: the page's .vue file", /src\/pages\/Home\.vue$/.test(file) && (await studio.locator(".codepane__code").innerText()).includes("Edited live heading"), file);
  const head = await studio.locator(".codepane__flags-head").innerText();
  check("Vue: the code component is flagged (static markup)", /not kept as written/.test(head));
  await studio.screenshot({ path: `${shots}/code-view.png` });
});

await step("closes", async () => {
  await studio.locator(".codepane__btn[title^='Close']").click(); await studio.waitForTimeout(300);
  const right = await st(() => getComputedStyle(document.querySelector(".stage__main")).right);
  check("closing gives the canvas its room back", (await pane().count()) === 0 && right === "0px", right);
});

check("no page errors", errors.length === 0, errors.slice(0, 3).join(" | "));
await browser.close(); studioSrv.close();
const failed = results.filter((x) => !x).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
