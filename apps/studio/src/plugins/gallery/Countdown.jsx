import { useEffect, useState } from "react";

export default function Countdown({ to = "2027-01-01T00:00", label = "Launching in", done = "We're live!", color = "#0A84FF" }) {
  const target = new Date(to).getTime();
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const left = Math.max(0, target - now);
  if (!Number.isFinite(target)) return <p>Set a date like 2027-01-01T00:00</p>;
  if (!left) return <p style={{ fontWeight: 700, fontSize: 24, margin: 0 }}>{done}</p>;
  const parts = [["days", 86400000], ["hours", 3600000], ["min", 60000], ["sec", 1000]].map(([k, ms], i, all) => [k, Math.floor((i ? left % all[i - 1][1] : left) / ms)]);
  return (
    <div style={{ display: "grid", gap: 10, justifyItems: "center" }}>
      {label && <span style={{ fontWeight: 600, opacity: 0.7 }}>{label}</span>}
      <div style={{ display: "flex", gap: 10 }}>
        {parts.map(([k, v]) => (
          <div key={k} style={{ minWidth: 68, padding: "12px 10px", borderRadius: 16, background: color, color: "#fff", textAlign: "center" }}>
            <div style={{ fontSize: 30, fontWeight: 800, fontVariantNumeric: "tabular-nums", lineHeight: 1 }}>{String(v).padStart(2, "0")}</div>
            <div style={{ fontSize: 12, fontWeight: 600, opacity: 0.85, marginTop: 4 }}>{k}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
