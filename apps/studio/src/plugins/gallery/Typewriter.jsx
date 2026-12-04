import { useEffect, useState } from "react";

export default function Typewriter({ prefix = "Build", words = "websites, apps, stores", speed = 70, color = "#5E5CE6" }) {
  const list = String(words).split(",").map((w) => w.trim()).filter(Boolean);
  const [i, setI] = useState(0);
  const [n, setN] = useState(0);
  const [back, setBack] = useState(false);
  useEffect(() => {
    const word = list[i % Math.max(1, list.length)] || "";
    const t = setTimeout(() => {
      if (!back && n < word.length) setN(n + 1);
      else if (!back) setBack(true);
      else if (n > 0) setN(n - 1);
      else { setBack(false); setI(i + 1); }
    }, !back && n === word.length ? 1400 : back ? speed / 2 : speed);
    return () => clearTimeout(t);
  }, [i, n, back, speed, words]);
  const word = list[i % Math.max(1, list.length)] || "";
  return (
    <span style={{ fontWeight: 800 }}>
      {prefix} <span style={{ color }}>{word.slice(0, n)}</span><span style={{ borderRight: `2px solid ${color}`, marginLeft: 2, animation: "tw-blink 1s steps(1) infinite" }} />
      <style>{"@keyframes tw-blink{50%{opacity:0}}"}</style>
    </span>
  );
}
