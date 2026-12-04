// Contrast Checker: WCAG 2.2 contrast for the theme's color pairs.
const PAIRS = [
  ["text", "background", "Body text on the page"],
  ["muted", "background", "Muted text on the page"],
  ["text", "surface", "Text on cards"],
  ["muted", "surface", "Muted text on cards"],
  ["onPrimary", "primary", "Button text"],
  ["primary", "background", "Links + primary color on the page"],
  ["accent", "background", "Accent on the page"],
];
const hex = (c) => {
  let h = String(c || "").trim().replace("#", "");
  if (h.length === 3 || h.length === 4) h = h.split("").map((x) => x + x).join("");
  if (!/^[0-9a-f]{6}/i.test(h)) return null;
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
};
const lum = (rgb) => { const [r, g, b] = rgb.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (a, b) => { const x = hex(a), y = hex(b); if (!x || !y) return null; const [l1, l2] = [lum(x), lum(y)].sort((m, n) => n - m); return (l1 + 0.05) / (l2 + 0.05); };
const grade = (r) => (r >= 7 ? "AAA" : r >= 4.5 ? "AA" : r >= 3 ? "AA large" : "Fails");

async function report() {
  const p = await wren.project.summary();
  const c = p.theme.colors;
  return PAIRS.map(([fg, bg, what]) => { const r = ratio(c[fg], c[bg]); return { fg, bg, what, fgColor: c[fg], bgColor: c[bg], ratio: r ? Math.round(r * 100) / 100 : null, grade: r ? grade(r) : "Unknown" }; });
}

wren.ui.panel("main", async (root) => {
  const draw = async () => {
    const rows = await report();
    const bad = rows.filter((r) => r.grade === "Fails" || r.grade === "AA large").length;
    root.innerHTML = `<h3>Contrast</h3><p>${bad ? `${bad} pair${bad === 1 ? "" : "s"} below AA for normal text.` : "Every pair passes AA."}</p>` +
      rows.map((r) => `<div class="card" data-pair="${r.fg}-${r.bg}" style="display:flex;gap:10px;align-items:center">
        <span style="flex:none;width:44px;height:30px;border-radius:8px;display:grid;place-items:center;font-weight:700;background:${r.bgColor};color:${r.fgColor};border:1px solid var(--line)">Aa</span>
        <span style="flex:1"><b>${r.what}</b><br><span style="color:var(--sub);font-size:12px">${r.fg} on ${r.bg}</span></span>
        <span style="text-align:right"><b class="ratio">${r.ratio ?? "?"}:1</b><br><span class="grade" style="font-size:12px;font-weight:700;color:${r.grade === "Fails" ? "#ff3b30" : r.grade === "AA large" ? "#ff9f0a" : "#34c759"}">${r.grade}</span></span></div>`).join("");
  };
  wren.on("project", draw);
  draw();
});

wren.commands.handle("check", async () => {
  const rows = await report();
  const worst = rows.filter((r) => r.ratio).sort((a, b) => a.ratio - b.ratio)[0];
  wren.ui.notify(worst ? `Lowest contrast: ${worst.what} at ${worst.ratio}:1 (${worst.grade})` : "No colors to check");
});

wren.tools.handle("contrast_report", async () => {
  const rows = await report();
  return { text: rows.map((r) => `${r.what} (${r.fg} on ${r.bg}): ${r.ratio}:1 ${r.grade}`).join("\n"), data: { pairs: rows } };
});
