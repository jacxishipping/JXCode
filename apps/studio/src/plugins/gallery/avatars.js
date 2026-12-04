// Avatars: illustrated placeholder avatars from DiceBear (CC0 / free styles), put straight into image layers.
const STYLES = ["notionists", "lorelei", "adventurer", "avataaars", "bottts", "thumbs", "shapes", "initials"];
const url = (style, seed) => `https://api.dicebear.com/9.x/${style}/svg?seed=${encodeURIComponent(seed || "Wren")}`;
async function avatar(style, seed) {
  const r = await wren.net.fetch(url(style, seed), { as: "dataUrl" });
  if (!r.ok) throw new Error(`DiceBear answered ${r.status}`);
  return r.dataUrl;
}
async function useOnSelection(style, seed) {
  const sel = await wren.selection.get();
  let n = 0;
  for (const [i, id] of sel.ids.entries()) {
    const l = await wren.layers.get(id);
    if (l.type !== "element.image" && l.type !== "element.avatar") continue;
    const src = await avatar(style, sel.ids.length > 1 ? `${seed}-${i + 1}` : seed);
    await wren.layers.update(id, { props: { src, ...(l.type === "element.image" && !l.props.alt ? { alt: "Avatar" } : {}) } });
    n++;
  }
  wren.ui.notify(n ? `Set ${n} avatar${n === 1 ? "" : "s"}` : "Select an image layer first");
}
wren.ui.panel("main", async (root) => {
  const last = (await wren.storage.get("last")) || { style: "notionists", seed: "Wren" };
  root.innerHTML = `<h3>Avatars</h3><p>Illustrated avatars from DiceBear for team, testimonial and profile images.</p>
    <label for="style">Style</label><select id="style">${STYLES.map((s) => `<option${s === last.style ? " selected" : ""}>${s}</option>`).join("")}</select>
    <label for="seed">Seed (any word)</label><input id="seed" value="${String(last.seed).replace(/"/g, "&quot;")}">
    <div class="row" style="margin-top:12px"><img id="pv" alt="Preview" width="88" height="88" style="border-radius:20px;background:var(--fill)"><button id="use">Use on selected images</button><button id="shuffle" class="gray">Shuffle</button></div><p id="err"></p>`;
  const $ = (s) => root.querySelector(s);
  const show = async () => {
    const style = $("#style").value, seed = $("#seed").value;
    wren.storage.set("last", { style, seed });
    try { $("#pv").src = await avatar(style, seed); $("#err").textContent = ""; } catch (e) { $("#err").textContent = e.message; }
  };
  $("#style").onchange = show; $("#seed").onchange = show;
  $("#shuffle").onclick = () => { $("#seed").value = Math.random().toString(36).slice(2, 8); show(); };
  $("#use").onclick = () => useOnSelection($("#style").value, $("#seed").value).catch((e) => wren.ui.notify(e.message));
  show();
});
wren.commands.handle("fill", async () => { const last = (await wren.storage.get("last")) || { style: "notionists", seed: "Wren" }; await useOnSelection(last.style, last.seed); });
