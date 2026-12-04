// v1.1r Markdown export: every page (CMS items too) as .md with front matter, links between pages pointing at the
// right files, buttons with a "go to" action as links, FAQ / tabs / ticker / cards / forms written sensibly, no menu
// or decorative SVG text, book.md with the whole site, _config.yml for GitHub Pages. Rendered back with marked to
// check it's real Markdown. Plus the Markdown language's Export button + the palette entry.
import { createRequire } from "node:module";
import http from "node:http";
import { readFileSync, mkdirSync } from "node:fs";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const { marked } = require("marked");
const html = readFileSync(process.argv[2]);
const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
const PORT = 4371;
const results = []; const check = (n, ok, d = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${n}${d ? " :: " + String(d).slice(0, 400) : ""}`); };
const step = async (name, fn) => { try { await fn(); } catch (e) { check(`${name} (step crashed)`, false, String(e.message).split("\n").slice(0, 3).join(" / ")); } };
const srv = http.createServer((q, r) => { r.writeHead(200, { "content-type": "text/html" }); r.end(html); }).listen(PORT);
const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome" });
const errors = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
await ctx.route(/picsum|wren\.osian\.tech\/starter|fonts\.googleapis|fonts\.gstatic|unsplash/, (r) => r.fulfill({ status: 200, contentType: "text/css", body: "/* stub */" }));
const page = await ctx.newPage(); page.setDefaultTimeout(6000); page.on("pageerror", (e) => errors.push(e.message));
await page.goto(`http://localhost:${PORT}/`); await page.waitForTimeout(400);
await page.evaluate(() => localStorage.removeItem("nb.prefs.v1"));
await page.click(".tpl--meridian"); await page.waitForTimeout(1400);

// A blog collection with a CMS page (one draft that must stay out).
await page.evaluate(() => {
  const s = window.__nbStudio.getState();
  s.commit((p) => ({ ...p, data: { ...p.data, collections: [...p.data.collections, { id: "posts", name: "Posts", fields: [
    { key: "name", label: "Name", type: "text" }, { key: "slug", label: "Slug", type: "slug", from: "name" }, { key: "date", label: "Date", type: "date" }, { key: "summary", label: "Summary", type: "longText" }, { key: "reading", label: "Minutes", type: "number" },
  ], seed: [
    { id: "p1", name: "Designing for thumbs", slug: "thumbs", date: "2026-10-01", summary: "Phones first: why we start every layout at 390 points.", reading: 6 },
    { id: "p2", name: "Shipping in an afternoon", slug: "afternoon", date: "2026-09-12", summary: "A fixed-fee sprint, start to finish.", reading: 4 },
    { id: "p3", name: "Secret draft", slug: "draft", date: "2026-11-01", summary: "Not yet", _status: "draft" },
  ] }] } }));
  window.__nbStudio.getState().newCmsPage("posts");
});
await page.waitForTimeout(400);

let files = {};
await step("build", async () => {
  files = await page.evaluate(() => window.__wrenMarkdownSite(window.__nbStudio.getState().project));
  const keys = Object.keys(files).sort();
  check("one .md per page + book + README + _config.yml", ["index.md", "work.md", "studio.md", "contact.md", "book.md", "README.md", "_config.yml"].every((k) => keys.includes(k)), keys.join(" "));
  check("CMS items get their own files, drafts stay out", keys.includes("posts/thumbs.md") && keys.includes("posts/afternoon.md") && !keys.some((k) => /draft/.test(k)), keys.join(" "));
});

const front = (md) => { const m = /^---\n([\s\S]*?)\n---\n/.exec(md); return m ? Object.fromEntries(m[1].split("\n").map((l) => { const i = l.indexOf(": "); const v = l.slice(i + 2); return [l.slice(0, i), /^"/.test(v) ? JSON.parse(v) : /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : v]; })) : null; };
const bodyOf = (md) => md.replace(/^---\n[\s\S]*?\n---\n/, "");

await step("home page", async () => {
  const md = files["index.md"], fm = front(md), body = bodyOf(md);
  check("front matter: title, description, permalink", fm && fm.title && fm.permalink === "/" && typeof fm.description === "string", JSON.stringify(fm));
  check("split headline is one heading", /^# Brands that age well\.$/m.test(body), body.slice(0, 300));
  check("buttons with a go-to action become links", body.includes("[Start a project](contact.md)") && body.includes("[See the work](work.md)"), (body.match(/\[[^\]]+\]\([^)]+\)/g) ?? []).slice(0, 8).join(" "));
  check("FAQ: question in bold, answer below", /\*\*How long does a project take\?\*\*\n\nBrand identities run 8 to 12 weeks\./.test(body));
  check("every FAQ answer included (closed ones too)", body.includes("We fly in for discovery workshops"));
  check("ticker as one line, no duplicate copy", /Halden · Oro · Kestrel · Arden/.test(body) && (body.match(/Northwind/g) ?? []).length === 1);
  check("counters show their end value, not the 0 they start at", /^Typical agency\n\n16 weeks\n\nMeridian\n\n8 weeks$/m.test(body) && !/^0 weeks$/m.test(body), (body.match(/^\d+ weeks$/gm) ?? []).join(", "));
  check("testimonials text kept", body.includes("Sign-ups doubled in the quarter after launch") && body.includes("**Ines Duarte**"));
  check("footer links between pages", /\[Work\]\(work\.md\) · \[Studio\]\(studio\.md\) · \[Contact\]\(contact\.md\)/.test(body), (body.match(/\[Work\][^\n]*/) ?? [""])[0]);
  check("icon-only links use their label", body.includes("[Instagram](https://instagram.com)"));
  check("no menu, no carousel arrows, no SVG text", !/Menu|Previous slide|BRAND IDENTITY · DIGITAL/.test(body) && !/<svg|<div|<span/.test(body));
  check("no doubled words from split text", !/Brands Brands|that that/.test(body));
  const h = marked.parse(body);
  check("renders as Markdown: h1, links, bold", /<h1>Brands that age well\.<\/h1>/.test(h) && /<a href="contact\.md">Start a project<\/a>/.test(h) && /<strong>How long does a project take\?<\/strong>/.test(h), h.slice(0, 300));
});

await step("other pages", async () => {
  const studio = bodyOf(files["studio.md"]);
  const tabs = await page.evaluate(() => [...document.createRange().createContextualFragment(window.__wrenStaticPages(window.__nbStudio.getState().project).find((r) => r.path === "/studio").html).querySelectorAll("[role=tab]")].map((t) => t.textContent));
  check("tabs: every pane, each under its tab's name", tabs.length > 1 && tabs.every((t) => studio.includes(`**${t}**`)), tabs.join(", "));
  check("lists stay lists", /^- \S/m.test(studio), studio.slice(0, 200));
  const contact = bodyOf(files["contact.md"]);
  check("form written as its fields + button", contact.includes("> **Form**: Name · Email · Message → Send enquiry"), (contact.match(/> \*\*Form[^\n]*/) ?? [""])[0]);
  check("work page has its images", /!\[[^\]]*\]\(https:\/\/(picsum\.photos|wren\.osian\.tech\/starter)\//.test(files["work.md"]));
});

await step("CMS pages", async () => {
  const md = files["posts/thumbs.md"], fm = front(md);
  check("item fields in the front matter", fm.date === "2026-10-01" && fm.reading === 6 && fm.slug === "thumbs" && fm.permalink === "/posts/thumbs/" && /Phones first/.test(fm.summary), JSON.stringify(fm));
  check("item content drawn", bodyOf(md).includes("Designing for thumbs"));
  check("links from a sub-folder go up a level", /\]\(\.\.\/(work|contact|index)\.md\)/.test(md), (md.match(/\]\([^)]*\.md\)/g) ?? []).slice(0, 4).join(" "));
});

await step("book + config + readme", async () => {
  const book = files["book.md"];
  check("book: name, contents, every page", book.startsWith("# Meridian Studio") && /## Contents/.test(book) && (book.match(/^## /gm) ?? []).length >= 7);
  check("book: page headings moved down a level", /^### Brands that age well\.$/m.test(book) && /^#### Half the time/m.test(book) && !/^# Brands/m.test(book));
  const bh = marked.parse(book);
  check("book: contents links match the page headings", (() => { const links = [...book.matchAll(/^- \[[^\]]+\]\(#([^)]+)\)/gm)].map((m) => m[1]); const ids = [...bh.matchAll(/<h2[^>]*>([^<]+)<\/h2>/g)].map((m) => m[1].toLowerCase().replace(/&[a-z#0-9]+;/g, "").replace(/[^\p{L}\p{N}\s-]/gu, "").trim().replace(/\s/g, "-")); return links.length >= 6 && links.every((l) => ids.includes(l)); })());
  check("_config.yml for GitHub Pages", /^title: "Meridian Studio"/m.test(files["_config.yml"]) && /exclude: \[README\.md, book\.md\]/.test(files["_config.yml"]));
  check("README explains the files + notes about forms", /book\.md/.test(files["README.md"]) && /Forms are written as a list/.test(files["README.md"]));
});

await step("studio: Markdown language exports", async () => {
  await page.evaluate(() => window.__nbStudio.getState().commit((p) => ({ ...p, targets: { ...p.targets, language: "markdown" } })));
  await page.waitForTimeout(300);
  const btn = page.locator(".topbar button:has-text('Export')");
  check("Export button is on", await btn.isEnabled());
  const dl = page.waitForEvent("download", { timeout: 8000 });
  await btn.click();
  const name = (await dl).suggestedFilename();
  const list = await page.evaluate(() => window.__lastExport);
  check("downloads -markdown.zip with the pages", name.endsWith("-markdown.zip") && list.includes("index.md") && list.includes("posts/thumbs.md"), `${name} ${list.slice(0, 6).join(" ")}`);
  await page.evaluate(() => window.__nbStudio.getState().commit((p) => ({ ...p, targets: { ...p.targets, language: "typescript" } })));
  await page.waitForTimeout(200);
  await page.keyboard.press("Control+k"); await page.waitForTimeout(300);
  await page.keyboard.type("markdown"); await page.waitForTimeout(300);
  check("palette: Export as Markdown pages", (await page.locator("text=Export as Markdown pages (.zip)").count()) > 0);
  await page.keyboard.press("Escape");
});

check("no page errors", errors.length === 0, errors.slice(0, 3).join(" | "));
await browser.close(); srv.close();
const failed = results.filter((x) => !x).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
