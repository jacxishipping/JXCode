// Bundles the headless MCP server into one file: node dist/wren-mcp.mjs <project.json>
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
// esbuild comes from the repo's node_modules (npm install); NB_NODE_PATHS can point somewhere else.
const nodePaths = (process.env.NB_NODE_PATHS ?? "").split(process.platform === "win32" ? ";" : ":").filter(Boolean);
const esbuild = createRequire(nodePaths[0] ? nodePaths[0] + "/" : import.meta.url)("esbuild");
const here = (rel) => fileURLToPath(new URL(rel, import.meta.url));
await esbuild.build({ entryPoints: [here("./node/cli.ts")], bundle: true, platform: "node", format: "esm", target: "node20", outfile: here("./dist/wren-mcp.mjs"), banner: { js: "#!/usr/bin/env node" }, logLevel: "error", nodePaths });
console.log("dist/wren-mcp.mjs");
