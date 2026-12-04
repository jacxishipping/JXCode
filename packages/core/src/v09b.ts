import { htmlIssues, tagInfo } from "./html.ts";
import { cssRuleIssues, stylesheetIssues } from "./cssrules.ts";
import { siteOf } from "./seo.ts";
import { codeComponentById, codeIssues } from "./code.ts";
import { LENGTH_KEYS, fluidScaleIssues, lengthIssue } from "./length.ts";
import type { StyleTokens } from "./types.ts";
import type { Node, Project } from "./types.ts";
import type { Issue } from "./validate.ts";

/** v0.9b React parity checks: HTML/SVG layers, layer CSS rules, the site stylesheet (more join as the wave lands). */
export function v09bIssues(p: Project): Issue[] {
  const out: Issue[] = [];
  const visit = (n: Node, path: string, inSvg: boolean) => {
    let next = inSvg;
    for (const m of styleLengthIssues(n.style, n.responsive, path)) out.push(m);
    if (n.type === "code.component" && !codeComponentById(p, n.props.component)) out.push({ level: "error", path, message: "This code component was deleted" });
    if (n.type === "layout.repeat") {
      const b = n.bind?.source ?? "";
      const sv = b.startsWith("state.") ? p.logic.state.find((v) => v.key === b.slice(6)) : undefined;
      if (!b) out.push({ level: "warning", path, message: "Pick a list for the repeater" });
      else if (b.startsWith("state.") && !sv) out.push({ level: "error", path, message: `The repeater's list "${b.slice(6)}" doesn't exist` });
      else if (sv && sv.type !== "list") out.push({ level: "error", path, message: `The repeater needs a list, but "${sv.key}" is ${sv.type === "object" ? "an object" : `a ${sv.type}`}` });
    }
    for (const [ri, r] of (n.rules ?? []).entries()) for (const m of cssRuleIssues(r)) out.push({ level: "error", path: `${path}.rules[${ri}]`, message: `CSS rule ${r.selector.trim() || "&"}: ${m}` });
    if (n.type === "html.element" || n.type === "html.svg") {
      const tag = n.type === "html.svg" ? "svg" : String(n.props.tag ?? "div");
      for (const i of htmlIssues(tag, n.props.attrs as Record<string, string> | undefined, { hasChildren: !!n.children?.length, inSvg })) out.push({ level: i.level, path, message: i.message });
      const info = tagInfo(tag, inSvg);
      if (info.kind === "text" && n.children?.length) out.push({ level: "warning", path, message: "A text run can't hold layers: they won't show" });
      if (["html", "head", "body"].includes(info.tag)) out.push({ level: "warning", path, message: `<${info.tag}> shows as a box inside the page (each page already is a document)` });
      next = info.tag === "svg" ? true : info.tag === "foreignObject" ? false : inSvg;
    }
    (n.children ?? []).forEach((c, i) => visit(c, `${path}.children[${i}]`, next));
  };
  p.pages.forEach((pg, i) => visit(pg.root, `pages[${i}].root`, false));
  (p.components ?? []).forEach((c, i) => visit(c.root, `components[${i}].root`, false));
  out.push(...codeIssues(p));
  out.push(...fluidScaleIssues(p.theme));
  (p.styles ?? []).forEach((c, i) => out.push(...styleLengthIssues(c.style, c.responsive, `styles[${i}]`)));
  for (const m of stylesheetIssues(siteOf(p).css ?? "")) out.push({ level: /clos/.test(m) ? "error" : "warning", path: "site.css", message: `Site stylesheet: ${m}` });
  return out;
}

/** Every length on a style + its breakpoint overrides: unsafe or broken CSS math is an error. */
function styleLengthIssues(style: StyleTokens | undefined, responsive: Record<string, StyleTokens | undefined> | undefined, path: string): Issue[] {
  const out: Issue[] = [];
  const check = (st: StyleTokens | undefined, at: string) => {
    if (!st) return;
    for (const k of LENGTH_KEYS) { const m = lengthIssue(st[k]); if (m) out.push({ level: "error", path: `${at}.${k}`, message: `${k}: ${m}` }); }
  };
  check(style, `${path}.style`);
  for (const [bp, st] of Object.entries(responsive ?? {})) check(st, `${path}.responsive.${bp}`);
  return out;
}
