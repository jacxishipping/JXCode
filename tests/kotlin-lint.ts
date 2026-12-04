/**
 * Offline checks for generated Kotlin / Compose (no Kotlin toolchain here): strings + escapes + templates are well
 * formed, delimiters balance, capitalized calls in screens are known Compose / Kotlin names or ours, the screen's
 * own composables exist, and calls to our runtime functions use real parameter names, give every required one,
 * and pass Float literals where the runtime takes Float (Kotlin won't widen 24 to 24f).
 */
export interface LintIssue { file: string; line: number; message: string }

const KNOWN = new Set(("Column Row Box FlowRow Spacer Text Icon Modifier Color Alignment Arrangement Unit String Int Float Double Boolean Long List Map Pair Triple " +
  "LaunchedEffect DisposableEffect CompositionLocalProvider AnimatedContent AnimatedVisibility Surface MaterialTheme BackHandler ComponentActivity Bundle Intent Uri " +
  "Edges Scr Env Json WRow WrenApp Theme Look Grow FillW Tap HScroll Appear RoundedCornerShape CircleShape Font FontFamily FontWeight TextAlign TextStyle " +
  "Regex Exception IllegalStateException StringBuilder PaymentResultWithDataListener PaymentData Checkout JSONObject Array emptyList listOf mapOf setOf mutableListOf").split(/\s+/));

export interface Param { name: string; type: string; optional: boolean }
export interface Sig { params: Param[] }

/** Split on commas at depth 0, ignoring strings. */
function splitTop(s: string): string[] {
  const out: string[] = []; let d = 0, seg = "", q = false;
  for (let k = 0; k < s.length; k++) {
    const ch = s[k]!;
    if (q) { seg += ch; if (ch === "\\") seg += s[++k] ?? ""; else if (ch === '"') q = false; continue; }
    if (ch === '"') { q = true; seg += ch; continue; }
    if ("([{<".includes(ch)) d++;
    if (")]}>".includes(ch) && !(ch === ">" && s[k - 1] === "-")) d--;
    if (ch === "," && d === 0) { out.push(seg); seg = ""; } else seg += ch;
  }
  if (seg.trim()) out.push(seg);
  return out;
}
/** From an open paren at `start` (just after it), the index after its matching close. */
function closeOf(src: string, start: number): number {
  let depth = 1, j = start, q = false;
  for (; j < src.length && depth; j++) {
    const ch = src[j]!;
    if (q) { if (ch === "\\") j++; else if (ch === '"') q = false; continue; }
    if (ch === '"') q = true; else if ("([{".includes(ch)) depth++; else if (")]}".includes(ch)) depth--;
  }
  return j;
}

/** Signatures of the runtime's public functions + data classes (parameter names, types, defaults). */
export function signatures(runtime: Record<string, string>): Record<string, Sig> {
  const out: Record<string, Sig> = {};
  for (const src of Object.values(runtime)) {
    for (const m of src.matchAll(/(?:^|\n)\s*(?:@Composable\s+)?(?:fun\s+(?:RowScope\.)?|data class\s+|class\s+)([A-Z]\w*)\s*\(/g)) {
      const name = m[1]!;
      if (/private/.test(src.slice(src.lastIndexOf("\n", m.index! + 1), m.index! + m[0].length))) continue;
      const start = m.index! + m[0].length;
      const end = closeOf(src, start);
      const params: Param[] = [];
      for (const part of splitTop(src.slice(start, end - 1))) {
        const pm = /^\s*(?:val\s+|var\s+)?(\w+)\s*:\s*([\s\S]+?)\s*(=[\s\S]*)?$/.exec(part.replace(/\n/g, " "));
        if (pm) params.push({ name: pm[1]!, type: pm[2]!.trim(), optional: !!pm[3] });
      }
      out[name] = { params };
    }
  }
  return out;
}

/** Blank out strings (keeping template expressions as code), char literals and comments; report bad strings. */
function scrub(file: string, src: string, issues: LintIssue[]): string {
  let code = "", i = 0;
  const at = (k: number) => src.slice(0, k).split("\n").length;
  const str = (raw: boolean) => {
    const open = i; i += raw ? 3 : 1; code += raw ? '"""' : '"';
    while (i < src.length) {
      const c = src[i]!;
      if (!raw && c === "\n") { issues.push({ file, line: at(open), message: "unterminated string" }); return; }
      if (raw ? src.startsWith('"""', i) : c === '"') {
        if (raw) { while (src[i + 3] === '"') { code += " "; i++; } code += '"""'; i += 3; } else { code += '"'; i++; }
        return;
      }
      if (!raw && c === "\\") {
        const n = src[i + 1]!;
        if (!"tbnr'\"\\$u".includes(n)) issues.push({ file, line: at(i), message: `bad escape \\${n}` });
        if (n === "u" && !/^[0-9a-fA-F]{4}$/.test(src.slice(i + 2, i + 6))) issues.push({ file, line: at(i), message: "bad \\u escape" });
        code += "  "; i += 2; continue;
      }
      if (c === "$" && src[i + 1] === "{") {
        code += " {"; i += 2; let d = 1;
        while (i < src.length && d) {
          const ch = src[i]!;
          if (ch === '"') { str(src.startsWith('"""', i)); continue; }
          if (ch === "{") d++; else if (ch === "}") { d--; if (!d) { code += "}"; i++; break; } }
          code += ch; i++;
        }
        continue;
      }
      code += c === "\n" ? "\n" : " "; i++;
    }
    issues.push({ file, line: at(open), message: "unterminated string" });
  };
  while (i < src.length) {
    const c = src[i]!;
    if (c === "/" && src[i + 1] === "/") { while (i < src.length && src[i] !== "\n") { code += " "; i++; } continue; }
    if (c === "/" && src[i + 1] === "*") { const e = src.indexOf("*/", i + 2); const chunk = src.slice(i, e < 0 ? src.length : e + 2); code += chunk.replace(/[^\n]/g, " "); i = e < 0 ? src.length : e + 2; continue; }
    if (c === '"') { str(src.startsWith('"""', i)); continue; }
    if (c === "'") { const m = /^'(?:\\(?:[tbnr'"\\$]|u[0-9a-fA-F]{4})|[^'\\\n])'/.exec(src.slice(i, i + 8)); if (m) { code += " ".repeat(m[0].length); i += m[0].length; continue; } issues.push({ file, line: at(i), message: "bad char literal" }); }
    code += c; i++;
  }
  return code;
}

export function lintKotlin(files: Record<string, string>, sigs: Record<string, Sig>, generated = true): LintIssue[] {
  const issues: LintIssue[] = [];
  const declared = new Set(Object.values(files).flatMap((s) => [...s.matchAll(/\b(?:fun|class|object|interface)\s+(?:\w+\.)?([A-Z]\w*)/g)].map((m) => m[1]!)));
  for (const [file, src] of Object.entries(files)) {
    if (!file.endsWith(".kt") && !file.endsWith(".kts")) continue;
    const code = scrub(file, src, issues);
    // delimiters
    const stack: { ch: string; line: number }[] = [];
    const pairs: Record<string, string> = { ")": "(", "]": "[", "}": "{" };
    let line = 1;
    for (const ch of code) {
      if (ch === "\n") line++;
      else if (ch === "(" || ch === "[" || ch === "{") stack.push({ ch, line });
      else if (ch in pairs) { const top = stack.pop(); if (!top || top.ch !== pairs[ch]) { issues.push({ file, line, message: `unbalanced ${ch}` }); break; } }
    }
    if (stack.length) issues.push({ file, line: stack[stack.length - 1]!.line, message: `unclosed ${stack[stack.length - 1]!.ch}` });
    if (file.endsWith(".kts")) continue;
    const isRuntime = /\/wren\/[A-Z]\w*\.kt$/.test(file) || !generated;
    // screens: every capitalized call is known, every nK() exists
    if (!isRuntime) {
      for (const m of code.matchAll(/(?<![.\w@:])([A-Z]\w*)\s*(?=[({])/g)) {
        const n = m[1]!;
        if (/^(?:fun|class|object)\s*$/.test(code.slice(Math.max(0, m.index! - 7), m.index).trim().split(/\s+/).pop() ?? "")) continue;
        if (!KNOWN.has(n) && !declared.has(n) && !sigs[n]) issues.push({ file, line: code.slice(0, m.index).split("\n").length, message: `unknown name ${n}` });
      }
      const defined = new Set([...code.matchAll(/\bfun\s+(n\d+)\(/g)].map((m) => m[1]!));
      for (const m of code.matchAll(/(?<![\w.])(n\d+)\(/g)) if (!defined.has(m[1]!)) issues.push({ file, line: code.slice(0, m.index).split("\n").length, message: `missing composable ${m[1]}` });
    }
    // calls to our runtime: parameter names, required ones, Float literals
    for (const m of code.matchAll(/(?<![.\w])([A-Z]\w*)\(/g)) {
      const sig = sigs[m[1]!];
      if (!sig) continue;
      const before = code.slice(code.lastIndexOf("\n", m.index!) + 1, m.index);
      if (/\b(fun|class)\s+(\w+\.)?$/.test(before)) continue;
      const start = m.index! + m[0].length;
      const end = closeOf(src, start);
      const args = splitTop(src.slice(start, end - 1)).map((a) => a.trim()).filter(Boolean);
      const ln = code.slice(0, m.index).split("\n").length;
      const given = new Set<string>();
      let positional = 0, named = false;
      for (const a of args) {
        const nm = /^(\w+)\s*=(?!=)\s*([\s\S]*)$/.exec(a);
        if (!nm) { if (named) issues.push({ file, line: ln, message: `${m[1]}: positional argument after named` }); const p = sig.params[positional++]; if (!p) issues.push({ file, line: ln, message: `${m[1]}: too many arguments` }); else { given.add(p.name); checkType(p, a); } continue; }
        named = true;
        const p = sig.params.find((x) => x.name === nm[1]);
        if (!p) { issues.push({ file, line: ln, message: `${m[1]}: no parameter ${nm[1]}` }); continue; }
        given.add(p.name); checkType(p, nm[2]!.trim());
      }
      const trailing = /^\s*\{/.test(code.slice(end, end + 4));
      const last = sig.params[sig.params.length - 1];
      for (const p of sig.params) if (!p.optional && !given.has(p.name) && !(trailing && p === last && /->/.test(p.type))) issues.push({ file, line: ln, message: `${m[1]}: missing ${p.name}` });
      function checkType(p: Param, v: string) {
        const t = p.type.replace(/\?$/, "");
        if (t === "Float" && /^-?\d+$/.test(v)) issues.push({ file, line: ln, message: `${m[1]}: ${p.name} needs a Float (${v}f)` });
        if (t === "Int" && /^-?\d+(\.\d+)?f$/.test(v)) issues.push({ file, line: ln, message: `${m[1]}: ${p.name} needs an Int, got ${v}` });
        if (t === "String" && /^-?\d+(\.\d+)?f?$/.test(v)) issues.push({ file, line: ln, message: `${m[1]}: ${p.name} needs a String, got ${v}` });
        if (t === "Boolean" && /^("|\d)/.test(v)) issues.push({ file, line: ln, message: `${m[1]}: ${p.name} needs a Boolean, got ${v}` });
      }
    }
  }
  return issues;
}
