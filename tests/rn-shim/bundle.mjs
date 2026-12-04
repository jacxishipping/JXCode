// Bundles a generated Expo app for Chromium through the test shims: node bundle.mjs <appDir> <out.html>
import { build } from "esbuild";
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
const [app, out] = process.argv.slice(2);
const shim = new URL(".", import.meta.url).pathname;
const walk = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
const screens = walk(join(app, "app")).filter((f) => /\.tsx$/.test(f) && !/_layout|\+not-found/.test(f));
const pattern = (f) => "/" + relative(join(app, "app"), f).replace(/\.tsx$/, "").replace(/(^|\/)index$/, "").replace(/\[([^\]]+)\]/g, ":$1");
const entry = `import { createRoot } from "react-dom/client";\nimport Layout from "./app/_layout";\n${screens.map((f, i) => `import S${i} from "./${relative(app, f).replace(/\.tsx$/, "")}";`).join("\n")}\nconst w = window as any; w.__routes = [${screens.map((f, i) => `{ pattern: ${JSON.stringify(pattern(f).replace(/\/$/, "") || "/")}, comp: S${i} }`).join(", ")}].sort((a: any, b: any) => (a.pattern.includes(":") ? 1 : 0) - (b.pattern.includes(":") ? 1 : 0));\nw.__path = location.hash.slice(1) || "/";\ncreateRoot(document.getElementById("root")!).render(<Layout />);\n`;
writeFileSync(join(app, "__entry.tsx"), entry);
const fontsSrc = (() => { try { return readFileSync(join(app, "src/fonts.ts"), "utf8"); } catch { return ""; } })();
const r = await build({
  entryPoints: [join(app, "__entry.tsx")], bundle: true, write: false, format: "iife", jsx: "automatic", define: { __DEV__: "false", "process.env.NODE_ENV": '"production"', "process.env.EXPO_PUBLIC_API_URL": "undefined", "process.env": "{}" }, logLevel: "silent",
  nodePaths: ["/opt/sd-artifact/node_modules"],
  plugins: [{ name: "rn", setup(b) {
    const to = (p) => ({ path: join(shim, p) });
    b.onResolve({ filter: /^react-native$/ }, () => to("react-native.tsx"));
    b.onResolve({ filter: /^(expo-image-picker|expo-location|expo-haptics|expo-local-authentication|expo-notifications)$/ }, () => to("device.ts"));
    b.onResolve({ filter: /^(expo-router|expo-image|react-native-safe-area-context|expo-font|expo-status-bar|expo-video|expo-audio|react-native-webview|expo-clipboard|expo-web-browser|expo-crypto)$/ }, () => to("expo.tsx"));
    b.onResolve({ filter: /^lottie-react-native$/ }, () => to("lottie.ts"));
    b.onResolve({ filter: /^expo-constants$/ }, () => to("constants.ts"));
    b.onResolve({ filter: /^react-native-svg$/ }, () => to("svg.tsx"));
    b.onResolve({ filter: /^expo-document-picker$/ }, () => to("docpicker.ts"));
    b.onResolve({ filter: /^react-native-razorpay$/ }, () => to("razorpay.ts"));
    b.onResolve({ filter: /^@supabase\/supabase-js$/ }, () => to("supabase-fake.ts"));
    b.onResolve({ filter: /^react-native-url-polyfill\/auto$/ }, () => to("empty.ts"));
    b.onResolve({ filter: /^@react-native-async-storage\/async-storage$/ }, () => to("storage.ts"));
    b.onResolve({ filter: /^@expo-google-fonts\// }, (a) => ({ path: a.path, namespace: "gf" }));
    b.onLoad({ filter: /.*/, namespace: "gf" }, (a) => { const m = new RegExp(`import \\{([^}]*)\\} from "${a.path}"`).exec(fontsSrc); return { contents: (m?.[1] ?? "").split(",").map((n) => n.trim()).filter(Boolean).map((n) => `export const ${n} = 0;`).join("\n"), loader: "js" }; });
  } }],
});
const js = r.outputFiles[0].text.replace(/<\/script/gi, "<\\/script");
writeFileSync(out, `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body,#root{margin:0;height:100%;font-family:-apple-system,system-ui,sans-serif}#root{display:flex;flex-direction:column}</style></head><body><div id="root"></div><script>${js}</script></body></html>`);
console.log("bundled", screens.length, "screens", (js.length / 1024).toFixed(0), "KB");
