/**
 * v1.1s: TypeScript → JavaScript, offline, in the studio. A small parser for TS + JSX that finds every piece of
 * type syntax (annotations, interfaces, type aliases, generics, `as` / `satisfies`, non-null `!`, `import type`,
 * class modifiers, `implements`, overloads) and cuts exactly those characters out, leaving the code otherwise as
 * written: same names, comments, formatting. Syntax that changes behaviour (enums, namespaces, parameter
 * properties, decorators, `<T>x` casts) is refused with the line number instead of guessed at.
 */
export class StripError extends Error {
  line: number;
  constructor(message: string, line: number) { super(`${message} (line ${line})`); this.line = line; }
}
class Fail extends Error {}

type Kind = "name" | "num" | "str" | "tmpl" | "punc" | "priv" | "eof";
interface Tok { k: Kind; v: string; s: number; e: number; nl: boolean }

const PUNCS = [">>>=", "...", "===", "!==", "**=", "<<=", ">>=", ">>>", "&&=", "||=", "??=", "=>", "==", "!=", "<=", ">=", "&&", "||", "??", "?.", "++", "--", "+=", "-=", "*=", "/=", "%=", "&=", "|=", "^=", "<<", ">>", "**"];
const ID_START = /[\p{ID_Start}$_]/u;
const ID_PART = /[\p{ID_Continue}$\u200c\u200d]/u;
const isIdChar = (c: string | undefined) => !!c && ID_PART.test(c);
const ASSIGN = new Set(["=", "+=", "-=", "*=", "/=", "%=", "**=", "<<=", ">>=", ">>>=", "&=", "|=", "^=", "&&=", "||=", "??="]);
const BIN: Record<string, number> = { "??": 1, "||": 2, "&&": 3, "|": 4, "^": 5, "&": 6, "==": 7, "!=": 7, "===": 7, "!==": 7, "<": 8, ">": 8, "<=": 8, ">=": 8, instanceof: 8, in: 8, "<<": 9, ">>": 9, ">>>": 9, "+": 10, "-": 10, "*": 11, "/": 11, "%": 11, "**": 12 };
const MODIFIERS = new Set(["public", "private", "protected", "readonly", "abstract", "override", "declare", "accessor"]);

export function stripTypes(src: string, opts: { jsx?: boolean } = {}): string {
  return new Stripper(src, opts.jsx ?? true).run();
}

class Stripper {
  pos = 0;
  lastEnd = 0;
  cuts: [number, number][] = [];
  noIn = false;
  private cache: { at: number; tok: Tok } | null = null;
  private src: string;
  private jsx: boolean;
  constructor(src: string, jsx: boolean) { this.src = src; this.jsx = jsx; }

  run(): string {
    if (this.src.startsWith("#!")) this.pos = this.src.indexOf("\n") < 0 ? this.src.length : this.src.indexOf("\n");
    try {
      while (this.cur().k !== "eof") this.statement();
    } catch (e) {
      if (e instanceof StripError) throw e;
      throw new StripError(e instanceof Fail ? "Couldn't read this code" : String((e as Error).message), this.lineAt(this.cur().s));
    }
    return this.output();
  }

  // ------------------------------------------------------------------ lexer
  lineAt(i: number) { let n = 1; for (let k = 0; k < i && k < this.src.length; k++) if (this.src[k] === "\n") n++; return n; }

  /** Skips spaces + comments from i; returns [next index, saw a newline]. */
  trivia(i: number): [number, boolean] {
    const s = this.src;
    let nl = false;
    for (;;) {
      const c = s[i];
      if (c === "\n" || c === "\u2028" || c === "\u2029") { nl = true; i++; }
      else if (c === " " || c === "\t" || c === "\r" || c === "\f" || c === "\v" || c === "\u00a0" || c === "\ufeff") i++;
      else if (c === "/" && s[i + 1] === "/") { while (i < s.length && s[i] !== "\n") i++; }
      else if (c === "/" && s[i + 1] === "*") { const end = s.indexOf("*/", i + 2); if (end < 0) throw new StripError("Unclosed comment", this.lineAt(i)); if (s.slice(i, end).includes("\n")) nl = true; i = end + 2; }
      else return [i, nl];
    }
  }

  lex(at: number): Tok {
    const s = this.src;
    const [i, nl] = this.trivia(at);
    if (i >= s.length) return { k: "eof", v: "", s: i, e: i, nl };
    const c = s[i]!;
    if (ID_START.test(c) || c === "\\") { let j = i + 1; while (j < s.length && (isIdChar(s[j]) || s[j] === "\\")) j++; return { k: "name", v: s.slice(i, j), s: i, e: j, nl }; }
    if (c === "#" && ID_START.test(s[i + 1] ?? "")) { let j = i + 2; while (j < s.length && isIdChar(s[j])) j++; return { k: "priv", v: s.slice(i, j), s: i, e: j, nl }; }
    if (/[0-9]/.test(c) || (c === "." && /[0-9]/.test(s[i + 1] ?? ""))) {
      let j = i;
      if (c === "0" && /[xXoObB]/.test(s[i + 1] ?? "")) { j += 2; while (/[0-9a-fA-F_]/.test(s[j] ?? "")) j++; }
      else {
        while (/[0-9_]/.test(s[j] ?? "")) j++;
        if (s[j] === ".") { j++; while (/[0-9_]/.test(s[j] ?? "")) j++; }
        if (/[eE]/.test(s[j] ?? "") && /[-+0-9]/.test(s[j + 1] ?? "")) { j += 2; while (/[0-9_]/.test(s[j] ?? "")) j++; }
      }
      if (s[j] === "n") j++;
      return { k: "num", v: s.slice(i, j), s: i, e: j, nl };
    }
    if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < s.length && s[j] !== c) { if (s[j] === "\\") j++; else if (s[j] === "\n") throw new StripError("Unclosed string", this.lineAt(i)); j++; }
      return { k: "str", v: s.slice(i, j + 1), s: i, e: j + 1, nl };
    }
    if (c === "`") { const e = this.templateChunk(i + 1); return { k: "tmpl", v: s.slice(i, e), s: i, e, nl }; }
    for (const p of PUNCS) if (s.startsWith(p, i)) { if (p === "?." && /[0-9]/.test(s[i + 2] ?? "")) continue; return { k: "punc", v: p, s: i, e: i + p.length, nl }; }
    return { k: "punc", v: c, s: i, e: i + 1, nl };
  }

  /** From just inside a template (after ` or }), to just past the closing ` or the next ${. */
  templateChunk(j: number): number {
    const s = this.src;
    while (j < s.length) {
      if (s[j] === "\\") { j += 2; continue; }
      if (s[j] === "`") return j + 1;
      if (s[j] === "$" && s[j + 1] === "{") return j + 2;
      j++;
    }
    throw new StripError("Unclosed template", this.lineAt(j));
  }

  cur(): Tok {
    if (this.cache?.at !== this.pos) this.cache = { at: this.pos, tok: this.lex(this.pos) };
    return this.cache.tok;
  }
  peek(n = 1): Tok { let t = this.cur(); for (let k = 0; k < n; k++) t = this.lex(t.e); return t; }
  next(): Tok { const t = this.cur(); this.pos = t.e; this.lastEnd = t.e; return t; }
  is(v: string) { const t = this.cur(); return (t.k === "punc" || t.k === "name") && t.v === v; }
  isName(v?: string) { const t = this.cur(); return t.k === "name" && (v === undefined || t.v === v); }
  eat(v: string) { if (this.is(v)) { this.next(); return true; } return false; }
  expect(v: string) { if (!this.eat(v)) throw new Fail(`Expected ${v}`); }
  semi() {
    if (this.eat(";")) return;
    const t = this.cur();
    if (t.k === "eof" || t.nl || this.is("}")) return;
    throw new Fail("Expected ;");
  }
  save() { return { pos: this.pos, lastEnd: this.lastEnd, cuts: this.cuts.length, noIn: this.noIn }; }
  restore(m: ReturnType<Stripper["save"]>) { this.pos = m.pos; this.lastEnd = m.lastEnd; this.cuts.length = m.cuts; this.noIn = m.noIn; }
  attempt<T>(fn: () => T): T | undefined { const m = this.save(); try { return fn(); } catch (e) { if (e instanceof StripError && !(e as { soft?: boolean }).soft) { /* real errors in a branch we tried: fall back */ } this.restore(m); return undefined; } }
  cut(s: number, e: number) { if (e > s) this.cuts.push([s, e]); }
  /** Cuts a whole statement, with its own line (and a doc comment right above it). */
  cutStatement(s: number, e: number) {
    const src = this.src;
    let a = s, b = e;
    while (a > 0 && (src[a - 1] === " " || src[a - 1] === "\t")) a--;
    const lineStart = a === 0 || src[a - 1] === "\n";
    let k = b; while (k < src.length && (src[k] === " " || src[k] === "\t" || src[k] === "\r")) k++;
    if (lineStart && (k >= src.length || src[k] === "\n")) {
      b = Math.min(src.length, k + 1);
      const before = src.slice(0, a);
      const doc = /\/\*\*(?:(?!\*\/)[\s\S])*\*\/[ \t]*\n$/.exec(before);
      if (doc && (doc.index === 0 || before[doc.index - 1] === "\n" || /\n[ \t]*$/.test(before.slice(0, doc.index)))) { a = doc.index; while (a > 0 && (src[a - 1] === " " || src[a - 1] === "\t")) a--; }
    } else { a = s; }
    this.cut(a, b);
  }
  fail(msg: string): never { throw new StripError(msg, this.lineAt(this.cur().s)); }

  // ------------------------------------------------------------------ statements
  statement(): void {
    const t = this.cur();
    if (t.k === "punc") {
      if (t.v === "{") return this.block();
      if (t.v === ";") { this.next(); return; }
      if (t.v === "@") this.fail("Decorators aren't supported in the JavaScript export");
    }
    if (t.k === "name") {
      const n2 = this.peek();
      switch (t.v) {
        case "import": if (!(n2.k === "punc" && (n2.v === "(" || n2.v === "."))) return this.importDecl(); break;
        case "export": return this.exportDecl();
        case "const": if (n2.k === "name" && n2.v === "enum") this.fail("Enums aren't supported in the JavaScript export"); return this.varDecl(true);
        case "let": if (n2.k === "name" || (n2.k === "punc" && (n2.v === "[" || n2.v === "{"))) return this.varDecl(true); break;
        case "var": return this.varDecl(true);
        case "function": this.fnDecl(t.s); return;
        case "async": if (n2.k === "name" && n2.v === "function" && !n2.nl) { this.next(); this.fnDecl(t.s); return; } break;
        case "class": this.next(); this.classBody(); return;
        case "if": this.next(); this.parenExpr(); this.statement(); if (this.eat("else")) this.statement(); return;
        case "for": return this.forStmt();
        case "while": this.next(); this.parenExpr(); this.statement(); return;
        case "do": this.next(); this.statement(); this.expect("while"); this.parenExpr(); this.eat(";"); return;
        case "return": case "throw": { this.next(); const c = this.cur(); if (!(c.k === "eof" || (c.k === "punc" && (c.v === ";" || c.v === "}")) || c.nl)) this.expression(); this.semi(); return; }
        case "break": case "continue": { this.next(); const c = this.cur(); if (c.k === "name" && !c.nl) this.next(); this.semi(); return; }
        case "switch": return this.switchStmt();
        case "try": return this.tryStmt();
        case "debugger": this.next(); this.semi(); return;
        case "type": if (n2.k === "name" && !n2.nl) { const n3 = this.peek(2); if (n3.k === "punc" && (n3.v === "=" || n3.v === "<")) { this.typeAlias(t.s); return; } } break;
        case "interface": if (n2.k === "name" && !n2.nl) { this.interfaceDecl(t.s); return; } break;
        case "declare": if (n2.k === "name" && !n2.nl) { this.declareStmt(t.s); return; } break;
        case "abstract": if (n2.k === "name" && n2.v === "class") { this.next(); this.cut(t.s, n2.s); this.next(); this.classBody(); return; } break;
        case "enum": if (n2.k === "name") this.fail("Enums aren't supported in the JavaScript export"); break;
        case "namespace": case "module": if (n2.k === "name" && !n2.nl) this.fail("Namespaces aren't supported in the JavaScript export"); break;
      }
      if (n2.k === "punc" && n2.v === ":" && !["true", "false", "null", "this"].includes(t.v)) { this.next(); this.next(); return this.statement(); } // label
    }
    this.expression();
    this.semi();
  }

  block() { this.expect("{"); while (!this.is("}")) { if (this.cur().k === "eof") throw new Fail("Unclosed block"); this.statement(); } this.next(); }
  parenExpr() { this.expect("("); this.expression(); this.expect(")"); }

  varDecl(withSemi: boolean) {
    this.next();
    for (;;) {
      this.bindingTarget();
      if (this.is("!")) { const b = this.next(); this.cut(b.s, b.e); }
      this.typeAnnotation();
      if (this.eat("=")) this.assign();
      if (!this.eat(",")) break;
    }
    if (withSemi) this.semi();
  }

  forStmt() {
    this.next();
    if (this.isName("await")) this.next();
    this.expect("(");
    const saved = this.noIn;
    this.noIn = true;
    if (this.is(";")) { /* empty init */ }
    else if (this.isName("const") || this.isName("var") || (this.isName("let") && (this.peek().k === "name" || this.peek().v === "[" || this.peek().v === "{"))) this.varDecl(false);
    else this.expression();
    this.noIn = saved;
    if (this.isName("of") || this.isName("in")) { this.next(); this.assign(); this.expect(")"); this.statement(); return; }
    this.expect(";");
    if (!this.is(";")) this.expression();
    this.expect(";");
    if (!this.is(")")) this.expression();
    this.expect(")");
    this.statement();
  }

  switchStmt() {
    this.next(); this.parenExpr(); this.expect("{");
    while (!this.eat("}")) {
      if (this.eat("case")) { this.expression(); this.expect(":"); }
      else if (this.eat("default")) this.expect(":");
      else if (this.cur().k === "eof") throw new Fail("Unclosed switch");
      else this.statement();
    }
  }

  tryStmt() {
    this.next(); this.block();
    if (this.eat("catch")) {
      if (this.eat("(")) { this.bindingTarget(); this.typeAnnotation(); this.expect(")"); }
      this.block();
    }
    if (this.eat("finally")) this.block();
  }

  importDecl() {
    const start = this.next().s;
    if (this.isName("type") && !(this.peek().k === "punc" && (this.peek().v === "," || this.peek().v === "=")) && !(this.peek().k === "name" && this.peek().v === "from")) {
      this.skipToModuleEnd(); this.cutStatement(start, this.lastEnd); return;
    }
    if (this.cur().k === "str") { this.next(); this.importAttributes(); this.semi(); return; }
    let values = 0;
    if (this.cur().k === "name" && !(this.isName("from") && this.peek().k === "str")) {
      this.next(); values++;
      if (this.is("=")) this.fail("import = require() isn't supported in the JavaScript export");
      this.eat(",");
    }
    if (this.eat("*")) { this.expect("as"); this.next(); values++; }
    if (this.is("{")) values += this.specifiers();
    this.expect("from");
    if (this.cur().k !== "str") throw new Fail("Expected a module name");
    this.next();
    this.importAttributes();
    this.semi();
    if (!values) this.cutStatement(start, this.lastEnd);
  }

  importAttributes() { if ((this.isName("with") || this.isName("assert")) && !this.cur().nl) { this.next(); this.skipBalanced(); } }

  /** `{ a, type B, c as d }`: cuts the type-only ones; returns how many real ones are left. */
  specifiers(): number {
    this.expect("{");
    let left = 0, trailing = -1;
    const list: { s: number; e: number; type: boolean }[] = [];
    while (!this.is("}")) {
      const s = this.cur().s;
      let type = false;
      if (this.isName("type")) {
        const n = this.peek();
        if ((n.k === "name" && (n.v !== "as" || this.peek(2).v === "as")) || n.k === "str") { type = true; this.next(); }
      }
      this.next(); // name or "string"
      if (this.eat("as")) this.next();
      list.push({ s, e: this.lastEnd, type });
      if (!this.eat(",")) break;
      trailing = this.lastEnd;
    }
    if (!list.length || trailing < list[list.length - 1]!.e) trailing = -1;
    this.expect("}");
    list.forEach((sp, i) => {
      if (!sp.type) { left++; return; }
      // Cut the specifier and its comma (the one after, or before for the last).
      const after = list[i + 1];
      if (after) this.cut(sp.s, after.s);
      else if (trailing > 0) this.cut(sp.s, trailing);
      else if (i > 0) this.cut(list[i - 1]!.e, sp.e);
      else this.cut(sp.s, sp.e);
    });
    return left;
  }

  skipToModuleEnd() {
    while (!this.isName("from") || this.peek().k !== "str") {
      if (this.cur().k === "eof") throw new Fail("Unfinished import");
      if (this.is("{")) this.skipBalanced(); else this.next();
    }
    this.next(); this.next(); this.importAttributes(); this.semi();
  }

  exportDecl() {
    const start = this.next().s;
    const t = this.cur();
    if (t.k === "name") {
      const n2 = this.peek();
      if (t.v === "type" && n2.k === "punc" && (n2.v === "{" || n2.v === "*")) { this.skipToModuleEndOrSemi(); this.cutStatement(start, this.lastEnd); return; }
      if (t.v === "type" && n2.k === "name") { this.typeAlias(start, true); return; }
      if (t.v === "interface") { this.interfaceDecl(start, true); return; }
      if (t.v === "declare") { this.declareStmt(start, true); return; }
      if (t.v === "enum" || (t.v === "const" && n2.v === "enum")) this.fail("Enums aren't supported in the JavaScript export");
      if (t.v === "namespace" || t.v === "module") this.fail("Namespaces aren't supported in the JavaScript export");
      if (t.v === "as") this.fail("export as namespace isn't supported in the JavaScript export");
      if (t.v === "default") {
        this.next();
        const d = this.cur();
        if (d.k === "name" && d.v === "interface") { this.interfaceDecl(start, true); return; }
        if (d.k === "name" && d.v === "function") { this.fnDecl(start); return; }
        if (d.k === "name" && d.v === "async" && this.peek().v === "function") { this.next(); this.fnDecl(start); return; }
        if (d.k === "name" && d.v === "class") { this.next(); this.classBody(); return; }
        if (d.k === "name" && d.v === "abstract" && this.peek().v === "class") { this.cut(d.s, this.peek().s); this.next(); this.next(); this.classBody(); return; }
        this.assign(); this.semi(); return;
      }
      if (t.v === "function") { this.fnDecl(start); return; }
      if (t.v === "async" && n2.v === "function") { this.next(); this.fnDecl(start); return; }
      if (t.v === "abstract" && n2.v === "class") { this.cut(t.s, n2.s); this.next(); this.next(); this.classBody(); return; }
      this.statement();
      return;
    }
    if (t.k === "punc" && t.v === "=") this.fail("export = isn't supported in the JavaScript export");
    if (this.eat("*")) { if (this.eat("as")) this.next(); this.expect("from"); this.next(); this.importAttributes(); this.semi(); return; }
    if (this.is("{")) {
      const left = this.specifiers();
      if (this.eat("from")) { this.next(); this.importAttributes(); }
      this.semi();
      if (!left) this.cutStatement(start, this.lastEnd);
      return;
    }
    throw new Fail("Unknown export");
  }

  skipToModuleEndOrSemi() {
    while (!this.is(";") && this.cur().k !== "eof") { if (this.is("{")) this.skipBalanced(); else { const t = this.next(); if (t.k === "str") break; } }
    this.importAttributes(); this.semi();
  }

  typeAlias(start: number, exported = false) {
    if (exported) this.next(); // "type"
    else this.next();
    this.next(); // name
    if (this.is("<")) this.typeParams();
    this.expect("=");
    this.type();
    this.semi();
    this.cutStatement(start, this.lastEnd);
  }

  interfaceDecl(start: number, exported = false) {
    if (exported) { /* at "interface" */ }
    this.next(); this.next();
    if (this.is("<")) this.typeParams();
    if (this.eat("extends")) { do this.type(); while (this.eat(",")); }
    this.skipBalanced();
    this.cutStatement(start, this.lastEnd);
  }

  declareStmt(start: number, exported = false) {
    this.next(); // declare
    if (exported) { /* fine */ }
    // declare const / function / class / module / global / namespace / enum / type / interface
    let depth = 0;
    for (;;) {
      const t = this.cur();
      if (t.k === "eof") break;
      if (t.k === "punc" && t.v === "{") { this.skipBalanced(); if (depth === 0) break; continue; }
      if (t.k === "punc" && t.v === ";") { this.next(); break; }
      if (t.nl && this.lastEnd > start + 8 && depth === 0 && !(t.k === "punc" && ["|", "&", ".", ",", "=", "(", ":"].includes(t.v))) { const prev = this.src.slice(this.lastEnd - 1, this.lastEnd); if (!["=", ",", "|", "&", ":", "(", "<"].includes(prev)) break; }
      if (t.k === "punc" && t.v === "(") depth++;
      if (t.k === "punc" && t.v === ")") depth--;
      this.next();
    }
    this.cutStatement(start, this.lastEnd);
  }

  fnDecl(stmtStart: number) {
    this.expect("function");
    this.eat("*");
    if (this.cur().k === "name" && !this.is("(")) this.next();
    this.signature(false);
    if (this.is("{")) { this.block(); return; }
    // An overload: a signature with no body.
    this.semi();
    this.cutStatement(stmtStart, this.lastEnd);
  }

  /** <T>(params): ret: the type parts cut. */
  signature(ctor: boolean) {
    if (this.is("<")) this.typeParams();
    this.params(ctor);
    this.returnType();
  }

  params(ctor = false) {
    this.expect("(");
    let first = true;
    while (!this.is(")")) {
      const s = this.cur().s;
      if (first && this.isName("this") && this.peek().v === ":") {
        this.next(); this.typeAnnotation();
        if (this.is(",")) { this.next(); this.cut(s, this.cur().s); } else this.cut(s, this.lastEnd);
        first = false; continue;
      }
      first = false;
      if (this.cur().k === "name" && MODIFIERS.has(this.cur().v)) {
        const n = this.peek();
        if (n.k === "name" || (n.k === "punc" && (n.v === "{" || n.v === "["))) this.fail(ctor ? "Constructor parameter properties aren't supported in the JavaScript export" : "Unexpected modifier");
      }
      if (this.eat("...")) { /* rest */ }
      this.bindingTarget();
      if (this.is("?")) { const q = this.next(); this.cut(q.s, q.e); }
      this.typeAnnotation();
      if (this.eat("=")) this.assign();
      if (!this.eat(",")) break;
    }
    this.expect(")");
  }

  returnType() {
    if (!this.is(":")) return;
    const s = this.next().s;
    this.typeOrPredicate();
    this.cut(s, this.lastEnd);
  }

  typeAnnotation() {
    if (!this.is(":")) return;
    const s = this.next().s;
    this.type();
    this.cut(s, this.lastEnd);
  }

  bindingTarget() {
    const t = this.cur();
    if (t.k === "name") { this.next(); return; }
    if (this.is("[")) {
      this.next();
      while (!this.is("]")) {
        if (this.is(",")) { this.next(); continue; }
        this.eat("...");
        this.bindingTarget();
        if (this.eat("=")) this.assign();
        if (!this.eat(",")) break;
      }
      this.expect("]"); return;
    }
    if (this.is("{")) {
      this.next();
      while (!this.is("}")) {
        if (this.eat("...")) { this.bindingTarget(); }
        else {
          if (this.eat("[")) { this.assign(); this.expect("]"); } else this.next();
          if (this.eat(":")) this.bindingTarget();
          if (this.eat("=")) this.assign();
        }
        if (!this.eat(",")) break;
      }
      this.expect("}"); return;
    }
    throw new Fail("Expected a name");
  }

  classBody() {
    if (this.cur().k === "name" && !this.is("extends") && !this.is("implements") && !this.is("{")) this.next();
    if (this.is("<")) this.typeParams();
    if (this.eat("extends")) {
      this.lhs(false);
      if (this.is("<")) { const s = this.cur().s; this.typeArgs(); this.cut(s, this.lastEnd); }
    }
    if (this.isName("implements")) {
      const s = this.lastEnd;
      this.next();
      do this.type(); while (this.eat(","));
      this.cut(s, this.lastEnd);
    }
    this.expect("{");
    while (!this.eat("}")) {
      if (this.eat(";")) continue;
      if (this.cur().k === "eof") throw new Fail("Unclosed class");
      this.classMember();
    }
  }

  classMember() {
    const start = this.cur().s;
    if (this.is("@")) this.fail("Decorators aren't supported in the JavaScript export");
    // Index signature: [key: string]: T;
    if (this.is("[") && this.peek().k === "name" && this.peek(2).v === ":") { this.skipBalanced(); this.typeAnnotation(); this.semi(); this.cutStatement(start, this.lastEnd); return; }
    let abstract = false, declare = false;
    for (;;) {
      const t = this.cur();
      const n = this.peek();
      const isKeyNext = !(n.k === "punc" && ["(", "=", ":", ";", "?", "!", "<", "}"].includes(n.v)) && !n.nl;
      if (t.k === "name" && MODIFIERS.has(t.v) && isKeyNext) {
        if (t.v === "abstract") abstract = true;
        if (t.v === "declare") declare = true;
        this.next(); this.cut(t.s, this.cur().s); continue;
      }
      if (t.k === "name" && t.v === "static" && isKeyNext) { if (n.k === "punc" && n.v === "{") { this.next(); this.block(); return; } this.next(); continue; }
      break;
    }
    if (this.isName("async") && !this.peek().nl && !["(", "=", ":", ";"].includes(this.peek().v)) this.next();
    this.eat("*");
    if ((this.isName("get") || this.isName("set")) && !["(", "=", ":", ";", "<"].includes(this.peek().v)) this.next();
    const isCtor = this.isName("constructor");
    this.propertyKey();
    if (this.is("?") || this.is("!")) { const q = this.next(); this.cut(q.s, q.e); }
    if (this.is("(") || this.is("<")) {
      this.signature(isCtor);
      if (this.is("{")) { if (abstract) this.fail("Abstract methods with a body"); this.block(); return; }
      this.semi(); this.cutStatement(start, this.lastEnd); return; // overload or abstract method
    }
    this.typeAnnotation();
    if (this.eat("=")) this.assign();
    this.semi();
    if (abstract || declare) this.cutStatement(start, this.lastEnd);
  }

  propertyKey() {
    const t = this.cur();
    if (t.k === "name" || t.k === "str" || t.k === "num" || t.k === "priv") { this.next(); return; }
    if (this.eat("[")) { this.assign(); this.expect("]"); return; }
    throw new Fail("Expected a property name");
  }

  // ------------------------------------------------------------------ expressions
  expression() { this.assign(); while (this.eat(",")) this.assign(); }

  assign(): void {
    if (this.tryArrow()) return;
    if (this.isName("yield") && !this.peek().nl && !(this.peek().k === "punc" && [")", "]", "}", ",", ";", ":"].includes(this.peek().v))) { this.next(); this.eat("*"); this.assign(); return; }
    this.conditional();
    const t = this.cur();
    if (t.k === "punc" && ASSIGN.has(t.v)) { this.next(); this.assign(); }
  }

  conditional() {
    this.binary(0);
    if (this.eat("?")) { const saved = this.noIn; this.noIn = false; this.assign(); this.noIn = saved; this.expect(":"); this.assign(); }
  }

  binary(min: number) {
    this.unary();
    for (;;) {
      const t = this.cur();
      if (t.k === "name" && (t.v === "as" || t.v === "satisfies") && !t.nl && 8 >= min) {
        const s = this.lastEnd;
        this.next();
        this.type();
        this.cut(s, this.lastEnd);
        continue;
      }
      const prec = (t.k === "punc" || (t.k === "name" && (t.v === "instanceof" || (t.v === "in" && !this.noIn)))) ? BIN[t.v] : undefined;
      if (prec === undefined || prec < min) return;
      this.next();
      this.binary(t.v === "**" ? prec : prec + 1);
    }
  }

  unary() {
    const t = this.cur();
    if (t.k === "punc" && ["!", "~", "+", "-", "++", "--"].includes(t.v)) { this.next(); this.unary(); return; }
    if (t.k === "name" && ["typeof", "void", "delete"].includes(t.v)) { this.next(); this.unary(); return; }
    if (t.k === "name" && t.v === "await" && !this.isEndOfOperand(this.peek())) { this.next(); this.unary(); return; }
    if (t.k === "punc" && t.v === "<" && !this.jsx) this.fail("<Type>value casts aren't supported in the JavaScript export: use `as`");
    this.lhs(false);
    const p = this.cur();
    if (p.k === "punc" && (p.v === "++" || p.v === "--") && !p.nl) this.next();
  }

  isEndOfOperand(t: Tok) { return t.k === "eof" || (t.k === "punc" && [")", "]", "}", ",", ";", ":", "=", "?"].includes(t.v)) || t.nl; }

  /** Primary + member access, calls, type arguments, non-null. */
  lhs(noCall: boolean) {
    this.primary();
    for (;;) {
      const t = this.cur();
      if (t.k === "punc") {
        if (t.v === ".") { this.next(); this.next(); continue; }
        if (t.v === "?.") {
          this.next();
          if (this.is("(")) { if (noCall) throw new Fail("call"); this.args(); }
          else if (this.is("[")) { this.next(); this.expression(); this.expect("]"); }
          else if (this.is("<")) { const s = this.cur().s; this.typeArgs(); this.cut(s, this.lastEnd); this.args(); }
          else this.next();
          continue;
        }
        if (t.v === "[") { this.next(); const saved = this.noIn; this.noIn = false; this.expression(); this.noIn = saved; this.expect("]"); continue; }
        if (t.v === "(" && !noCall) { this.args(); continue; }
        if (t.v === "!" && !t.nl) { this.next(); this.cut(t.s, t.e); continue; }
        if (t.v === "<" && !t.nl) {
          const done = this.attempt(() => {
            const s = this.cur().s;
            this.typeArgs();
            const n = this.cur();
            if (!((n.k === "punc" && (n.v === "(" || n.v === ")" || n.v === "," || n.v === ";" || n.v === "." || n.v === "?.")) || n.k === "tmpl" || n.nl || n.k === "eof")) throw new Fail("not type args");
            if (n.k === "punc" && n.v === "(" && noCall) throw new Fail("no calls here");
            this.cut(s, this.lastEnd);
            return true;
          });
          if (done) continue;
          return;
        }
      }
      if (t.k === "tmpl") { this.template(false); continue; }
      return;
    }
  }

  args() {
    this.expect("(");
    const saved = this.noIn; this.noIn = false;
    while (!this.is(")")) { this.eat("..."); this.assign(); if (!this.eat(",")) break; }
    this.noIn = saved;
    this.expect(")");
  }

  primary() {
    const t = this.cur();
    switch (t.k) {
      case "num": case "str": case "priv": this.next(); return;
      case "tmpl": this.template(false); return;
      case "eof": throw new Fail("Unexpected end");
      case "name":
        switch (t.v) {
          case "function": this.next(); this.eat("*"); if (this.cur().k === "name" && !this.is("(")) this.next(); this.signature(false); this.block(); return;
          case "async": if (this.peek().v === "function" && !this.peek().nl) { this.next(); this.primary(); return; } break;
          case "class": this.next(); this.classBody(); return;
          case "new": {
            this.next();
            if (this.eat(".")) { this.next(); return; }
            this.lhs(true);
            if (this.is("<")) { const s = this.cur().s; this.typeArgs(); this.cut(s, this.lastEnd); }
            if (this.is("(")) this.args();
            return;
          }
          case "import": this.next(); if (this.eat(".")) { this.next(); return; } this.args(); return;
        }
        this.next(); return;
      case "punc":
        switch (t.v) {
          case "(": { this.next(); const saved = this.noIn; this.noIn = false; this.expression(); this.noIn = saved; this.expect(")"); return; }
          case "[": {
            this.next();
            const saved = this.noIn; this.noIn = false;
            while (!this.is("]")) { if (this.eat(",")) continue; this.eat("..."); this.assign(); if (!this.eat(",")) break; }
            this.noIn = saved;
            this.expect("]"); return;
          }
          case "{": return this.objectLiteral();
          case "/": case "/=": this.regex(t.s); return;
          case "<": if (this.jsx) { this.jsxElement(); return; } break;
        }
    }
    throw new Fail(`Unexpected ${t.v}`);
  }

  objectLiteral() {
    this.expect("{");
    const saved = this.noIn; this.noIn = false;
    while (!this.is("}")) {
      if (this.eat("...")) { this.assign(); }
      else {
        let method = false;
        if (this.isName("async") && !this.peek().nl && !["(", ":", ",", "}", "=", "<"].includes(this.peek().v)) { this.next(); method = true; }
        if (this.eat("*")) method = true;
        if ((this.isName("get") || this.isName("set")) && !["(", ":", ",", "}", "=", "<"].includes(this.peek().v)) { this.next(); method = true; }
        this.propertyKey();
        if (this.is("(") || this.is("<")) { this.signature(false); this.block(); }
        else if (method) throw new Fail("Expected a method");
        else if (this.eat(":")) this.assign();
        else if (this.eat("=")) this.assign(); // shorthand default (destructuring)
      }
      if (!this.eat(",")) break;
    }
    this.noIn = saved;
    this.expect("}");
  }

  regex(start: number) {
    const s = this.src;
    let j = start + 1, cls = false;
    while (j < s.length) {
      const c = s[j];
      if (c === "\\") { j += 2; continue; }
      if (c === "\n") throw new StripError("Unclosed regular expression", this.lineAt(start));
      if (cls) { if (c === "]") cls = false; }
      else if (c === "[") cls = true;
      else if (c === "/") break;
      j++;
    }
    j++;
    while (isIdChar(s[j])) j++;
    this.pos = j; this.lastEnd = j;
  }

  /** A template literal (expressions inside are code, or types when `types`). */
  template(types: boolean) {
    let t = this.next();
    while (t.v.endsWith("${") && !this.closedTemplate(t)) {
      if (types) this.type(); else this.expression();
      const close = this.cur();
      if (!(close.k === "punc" && close.v === "}")) throw new Fail("Expected } in template");
      const e = this.templateChunk(close.s + 1);
      this.pos = e; this.lastEnd = e;
      t = { k: "tmpl", v: this.src.slice(close.s, e), s: close.s, e, nl: false };
    }
  }
  closedTemplate(t: Tok) { return t.v.length >= 2 && t.v.endsWith("`") && !t.v.endsWith("${"); }

  /** `(a: T, b?) : R => …`, `x => …`, `async (…) => …`, `<T,>(…) => …`: true if it was one (cuts made). */
  tryArrow(): boolean {
    const t = this.cur();
    const n = this.peek();
    if (t.k === "name" && n.k === "punc" && n.v === "=>" && !n.nl && !["this", "true", "false", "null"].includes(t.v)) { this.next(); this.next(); this.arrowBody(); return true; }
    if (t.k === "name" && t.v === "async" && !n.nl) {
      if (n.k === "name" && this.peek(2).v === "=>") { this.next(); this.next(); this.next(); this.arrowBody(); return true; }
      if (n.k === "punc" && (n.v === "(" || n.v === "<")) {
        const ok = this.attempt(() => { this.next(); this.arrowHead(); return true; });
        if (ok) { this.arrowBody(); return true; }
        return false;
      }
    }
    if (t.k === "punc" && (t.v === "(" || (t.v === "<" && (!this.jsx || (n.k === "name" && (this.peek(2).v === "," || this.peek(2).v === "extends")))))) {
      const ok = this.attempt(() => { this.arrowHead(); return true; });
      if (ok) { this.arrowBody(); return true; }
    }
    return false;
  }

  arrowHead() {
    if (this.is("<")) this.typeParams();
    this.params();
    this.returnType();
    const a = this.cur();
    if (!(a.k === "punc" && a.v === "=>" && !a.nl)) throw new Fail("not an arrow");
    this.next();
  }

  arrowBody() {
    if (this.is("{")) { this.block(); return; }
    const saved = this.noIn; this.assign(); this.noIn = saved;
  }

  // ------------------------------------------------------------------ JSX
  jsxName(): string {
    const s = this.src;
    let [i] = this.trivia(this.pos);
    const start = i;
    while (i < s.length && (isIdChar(s[i]) || s[i] === "-" || s[i] === ":" || s[i] === ".")) i++;
    this.pos = i; this.lastEnd = i;
    return s.slice(start, i);
  }
  jsxPeek(): string { const [i] = this.trivia(this.pos); return this.src[i] ?? ""; }
  jsxEat(c: string) { const [i] = this.trivia(this.pos); if (this.src.startsWith(c, i)) { this.pos = i + c.length; this.lastEnd = this.pos; return true; } return false; }

  jsxElement() {
    // at "<"
    const lt = this.cur();
    this.pos = lt.s + 1;
    if (this.jsxEat(">")) { this.jsxChildren(""); return; } // fragment
    const name = this.jsxName();
    if (!name) throw new Fail("JSX name");
    if (this.jsxPeek() === "<") { const s = this.trivia(this.pos)[0]; this.pos = s; this.cache = null; this.typeArgs(); this.cut(s, this.lastEnd); }
    for (;;) {
      const c = this.jsxPeek();
      if (c === "/") { if (!this.jsxEat("/>")) throw new Fail("JSX />"); return; }
      if (c === ">") { this.jsxEat(">"); this.jsxChildren(name); return; }
      if (c === "{") { this.jsxEat("{"); this.cache = null; this.expect("..."); this.assign(); this.expectRawBrace(); continue; }
      const attr = this.jsxName();
      if (!attr) throw new Fail("JSX attribute");
      if (this.jsxEat("=")) {
        const q = this.jsxPeek();
        if (q === '"' || q === "'") { const [i] = this.trivia(this.pos); const e = this.src.indexOf(q, i + 1); if (e < 0) throw new Fail("JSX string"); this.pos = e + 1; this.lastEnd = this.pos; }
        else if (q === "{") { this.jsxEat("{"); this.cache = null; this.assign(); this.expectRawBrace(); }
        else if (q === "<") { const [i] = this.trivia(this.pos); this.pos = i; this.cache = null; this.jsxElement(); }
        else throw new Fail("JSX attribute value");
      }
    }
  }

  expectRawBrace() { const t = this.cur(); if (!(t.k === "punc" && t.v === "}")) throw new Fail("Expected }"); this.pos = t.e; this.lastEnd = t.e; }

  jsxChildren(name: string) {
    const s = this.src;
    for (;;) {
      let i = this.pos;
      while (i < s.length && s[i] !== "<" && s[i] !== "{") i++;
      if (i >= s.length) throw new Fail("Unclosed JSX");
      this.pos = i; this.cache = null;
      if (s[i] === "{") {
        this.pos = i + 1;
        const [j] = this.trivia(this.pos);
        if (s[j] === "}") { this.pos = j + 1; this.lastEnd = this.pos; continue; }
        this.eat("...");
        this.expression();
        this.expectRawBrace();
        continue;
      }
      // "<": closing tag or child element
      const [j] = this.trivia(i + 1);
      if (s[j] === "/") {
        this.pos = j + 1;
        const closing = this.jsxName();
        if (closing !== name) throw new Fail(`JSX </${name}> expected`);
        if (!this.jsxEat(">")) throw new Fail("JSX >");
        this.cache = null;
        return;
      }
      this.pos = i; this.cache = null;
      this.jsxElement();
    }
  }

  // ------------------------------------------------------------------ types
  typeParams() {
    const s = this.cur().s;
    this.expect("<");
    while (!this.atGt()) {
      if (this.isName("const") || this.isName("in") || this.isName("out")) { if (this.peek().k === "name") this.next(); }
      this.next();
      if (this.eat("extends")) this.type();
      if (this.eat("=")) this.type();
      if (!this.eat(",")) break;
    }
    this.eatGt();
    this.cut(s, this.lastEnd);
  }

  typeArgs() {
    this.expect("<");
    while (!this.atGt()) { this.type(); if (!this.eat(",")) break; }
    this.eatGt();
  }

  atGt() { const t = this.cur(); return t.k === "punc" && t.v.startsWith(">"); }
  eatGt() {
    const t = this.cur();
    if (!(t.k === "punc" && t.v.startsWith(">"))) throw new Fail("Expected >");
    this.pos = t.s + 1; this.lastEnd = t.s + 1;
  }

  typeOrPredicate() {
    if (this.isName("asserts") && this.peek().k === "name" && !this.peek().nl) {
      this.next(); this.next();
      if (this.eat("is")) this.type();
      return;
    }
    if (this.cur().k === "name" && this.peek().k === "name" && this.peek().v === "is" && !this.peek().nl) { this.next(); this.next(); this.type(); return; }
    this.type();
  }

  type(): void {
    // Function + constructor types
    if (this.is("<")) { this.typeParams(); this.params(); this.expect("=>"); this.typeOrPredicate(); return; }
    if (this.isName("new") || (this.isName("abstract") && this.peek().v === "new")) { if (this.isName("abstract")) this.next(); this.next(); if (this.is("<")) this.typeParams(); this.params(); this.expect("=>"); this.type(); return; }
    if (this.is("(")) {
      const fn = this.attempt(() => { this.params(); if (!this.is("=>")) throw new Fail("no"); this.next(); this.typeOrPredicate(); return true; });
      if (fn) return;
    }
    this.unionType();
    if (this.isName("extends") && !this.cur().nl) {
      this.next(); this.unionType();
      this.expect("?"); this.type(); this.expect(":"); this.type();
    }
  }

  unionType() { this.eat("|"); this.intersectionType(); while (this.eat("|")) this.intersectionType(); }
  intersectionType() { this.eat("&"); this.operatorType(); while (this.eat("&")) this.operatorType(); }

  operatorType() {
    if ((this.isName("keyof") || this.isName("unique") || this.isName("readonly")) && this.peek().k !== "punc" || (this.isName("readonly") && this.peek().v === "[")) { this.next(); this.operatorType(); return; }
    if (this.isName("infer") && this.peek().k === "name") { this.next(); this.next(); if (this.isName("extends") && !this.cur().nl) { const m = this.save(); this.next(); try { this.unionType(); if (this.is("?")) this.restore(m); } catch { this.restore(m); } } return; }
    this.primaryType();
    for (;;) {
      const t = this.cur();
      if (t.k === "punc" && t.v === "[" && !t.nl) { this.next(); if (!this.eat("]")) { this.type(); this.expect("]"); } continue; }
      return;
    }
  }

  primaryType() {
    const t = this.cur();
    if (t.k === "punc") {
      if (t.v === "(") { this.next(); this.type(); this.expect(")"); return; }
      if (t.v === "{" || t.v === "[") { this.skipBalanced(); return; }
      if (t.v === "-") { this.next(); this.next(); return; }
      throw new Fail(`Unexpected ${t.v} in a type`);
    }
    if (t.k === "str" || t.k === "num") { this.next(); return; }
    if (t.k === "tmpl") { this.template(true); return; }
    if (t.k !== "name") throw new Fail("Expected a type");
    if (t.v === "typeof") {
      this.next();
      if (this.isName("import")) { this.next(); this.expect("("); this.next(); this.expect(")"); }
      else this.next();
      while (this.is(".")) { this.next(); this.next(); }
      if (this.is("<") && !this.cur().nl) this.typeArgs();
      return;
    }
    if (t.v === "import") { this.next(); this.expect("("); this.next(); this.expect(")"); }
    else this.next();
    while (this.is(".")) { this.next(); this.next(); }
    if (this.is("<") && !this.cur().nl) this.typeArgs();
  }

  /** Skips a balanced (), [] or {} group (strings, templates, comments respected). */
  skipBalanced() {
    const open = this.cur();
    if (!(open.k === "punc" && ["(", "[", "{"].includes(open.v))) throw new Fail("Expected a bracket");
    let depth = 0;
    for (;;) {
      const t = this.cur();
      if (t.k === "eof") throw new Fail("Unclosed bracket");
      if (t.k === "tmpl") { this.template(true); continue; }
      this.next();
      if (t.k === "punc") {
        if (t.v === "(" || t.v === "[" || t.v === "{" || t.v === "${") depth++;
        else if (t.v === ")" || t.v === "]" || t.v === "}") { depth--; if (depth === 0) return; }
      }
    }
  }

  // ------------------------------------------------------------------ output
  output(): string {
    const cuts = [...this.cuts].sort((a, b) => a[0] - b[0] || b[1] - a[1]);
    let out = "", last = 0;
    for (const [s, e] of cuts) {
      if (e <= last) continue;
      const from = Math.max(s, last);
      out += this.src.slice(last, from);
      if (isIdChar(out[out.length - 1]) && isIdChar(this.src[e])) out += " ";
      last = e;
    }
    return out + this.src.slice(last);
  }
}
