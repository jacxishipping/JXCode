import type { ReactNode } from "react";

/** Tiny Markdown renderer (headings, bold, italic, code, links, images, lists, quotes). No HTML passthrough. */

type Rest = { className?: string; id?: string } & { [attr: `data-${string}`]: string | undefined };
const cx = (...c: (string | false | undefined)[]) => c.filter(Boolean).join(" ");
const safe = (u: string) => (/^(https?:|mailto:|tel:|\/|#)/i.test(u) ? u : "#");
const BLOCK = /^(#{1,4}\s|>|```|\s*[-*]\s+|\s*\d+[.)]\s+)/;

function inline(text: string, key: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(`[^`]+`)|(\*\*[^*]+\*\*)|(\*[^*\s][^*]*\*|_[^_\s][^_]*_)|(!\[[^\]]*\]\([^)\s]+\))|(\[[^\]]+\]\([^)\s]+\))/g;
  let last = 0;
  let i = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const tok = m[0];
    const k = `${key}.${i++}`;
    if (m[1]) out.push(<code key={k}>{tok.slice(1, -1)}</code>);
    else if (m[2]) out.push(<strong key={k}>{inline(tok.slice(2, -2), k)}</strong>);
    else if (m[3]) out.push(<em key={k}>{inline(tok.slice(1, -1), k)}</em>);
    else if (m[4]) {
      const im = /^!\[([^\]]*)\]\(([^)\s]+)\)$/.exec(tok);
      out.push(<img key={k} src={safe(im?.[2] ?? "")} alt={im?.[1] ?? ""} />);
    } else {
      const lm = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(tok);
      const href = safe(lm?.[2] ?? "");
      out.push(/^https?:/.test(href)
        ? <a key={k} href={href} target="_blank" rel="noreferrer">{inline(lm?.[1] ?? "", k)}</a>
        : <a key={k} href={href}>{inline(lm?.[1] ?? "", k)}</a>);
    }
    last = m.index + tok.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export function markdownBlocks(src: string): ReactNode[] {
  const rows = String(src ?? "").replace(/\r/g, "").split("\n");
  const out: ReactNode[] = [];
  let i = 0;
  let n = 0;
  while (i < rows.length) {
    const line = rows[i] ?? "";
    if (!line.trim()) { i++; continue; }
    const key = `b${n++}`;
    if (line.startsWith("```")) {
      const buf: string[] = [];
      i++;
      while (i < rows.length && !(rows[i] ?? "").startsWith("```")) buf.push(rows[i++] ?? "");
      i++;
      out.push(<pre key={key}><code>{buf.join("\n")}</code></pre>);
      continue;
    }
    const h = /^(#{1,4})\s+(.*)$/.exec(line);
    if (h) {
      const body = inline(h[2] ?? "", key);
      const lvl = (h[1] ?? "#").length;
      out.push(lvl === 1 ? <h1 key={key}>{body}</h1> : lvl === 2 ? <h2 key={key}>{body}</h2> : lvl === 3 ? <h3 key={key}>{body}</h3> : <h4 key={key}>{body}</h4>);
      i++;
      continue;
    }
    if (/^(-{3,}|\*{3,})$/.test(line.trim())) { out.push(<hr key={key} />); i++; continue; }
    if (line.startsWith(">")) {
      const buf: string[] = [];
      while (i < rows.length && (rows[i] ?? "").startsWith(">")) buf.push((rows[i++] ?? "").replace(/^>\s?/, ""));
      out.push(<blockquote key={key}>{inline(buf.join(" "), key)}</blockquote>);
      continue;
    }
    if (/^\s*[-*]\s+/.test(line) || /^\s*\d+[.)]\s+/.test(line)) {
      const ordered = /^\s*\d/.test(line);
      const pat = ordered ? /^\s*\d+[.)]\s+/ : /^\s*[-*]\s+/;
      const items: string[] = [];
      while (i < rows.length && pat.test(rows[i] ?? "")) items.push((rows[i++] ?? "").replace(pat, ""));
      const lis = items.map((x, j) => <li key={j}>{inline(x, `${key}.${j}`)}</li>);
      out.push(ordered ? <ol key={key}>{lis}</ol> : <ul key={key}>{lis}</ul>);
      continue;
    }
    const buf: string[] = [line];
    i++;
    while (i < rows.length && (rows[i] ?? "").trim() && !BLOCK.test(rows[i] ?? "") && !/^(-{3,}|\*{3,})$/.test((rows[i] ?? "").trim())) buf.push(rows[i++] ?? "");
    out.push(<p key={key}>{inline(buf.join(" "), key)}</p>);
  }
  return out;
}

export function Markdown({ source, className, ...rest }: { source: string } & Rest) {
  return <div className={cx("el-richtext", className)} {...rest}>{markdownBlocks(source)}</div>;
}
