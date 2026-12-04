// Project Report: an alt-text audit, plus an exporter that writes a Markdown report and the content as JSON.
async function audit() {
  const p = await wren.project.get();
  const missing = [];
  const walk = (n, pg) => { if (n.type === "element.image" && !String(n.props?.alt || "").trim()) missing.push({ id: n.id, page: pg.name, route: pg.route, src: String(n.props?.src || "").slice(0, 80) }); (n.children || []).forEach((c) => walk(c, pg)); };
  p.pages.forEach((pg) => walk(pg.root, pg));
  return { project: p, missing };
}
const count = (n) => 1 + (n.children || []).reduce((s, c) => s + count(c), 0);

wren.tools.handle("missing_alt_text", async () => {
  const { missing } = await audit();
  return { text: missing.length ? `${missing.length} image${missing.length === 1 ? "" : "s"} without alt text:\n` + missing.map((m) => `${m.id} on ${m.route}`).join("\n") : "Every image has alt text", data: { images: missing } };
});

wren.exporters.handle("report", async ({ files, project }) => {
  const p = project;
  const { missing } = await audit();
  const md = [
    `# ${p.name}`, "", `Made with Wren · ${new Date().toISOString().slice(0, 10)}`, "",
    "## Pages", "", "| Page | Route | Layers |", "|---|---|---|",
    ...p.pages.map((pg) => `| ${pg.name} | ${pg.route} | ${count(pg.root)} |`), "",
    "## Data", "", ...(p.data.collections.length ? p.data.collections.map((c) => `- **${c.name}**: ${c.fields.map((f) => f.key).join(", ")} (${(c.seed || []).length} rows)`) : ["No collections"]), "",
    "## Accessibility", "", missing.length ? `${missing.length} image(s) need alt text:` : "Every image has alt text.", ...missing.map((m) => `- ${m.route}: \`${m.id}\``), "",
    "## Export", "", `${Object.keys(files).length} files in the React export.`, "",
  ].join("\n");
  const content = Object.fromEntries(p.data.collections.map((c) => [c.name, c.seed || []]));
  return { name: "report", files: { "REPORT.md": md, "content.json": JSON.stringify(content, null, 2), "routes.json": JSON.stringify(p.pages.map((pg) => ({ name: pg.name, route: pg.route })), null, 2) } };
});

wren.ui.panel("main", (root) => {
  const draw = async () => {
    const { project, missing } = await audit();
    root.innerHTML = `<h3>Alt text</h3><p>${missing.length ? `${missing.length} image${missing.length === 1 ? "" : "s"} without alt text. Screen readers skip them.` : "Every image has alt text."}</p>` +
      missing.map((m) => `<div class="card row" style="justify-content:space-between"><span><b>${m.page}</b><br><span style="color:var(--sub);font-size:12px">${m.src}</span></span><button class="gray" data-id="${m.id}">Select</button></div>`).join("") +
      `<h3 style="margin-top:16px">Report</h3><p>${project.pages.length} pages · ${project.data.collections.length} collections. Export a Markdown report with the content as JSON.</p><button id="exp">Export report</button>`;
    root.querySelectorAll("[data-id]").forEach((b) => (b.onclick = () => wren.selection.set([b.dataset.id])));
    root.querySelector("#exp").onclick = () => wren.commands.run("export");
  };
  wren.on("project", draw);
  draw();
});
wren.commands.handle("export", async () => { wren.ui.notify("Use “Export: Project report” in the command palette"); });
