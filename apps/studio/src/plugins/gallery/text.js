// Text Tools: change case, tidy typography, fill placeholders, count words.
const LOREM = "Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris.";
const SMALL = new Set(["a", "an", "and", "as", "at", "but", "by", "for", "in", "nor", "of", "on", "or", "the", "to", "up", "via"]);
const title = (s) => s.toLowerCase().replace(/[A-Za-z][^\s-]*/g, (w, i) => (i > 0 && SMALL.has(w) ? w : w[0].toUpperCase() + w.slice(1)));
const sentence = (s) => s.toLowerCase().replace(/(^\s*|[.!?]\s+)([a-z])/g, (m, a, b) => a + b.toUpperCase());
const tidy = (s) => s.replace(/\.\.\./g, "\u2026").replace(/(^|[\s(\[{])"/g, "$1\u201C").replace(/"/g, "\u201D").replace(/(^|[\s(\[{])'/g, "$1\u2018").replace(/'/g, "\u2019").replace(/ {2,}/g, " ");
const TRANSFORMS = { upper: (s) => s.toUpperCase(), lower: (s) => s.toLowerCase(), title, sentence, tidy };
const TEXT_KEYS = ["text", "label", "title", "heading"];

async function apply(kind) {
  const sel = await wren.selection.get();
  if (!sel.ids.length) { wren.ui.notify("Select text layers first"); return 0; }
  let n = 0;
  for (const id of sel.ids) {
    const layer = await wren.layers.get(id);
    const key = TEXT_KEYS.find((k) => typeof layer.props[k] === "string");
    if (!key) continue;
    const next = kind === "lorem" ? LOREM.slice(0, Math.max(24, Math.min(LOREM.length, layer.props[key].length || 60))).replace(/\s\S*$/, ".") : TRANSFORMS[kind](layer.props[key]);
    if (next !== layer.props[key]) { await wren.layers.update(id, { props: { [key]: next } }); n++; }
  }
  wren.ui.notify(n ? `Changed ${n} layer${n === 1 ? "" : "s"}` : "Nothing to change");
  return n;
}
for (const k of ["upper", "lower", "title", "sentence", "tidy", "lorem"]) wren.commands.handle(k, () => apply(k));

async function wordCounts() {
  const p = await wren.project.get();
  const words = (n) => { let c = 0; for (const k of TEXT_KEYS) if (typeof n.props?.[k] === "string") c += (n.props[k].match(/[\p{L}\p{N}'’-]+/gu) || []).length; for (const ch of n.children || []) c += words(ch); return c; };
  return p.pages.map((pg) => ({ page: pg.name, route: pg.route, words: words(pg.root) }));
}
wren.tools.handle("word_count", async () => { const rows = await wordCounts(); const total = rows.reduce((s, r) => s + r.words, 0); return { text: `${total} words: ` + rows.map((r) => `${r.route} ${r.words}`).join(", "), data: { total, pages: rows } }; });

wren.ui.panel("main", (root) => {
  root.innerHTML = `<h3>Text tools</h3><p id="sel">Select text layers on the canvas.</p>
    <div class="row"><button data-k="upper">UPPERCASE</button><button data-k="lower" class="gray">lowercase</button><button data-k="title" class="gray">Title Case</button><button data-k="sentence" class="gray">Sentence case</button></div>
    <div class="row"><button data-k="tidy" class="gray">Smart quotes + ellipses</button><button data-k="lorem" class="gray">Fill with placeholder</button></div>
    <h3 style="margin-top:16px">Words per page</h3><table id="wc"></table>`;
  root.querySelectorAll("[data-k]").forEach((b) => (b.onclick = () => apply(b.dataset.k)));
  const sel = async () => { const s = await wren.selection.get(); root.querySelector("#sel").textContent = s.ids.length ? `${s.ids.length} layer${s.ids.length === 1 ? "" : "s"} selected` : "Select text layers on the canvas."; };
  const wc = async () => { const rows = await wordCounts(); root.querySelector("#wc").innerHTML = rows.map((r) => `<tr><td>${r.page}</td><td style="color:var(--sub)">${r.route}</td><td style="text-align:right"><b>${r.words}</b></td></tr>`).join(""); };
  wren.on("selection", sel); wren.on("project", wc); sel(); wc();
});
