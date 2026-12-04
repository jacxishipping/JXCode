import { useMemo, useState } from "react";
import { motion } from "framer-motion";
import { Globe, Languages, Plus, Search, Star, Trash2 } from "lucide-react";
import {
  LOCALE_PRESETS, addLocale, defaultLocale, isMultilingual, localeDir, localeInfo, localesOf, makeDefaultLocale, missingTranslations, removeLocale,
  setTranslation, translatableEntries, updateLocale,
} from "../../../../packages/core/src/index.ts";
import { Button, Group, Segmented, Select, Switch, TextInput } from "../ui/kit.tsx";
import { useStudio } from "../state.ts";

/** Settings → Languages: add, rename, right-to-left, make default, remove. */
export function LanguagesSettings() {
  const project = useStudio((s) => s.project)!;
  const { commit, flash, setSheet, setEditLocale } = useStudio.getState();
  const [pick, setPick] = useState("");
  const [custom, setCustom] = useState("");
  const [confirm, setConfirm] = useState<string | null>(null);
  const def = defaultLocale(project);
  const locales = localesOf(project).length ? localesOf(project) : [localeInfo(def)];
  const total = useMemo(() => translatableEntries(project).length, [project]);
  const available = LOCALE_PRESETS.filter((l) => !locales.some((x) => x.code === l.code));
  const add = (code: string) => {
    if (!code) return;
    if (commit((p) => addLocale(p, code))) { flash(`${localeInfo(code).name} added. Pick it in the top bar to translate on the canvas.`); setPick(""); setCustom(""); }
  };
  return (
    <div className="settings__langs">
      <Group title="Languages" footer="The first language is the default: its pages keep plain URLs (/about). The others get a prefix (/fr/about), their own SEO tags, hreflang links and sitemap entries.">
        {locales.map((l, i) => {
          const missing = i === 0 ? 0 : missingTranslations(project, l.code).length;
          const done = total ? Math.round(((total - missing) / total) * 100) : 100;
          return (
            <div key={l.code} className="lang-row">
              <span className="lang-row__code">{l.code.toUpperCase()}</span>
              <input className="lang-row__name" aria-label={`${l.code} name`} value={l.name} disabled={!isMultilingual(project)} onChange={(e) => commit((p) => updateLocale(p, l.code, { name: e.target.value }), { coalesce: `lname:${l.code}` })} />
              {i === 0 ? <span className="lang-row__badge"><Star size={11} strokeWidth={2.8} />Default</span> : (
                <span className="lang-row__progress" title={`${total - missing} of ${total} texts translated`}><span style={{ width: `${done}%` }} /><em>{done}%</em></span>
              )}
              <span className="lang-row__rtl"><span>RTL</span><Switch label={`${l.name} right-to-left`} checked={localeDir(project, l.code) === "rtl"} onChange={(v) => { if (!isMultilingual(project)) return; commit((p) => updateLocale(p, l.code, { dir: v ? "rtl" : "ltr" })); }} /></span>
              {i > 0 && <>
                <button type="button" className="lang-row__btn" onClick={() => { setEditLocale(l.code); setSheet("translations"); }}>Translate</button>
                <button type="button" className="lang-row__btn" title="Swap texts so this becomes the main language" onClick={() => { if (commit((p) => makeDefaultLocale(p, l.code))) { setEditLocale(""); flash(`${l.name} is the default now; texts swapped`); } }}>Make default</button>
                {confirm === l.code
                  ? <Button kind="danger" size="sm" onClick={() => { commit((p) => removeLocale(p, l.code)); setConfirm(null); flash(`${l.name} removed with its translations`); }}>Remove {total - missing} texts</Button>
                  : <button type="button" className="lang-row__x" aria-label={`Remove ${l.name}`} onClick={() => (total - missing > 0 ? setConfirm(l.code) : commit((p) => removeLocale(p, l.code)))}><Trash2 size={14} strokeWidth={2.4} /></button>}
              </>}
            </div>
          );
        })}
        <div className="add-row add-row--wrap">
          <Select ariaLabel="Add language" value={pick} onChange={setPick} options={[{ value: "", label: "Add a language…" }, ...available.map((l) => ({ value: l.code, label: `${l.name} (${l.code})${l.dir === "rtl" ? " · right-to-left" : ""}` }))]} />
          <Button kind="tinted" size="sm" icon={<Plus size={14} strokeWidth={2.8} />} disabled={!pick} onClick={() => add(pick)}>Add</Button>
          <TextInput ariaLabel="Other language code" value={custom} onChange={setCustom} placeholder="Other code, e.g. pt-BR" />
          <Button kind="plain" size="sm" disabled={!/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})?$/.test(custom.trim())} onClick={() => add(custom.trim())}>Add code</Button>
        </div>
      </Group>
      {isMultilingual(project) && (
        <Group title="Translating" footer="Switch language in the top bar: the canvas shows that language (right-to-left included) and any text you edit is saved as its translation. Layout and styles stay shared.">
          <div className="pad"><Button kind="filled" size="sm" wide icon={<Languages size={14} strokeWidth={2.6} />} onClick={() => setSheet("translations")}>Open translations</Button></div>
        </Group>
      )}
    </div>
  );
}

/** Every text in the site next to its translation, grouped by page. */
export function TranslationsPanel() {
  const project = useStudio((s) => s.project)!;
  const editLocale = useStudio((s) => s.editLocale);
  const { commit, setEditLocale } = useStudio.getState();
  const others = localesOf(project).slice(1);
  const [only, setOnly] = useState<"all" | "missing">("all");
  const [q, setQ] = useState("");
  const loc = editLocale || others[0]?.code || "";
  const entries = useMemo(() => translatableEntries(project), [project]);
  if (!others.length) return <p className="empty-note">Add a language in Settings → Languages first.</p>;
  const dict = project.i18n?.strings[loc] ?? {};
  const query = q.trim().toLowerCase();
  const shown = entries.filter((e) => (only === "all" || !dict[e.key]?.trim()) && (!query || e.text.toLowerCase().includes(query) || (dict[e.key] ?? "").toLowerCase().includes(query)));
  const groups = [...new Set(shown.map((e) => e.where))];
  const missing = entries.filter((e) => !dict[e.key]?.trim()).length;
  const cms = project.data.collections.filter((c) => c.fields.some((f) => f.localized));
  return (
    <div className="tr-panel">
      <div className="tr-panel__bar">
        <Select ariaLabel="Language" value={loc} onChange={(v) => setEditLocale(v)} options={others.map((l) => ({ value: l.code, label: `${l.name} (${l.code})` }))} />
        <Segmented<"all" | "missing"> id="tr-only" size="sm" value={only} onChange={setOnly} options={[{ value: "all", label: `All ${entries.length}` }, { value: "missing", label: `Missing ${missing}` }]} />
        <label className="tr-panel__search"><Search size={13} strokeWidth={2.4} /><input aria-label="Search texts" value={q} placeholder="Search" onChange={(e) => setQ(e.target.value)} /></label>
      </div>
      {groups.map((g) => (
        <section key={g} className="tr-group">
          <h4>{g}</h4>
          {shown.filter((e) => e.where === g).map((e) => (
            <div key={e.key} className={`tr-row${dict[e.key]?.trim() ? " is-done" : ""}`}>
              <div className="tr-row__src">{e.text}</div>
              <textarea aria-label={`Translation of ${e.text.slice(0, 40)}`} dir={localeDir(project, loc)} lang={loc} rows={e.text.length > 60 ? 3 : 1} value={dict[e.key] ?? ""} placeholder="Not translated: shows the default text" onChange={(ev) => commit((p) => setTranslation(p, loc, e.key, ev.target.value), { coalesce: `tr:${loc}:${e.key}` })} />
            </div>
          ))}
        </section>
      ))}
      {!shown.length && <p className="empty-note">{only === "missing" ? "Everything is translated. Nice." : "No texts match."}</p>}
      {cms.length > 0 && <p className="hint">CMS fields marked Translate ({cms.map((c) => c.name).join(", ")}) are edited in Data while this language is picked.</p>}
    </div>
  );
}

/** Top bar: which language you're editing. */
export function LanguagePicker() {
  const project = useStudio((s) => s.project)!;
  const editLocale = useStudio((s) => s.editLocale);
  if (!isMultilingual(project)) return null;
  const def = defaultLocale(project);
  return (
    <label className={`lang-pick${editLocale ? " is-translating" : ""}`} title="Language you're editing">
      <Globe size={14} strokeWidth={2.4} />
      <select aria-label="Editing language" value={editLocale || def} onChange={(e) => useStudio.getState().setEditLocale(e.target.value === def ? "" : e.target.value)}>
        {localesOf(project).map((l) => <option key={l.code} value={l.code}>{l.code.toUpperCase()}</option>)}
      </select>
    </label>
  );
}

/** Canvas bar while translating. */
export function TranslateBar() {
  const project = useStudio((s) => s.project)!;
  const editLocale = useStudio((s) => s.editLocale);
  const workspace = useStudio((s) => s.workspace);
  if (!editLocale || workspace !== "design") return null;
  const l = localesOf(project).find((x) => x.code === editLocale);
  const left = missingTranslations(project, editLocale).length;
  const def = localeInfo(defaultLocale(project));
  return (
    <motion.div className="stage-bar stage-bar--lang glass" initial={{ y: 12, opacity: 0, x: "-50%" }} animate={{ y: 0, opacity: 1, x: "-50%" }}>
      <span className="stage-bar__title"><span className="cmp-dot cmp-dot--lang"><Globe size={12} strokeWidth={2.6} /></span>Editing {l?.name ?? editLocale}</span>
      <span className="stage-bar__hint">Text you change is saved as {l?.name ?? editLocale}{left ? ` · ${left} left` : " · all translated"}</span>
      <span className="stage-bar__sep" />
      <button type="button" className="stage-bar__done" onClick={() => useStudio.getState().setSheet("translations")}>Translations</button>
      <button type="button" className="stage-bar__done stage-bar__done--plain" onClick={() => useStudio.getState().setEditLocale("")}>Back to {def.name}</button>
    </motion.div>
  );
}
