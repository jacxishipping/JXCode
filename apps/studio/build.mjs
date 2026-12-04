// Builds the studio into ONE self-contained HTML file (dist/index.html). Works offline, in Electron, and in an Android WebView.
import { createRequire } from "node:module";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { BRAND, BRAND_MARK_SVG } from "../../packages/core/src/brand.ts";
const here = dirname(fileURLToPath(import.meta.url));
const nodePaths = (process.env.NB_NODE_PATHS ?? "").split(":").filter(Boolean);
const require = createRequire(nodePaths[0] ? join(nodePaths[0], "x.js") : import.meta.url);
const esbuild = require("esbuild");
const dev = process.argv.includes("--dev");
const res = await esbuild.build({
  entryPoints: [join(here, "src/main.tsx")], bundle: true, write: false, format: "iife", jsx: "automatic", target: ["chrome100", "safari15"],
  minify: !dev, sourcemap: false, nodePaths, loader: { ".json": "json" }, define: { "process.env.NODE_ENV": dev ? '"development"' : '"production"' }, logLevel: "warning", legalComments: "none",
});
const js = res.outputFiles[0].text.replace(/<\/script/gi, "<\\/script");
// v2.7 iOS polish: polish.css is a layer on top of styles.css (later rules win).
const css = readFileSync(join(here, "src/styles.css"), "utf8") + "\n" + readFileSync(join(here, "src/polish.css"), "utf8");
const ICON_SVG = Buffer.from(BRAND_MARK_SVG).toString("base64");
const ICON_180 = readFileSync(join(here, "../../assets/brand/png/jxcode-icon-180.png")).toString("base64");
const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, maximum-scale=1" />
<meta name="theme-color" content="#F5F6F8" />
<meta name="apple-mobile-web-app-capable" content="yes" />
<title>${BRAND.name}</title>
<meta name="application-name" content="${BRAND.name}" />
<meta name="description" content="Design websites and apps visually, then export real code with JXCode." />
<link rel="icon" type="image/svg+xml" href="data:image/svg+xml;base64,${ICON_SVG}" />
<link rel="apple-touch-icon" href="data:image/png;base64,${ICON_180}" />
<style>${css}</style>
</head>
<body>
<div id="app"></div>
<script>${js}</script>
</body>
</html>`;
mkdirSync(join(here, "dist"), { recursive: true });
writeFileSync(join(here, "dist/index.html"), html);
console.log(`dist/index.html ${(html.length / 1024).toFixed(0)} KB`);
