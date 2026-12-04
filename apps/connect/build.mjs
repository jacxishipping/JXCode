// Bundles Wren Connect into one file: node dist/wren-connect.mjs   (reads .env + env vars)
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
// esbuild comes from the repo's node_modules (npm install); NB_NODE_PATHS can point somewhere else.
const nodePaths = (process.env.NB_NODE_PATHS ?? "").split(process.platform === "win32" ? ";" : ":").filter(Boolean);
const esbuild = createRequire(nodePaths[0] ? nodePaths[0] + "/" : import.meta.url)("esbuild");
const here = (rel) => fileURLToPath(new URL(rel, import.meta.url));
const d = new Date();
const BUILD = Number(process.env.WREN_BUILD ?? `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}${String(d.getUTCDate()).padStart(2, "0")}${String(d.getUTCHours()).padStart(2, "0")}${String(d.getUTCMinutes()).padStart(2, "0")}`);
await esbuild.build({ define: { __WREN_BUILD__: String(BUILD) }, entryPoints: [here("./src/main.ts")], bundle: true, platform: "node", format: "esm", target: "node20", outfile: process.env.WREN_OUT ?? here("./dist/wren-connect.mjs"), banner: { js: "#!/usr/bin/env node" }, logLevel: "error", nodePaths });
console.log(`dist/wren-connect.mjs (build ${BUILD})`);
