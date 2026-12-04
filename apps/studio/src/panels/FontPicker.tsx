import { useEffect, useMemo, useState } from "react";
import { Check, ChevronDown, Search } from "lucide-react";
import { FONT_BODY, FONT_CATEGORIES, FONT_HEADING, GOOGLE_FONTS, customStack, fontStack, googleFont, primaryFamily, type FontCategory } from "../../../../packages/core/src/index.ts";
import { FONT_STACKS } from "../themes.ts";
import { useStudio } from "../state.ts";

/** Fonts a document needs: Google stylesheets + @font-face for uploaded files. Used for the studio and the canvas iframe. */
export function useFontLinks(urls: string[], faces: string, doc: Document | null | undefined) {
  const key = urls.join("|");
  useEffect(() => {
    if (!doc) return;
    const have = new Set([...doc.head.querySelectorAll("link[data-nb-font]")].map((l) => l.getAttribute("href")));
    for (const u of urls) if (!have.has(u)) { const l = doc.createElement("link"); l.rel = "stylesheet"; l.href = u; l.setAttribute("data-nb-font", ""); doc.head.appendChild(l); }
    let st = doc.getElementById("nb-font-faces");
    if (!st) { st = doc.createElement("style"); st.id = "nb-font-faces"; doc.head.appendChild(st); }
    if (st.textContent !== faces) st.textContent = faces;
  }, [doc, key, faces]); // eslint-disable-line
}

const previewLoaded = new Set<string>();
/** Tiny previews: each Google family loads only the letters of its own name (online only; offline shows the fallback). */
function usePreviewFonts(families: string[]) {
  const key = families.join("|");
  useEffect(() => {
    const todo = families.filter((f) => !previewLoaded.has(f) && googleFont(f));
    for (let i = 0; i < todo.length; i += 12) {
      const batch = todo.slice(i, i + 12);
      batch.forEach((f) => previewLoaded.add(f));
      const text = [...new Set(batch.join("") + "Aa")].join("");
      const l = document.createElement("link");
      l.rel = "stylesheet";
      l.href = `https://fonts.googleapis.com/css2?${batch.map((f) => `family=${encodeURIComponent(f).replace(/%20/g, "+")}`).join("&")}&text=${encodeURIComponent(text)}&display=swap`;
      l.setAttribute("data-nb-preview", "");
      document.head.appendChild(l);
    }
  }, [key]); // eslint-disable-line
}

type Opt = { value: string; family: string; label: string; group: "theme" | "uploaded" | "system" | FontCategory; css: string };

/** Search Google fonts, uploaded fonts and system stacks. `themeOptions` adds "Default", "Heading font", "Body font" (for layers). */
export function FontPicker({ value, onChange, label, themeOptions }: { value: string | undefined; onChange: (v: string | undefined) => void; label: string; themeOptions?: boolean }) {
  const project = useStudio((s) => s.project)!;
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<Opt["group"] | "">("");
  const t = project.theme.typography;
  const opts = useMemo<Opt[]>(() => {
    const out: Opt[] = [];
    if (themeOptions) {
      out.push({ value: "", family: "", label: "Default (from the theme)", group: "theme", css: "inherit" });
      out.push({ value: FONT_HEADING, family: "", label: `Heading font · ${primaryFamily(t.headingFamily)}`, group: "theme", css: t.headingFamily });
      out.push({ value: FONT_BODY, family: "", label: `Body font · ${primaryFamily(t.fontFamily)}`, group: "theme", css: t.fontFamily });
    }
    for (const fam of [...new Set((project.fonts ?? []).map((f) => f.family))]) out.push({ value: customStack(fam), family: fam, label: fam, group: "uploaded", css: customStack(fam) });
    for (const s of FONT_STACKS) out.push({ value: s.stack, family: primaryFamily(s.stack), label: `${s.label} (system)`, group: "system", css: s.stack });
    for (const g of GOOGLE_FONTS) out.push({ value: fontStack(g.family, g.category), family: g.family, label: g.family, group: g.category, css: fontStack(g.family, g.category) });
    return out;
  }, [project.fonts, themeOptions, t.fontFamily, t.headingFamily]);
  const text = q.trim().toLowerCase();
  const shown = opts.filter((o) => (!cat || o.group === cat) && (!text || o.label.toLowerCase().includes(text)));
  usePreviewFonts(open ? shown.slice(0, 60).map((o) => o.family).filter(Boolean) : []);
  const isOn = (o: Opt) => (o.value.startsWith("family.") || !o.value ? (value ?? "") === o.value : !!value && !value.startsWith("family.") && primaryFamily(value) === o.family);
  const current = opts.find(isOn);
  const groups: { id: Opt["group"]; label: string }[] = [...(themeOptions ? [{ id: "theme" as const, label: "Theme" }] : []), ...((project.fonts ?? []).length ? [{ id: "uploaded" as const, label: "Uploaded" }] : []), { id: "system", label: "System" }, ...FONT_CATEGORIES.map((c) => ({ id: c.id, label: c.label }))];
  return (
    <div className="font-picker">
      <button type="button" className="font-picker__current" aria-label={`${label}: ${current?.label ?? primaryFamily(value) ?? "Default"}`} aria-expanded={open} onClick={() => setOpen(!open)}>
        <span style={{ fontFamily: current?.css ?? value }}>{current?.label ?? (value ? primaryFamily(value) : "Default")}</span>
        <ChevronDown size={14} strokeWidth={2.6} />
      </button>
      {open && (
        <div className="font-picker__panel">
          <label className="assets__search"><Search size={14} strokeWidth={2.4} /><input autoFocus aria-label={`Search ${label.toLowerCase()}`} placeholder={`Search ${GOOGLE_FONTS.length} fonts`} value={q} onChange={(e) => setQ(e.target.value)} /></label>
          <div className="chips">
            <button type="button" className={`chip${!cat ? " is-on" : ""}`} onClick={() => setCat("")}>All</button>
            {groups.map((g) => <button key={g.id} type="button" className={`chip${cat === g.id ? " is-on" : ""}`} onClick={() => setCat(cat === g.id ? "" : g.id)}>{g.label}</button>)}
          </div>
          <div className="font-picker__list" role="listbox" aria-label={label}>
            {shown.slice(0, 200).map((o) => (
              <button key={`${o.group}:${o.value}`} type="button" role="option" aria-selected={isOn(o)} className={`font-row${isOn(o) ? " is-on" : ""}`} onClick={() => { onChange(o.value || undefined); setOpen(false); setQ(""); }}>
                <span className="font-row__name" style={{ fontFamily: o.css }}>{o.label}</span>
                <span className="font-row__cat">{o.group === "theme" ? "" : o.group === "uploaded" ? "Uploaded" : o.group === "system" ? "" : FONT_CATEGORIES.find((c) => c.id === o.group)?.label}</span>
                {isOn(o) && <Check size={14} strokeWidth={3} />}
              </button>
            ))}
            {!shown.length && <p className="hint center">No font called "{q}". Upload your own in Assets.</p>}
          </div>
        </div>
      )}
    </div>
  );
}
