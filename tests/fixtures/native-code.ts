// v2.6c fixture: a project with code components that can run natively on phones, and one that can't.
import { createNode, createProject, type Project } from "../../packages/core/src/index.ts";

export const COUNTER = `import { useState } from "react";
import { Badge } from "./Badge";

export function Counter({ label = "Taps" }) {
  const [n, setN] = useState(0);
  const [name, setName] = useState("");
  const [size, setSize] = useState("m");
  // the window cleaner said hi (a comment, not the browser)
  return (
    <div className="card" style={{ padding: 12, display: "flex", flexDirection: "column", gap: 8 }}>
      <h3 className="title">{label}: {n}</h3>
      <p>Tap the <strong>button</strong> below.</p>
      <Badge text={n > 2 ? "On a roll" : "Warming up"} />
      <button className="btn" onClick={() => setN(n + 1)}>Add one</button>
      <input placeholder="Your name" value={name} onChange={(e) => setName(e.target.value)} />
      <p>{name ? \`Hi \${name}\` : "Who's there?"}</p>
      <select value={size} onChange={(e) => setSize(e.target.value)}><option value="s">Small</option><option value="m">Medium</option><option value="l">Large</option></select>
      <p>{\`Size \${size}\`}</p>
      <a href="/about">About us</a>
    </div>
  );
}
`;
export const BADGE = `export function Badge({ text }: { text: string }) {
  return <span className="badge">{text}</span>;
}
`;
export const CLOCK = `import { useEffect, useState } from "react";
export default function Clock() {
  const [t, setT] = useState(0);
  useEffect(() => { const id = window.setInterval(() => setT((x) => x + 1), 1000); return () => clearInterval(id); }, []);
  return <p>{t}s</p>;
}
`;
export const CHART = `import { LineChart } from "recharts";
export default function Chart() { return <LineChart width={300} height={200} data={[]} />; }
`;

export function nativeCodeProject(): Project {
  const p = createProject("Cafe");
  p.codeFiles = { "src/components/Counter.tsx": COUNTER, "src/components/Badge.tsx": BADGE, "src/components/Chart.tsx": CHART };
  p.codeComponents = [
    { id: "cc-counter", name: "Counter", source: "", props: [{ key: "label", type: "string", default: "Taps" }], module: "src/components/Counter.tsx", exportName: "Counter" },
    { id: "cc-clock", name: "Clock", source: CLOCK, props: [] },
    { id: "cc-chart", name: "Chart", source: "", props: [], module: "src/components/Chart.tsx", exportName: "default" },
  ];
  p.site = { ...(p.site ?? {}), css: `.card { background: #fdf2e9; border-radius: 16px; }\n.title { color: #7a2e0e; }\n.btn { background-color: #7a2e0e; color: #ffffff; padding: 10px 16px; border-radius: 10px; }\n.badge { color: #2f6b3a; font-weight: 700; }\n@media (max-width: 599px) { .card { border-radius: 8px; } }` } as Project["site"];
  p.pages[0]!.root.children = [
    createNode("code.component", { props: { component: "cc-counter", values: { label: "Cups" } } }),
    createNode("code.component", { props: { component: "cc-clock", values: {} } }),
    createNode("code.component", { props: { component: "cc-chart", values: {} } }),
  ];
  return p;
}
