// v2.0b: the bar the model has to clear: Wren's deterministic React importer on the same test set.
//   node --experimental-strip-types scripts/ai/baseline.ts ai/data/test.jsonl > ai/out/baseline-predictions.jsonl
import { readFileSync } from "node:fs";
import { importReact } from "../../apps/studio/src/import/react-import.ts";
import { printNode } from "../../packages/ai/src/wrenml.ts";

const enc = new TextEncoder();
for (const l of readFileSync(process.argv[2]!, "utf8").split("\n").filter(Boolean)) {
  const r = JSON.parse(l);
  const user: string = r.messages[1].content;
  const jsx = /```tsx\n([\s\S]*?)\n```/.exec(user)?.[1] ?? "";
  const css = /```css\n([\s\S]*?)\n```/.exec(user)?.[1] ?? "";
  const files: Record<string, Uint8Array> = {
    "package.json": enc.encode(JSON.stringify({ name: "x", dependencies: { react: "^19.0.0", "react-dom": "^19.0.0", ...(r.style === "tailwind" ? { tailwindcss: "^3.4.0" } : {}) } })),
    "index.html": enc.encode('<!doctype html><html><body><div id="root"></div><script type="module" src="/src/main.tsx"></script></body></html>'),
    "src/main.tsx": enc.encode('import { createRoot } from "react-dom/client";\nimport App from "./App";\nimport "./styles.css";\ncreateRoot(document.getElementById("root")!).render(<App />);\n'),
    "src/styles.css": enc.encode((r.style === "tailwind" ? "@tailwind base;\n@tailwind components;\n@tailwind utilities;\n" : "") + css),
    "src/App.tsx": enc.encode(`import { Link } from "./router";\nexport default function App() {\n  return (\n${jsx}\n  );\n}\n`),
    "src/router.tsx": enc.encode('export const Link = (p: any) => <a href={p.to} className={p.className}>{p.children}</a>;\n'),
  };
  if (r.style === "tailwind") files["tailwind.config.js"] = enc.encode('module.exports = { content: ["./src/**/*.tsx"] };');
  let prediction = "";
  try {
    const { project } = importReact({ files, name: "x", source: "baseline" });
    const root = project.pages[0]?.root;
    // The section is the first real layer under the page root (skip a wrapping stack the fragment may add).
    let n = root?.children?.[0];
    while (n && n.type === "layout.stack" && n.children?.length === 1 && !n.style && r.messages[2].content.startsWith("section")) n = n.children[0];
    prediction = n ? printNode(n, { compact: true }).join("\n") : "";
  } catch (e) { prediction = `// import failed: ${(e as Error).message}`; }
  console.log(JSON.stringify({ id: r.id, prediction }));
}
