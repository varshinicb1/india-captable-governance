import { Fragment, type ReactNode } from "react";

const SIGN = /^\[\[sign:(.*?)(?:\|(.*))?\]\]$/;
const BLANK = /\[\[blank:([^\]]*)\]\]/g;
const FILL_LINE = "____________";

/** Text with blanks removed, for names inside a signature block. */
function stripBlanks(s: string): string {
  return s.replace(BLANK, "").trim();
}

/** Inline **bold** spans and highlighted [[blank:Label]] gaps. */
function inline(text: string, keyBase: string): ReactNode[] {
  const out: ReactNode[] = [];
  const parts = text.split(/(\*\*[^*]+\*\*|\[\[blank:[^\]]*\]\])/g);
  parts.forEach((p, i) => {
    const key = `${keyBase}-${i}`;
    if (p.startsWith("**") && p.endsWith("**") && p.length > 4) {
      out.push(<strong key={key} className="font-semibold text-[#11161b]">{inline(p.slice(2, -2), key)}</strong>);
    } else if (p.startsWith("[[blank:")) {
      out.push(
        <mark key={key} data-blank className="rounded-[3px] bg-amber-100 px-1 text-[#8a5300] print:bg-transparent print:text-inherit">
          <span className="print:hidden">{p.slice(8, -2)}</span>
          <span className="hidden print:inline">{FILL_LINE}</span>
        </mark>,
      );
    } else if (p) {
      out.push(<Fragment key={key}>{p}</Fragment>);
    }
  });
  return out;
}

const TABLE_ROW = /^\s*\|.*\|\s*$/;
const TABLE_RULE = /^\s*\|(\s*:?-{3,}:?\s*\|)+\s*$/;

function cells(row: string): string[] {
  return row.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
}

/** Parse a block of pipe-table lines: header row, optional rule row (which sets right alignment with ---:), body rows. */
export function parseTable(lines: string[]): { head: string[] | null; align: Array<"left" | "right">; rows: string[][] } {
  const ruleAt = lines.findIndex((l) => TABLE_RULE.test(l));
  const align = ruleAt >= 0 ? cells(lines[ruleAt]!).map((c) => (c.endsWith(":") ? "right" : "left") as "left" | "right") : [];
  const head = ruleAt === 1 ? cells(lines[0]!) : null;
  const rows = lines.filter((_, i) => i !== ruleAt && !(head && i === 0)).map(cells);
  return { head, align, rows };
}

function DocTable({ lines, keyBase }: { lines: string[]; keyBase: string }) {
  const { head, align, rows } = parseTable(lines);
  const cls = (i: number) => `border border-[#c9ced3] px-2 py-1 align-top ${align[i] === "right" ? "text-right tabular-nums" : "text-left"}`;
  return (
    <div className="my-2 max-w-full overflow-x-auto break-inside-avoid print:overflow-visible">
      <table className="w-full min-w-[22rem] border-collapse text-[0.92em] leading-snug whitespace-normal">
      {head && (
        <thead>
          <tr className="bg-[#f2f4f5]">
            {head.map((c, i) => (
              <th key={i} scope="col" className={`${cls(i)} font-semibold text-[#11161b]`}>
                {inline(c, `${keyBase}-h${i}`)}
              </th>
            ))}
          </tr>
        </thead>
      )}
      <tbody>
        {rows.map((r, ri) => (
          <tr key={ri}>
            {r.map((c, i) => (
              <td key={i} className={cls(i)}>
                {inline(c, `${keyBase}-${ri}-${i}`)}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
    </div>
  );
}

/** Number of gaps still to fill in a rendered document. */
export function countBlanks(text: string): number {
  return (text.match(BLANK) ?? []).length;
}

/**
 * Render a generated document: **bold** text, and [[sign:Name|Title]] lines replaced by the
 * company's saved signature (and seal) via the letterhead sheet.
 */
export function renderDocBody(text: string, signatureFor: (name: string, title: string) => ReactNode): ReactNode {
  const lines = text.split("\n");
  const chunks: ReactNode[] = [];
  let buf: string[] = [];
  const flush = (key: string) => {
    if (!buf.length) return;
    const joined = buf.join("\n");
    chunks.push(<span key={key}>{inline(joined, key)}</span>);
    buf = [];
  };
  let table: string[] = [];
  const flushTable = (key: string) => {
    if (!table.length) return;
    chunks.push(<DocTable key={key} lines={table} keyBase={key} />);
    table = [];
  };
  lines.forEach((line, i) => {
    if (TABLE_ROW.test(line)) {
      if (!table.length) flush(`t${i}`);
      table.push(line);
      return;
    }
    flushTable(`tb${i}`);
    const m = SIGN.exec(line.trim());
    if (m) {
      flush(`t${i}`);
      chunks.push(
        <div key={`s${i}`} className="whitespace-normal break-inside-avoid">
          {signatureFor(stripBlanks(m[1] ?? ""), stripBlanks(m[2] ?? ""))}
        </div>,
      );
    } else {
      buf.push(line);
    }
  });
  flushTable("tb-end");
  flush("end");
  return chunks;
}

/** Plain-text version for copying, Word export and full-text search. */
export function docToPlainText(text: string, companyName: string): string {
  return text
    .split("\n")
    .filter((line) => !TABLE_RULE.test(line))
    .map((line) => {
      if (TABLE_ROW.test(line)) return cells(line).map((c) => c.replace(/\*\*([^*]+)\*\*/g, "$1").replace(BLANK, FILL_LINE)).filter(Boolean).join("  |  ");
      const m = SIGN.exec(line.trim());
      if (!m) return line.replace(/\*\*([^*]+)\*\*/g, "$1").replace(BLANK, FILL_LINE);
      const name = stripBlanks(m[1] ?? "") || "Authorised signatory";
      return `For and on behalf of ${companyName}\n\n\n______________________________\n${name}\n${stripBlanks(m[2] ?? "")}`;
    })
    .join("\n");
}

/** HTML for a Word-compatible .doc download. */
export function docToWordHtml(opts: {
  title: string;
  text: string;
  companyName: string;
  headerLine: string;
  accent: string;
}): string {
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const fmt = (t: string) => esc(t.replace(BLANK, FILL_LINE)).replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>");
  // Group pipe tables into real Word tables.
  const blocks: string[] = [];
  const src = opts.text.split("\n");
  for (let i = 0; i < src.length; i++) {
    if (TABLE_ROW.test(src[i]!)) {
      const tbl: string[] = [];
      while (i < src.length && TABLE_ROW.test(src[i]!)) tbl.push(src[i++]!);
      i--;
      const { head, align, rows } = parseTable(tbl);
      const td = (c: string, j: number, tag: "td" | "th") =>
        `<${tag} style="border:1px solid #999;padding:3px 6px;text-align:${align[j] === "right" ? "right" : "left"}">${fmt(c)}</${tag}>`;
      blocks.push(
        `<table style="border-collapse:collapse;width:100%;margin:6px 0;font-size:10.5pt">${head ? `<tr>${head.map((c, j) => td(c, j, "th")).join("")}</tr>` : ""}${rows.map((r) => `<tr>${r.map((c, j) => td(c, j, "td")).join("")}</tr>`).join("")}</table>`,
      );
      continue;
    }
    blocks.push(src[i]!);
  }
  const body = blocks
    .map((line) => {
      if (line.startsWith("<table")) return line;
      const m = SIGN.exec(line.trim());
      if (m) {
        const name = stripBlanks(m[1] ?? "") || "Authorised signatory";
        return `<p style="margin-top:28px">For and on behalf of ${esc(opts.companyName)}</p><p style="margin-top:42px">______________________________<br>${esc(name)}<br>${esc(stripBlanks(m[2] ?? ""))}</p>`;
      }
      const html = esc(line.replace(BLANK, FILL_LINE)).replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>");
      return html ? `<p>${html}</p>` : "";
    })
    .join("\n");
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(opts.title)}</title><style>
body{font-family:Georgia,'Times New Roman',serif;margin:48px;color:#14191e;font-size:11.5pt;line-height:1.55}
h1{font-size:16pt;margin:0;color:${opts.accent}}p.meta{font-size:9pt;color:#555;border-bottom:2px solid ${opts.accent};padding-bottom:8px;margin-bottom:22px}
p{margin:0 0 8px}</style></head><body><h1>${esc(opts.companyName)}</h1><p class="meta">${esc(opts.headerLine)}</p>${body}</body></html>`;
}
