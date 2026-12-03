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
  lines.forEach((line, i) => {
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
  flush("end");
  return chunks;
}

/** Plain-text version for copying, Word export and full-text search. */
export function docToPlainText(text: string, companyName: string): string {
  return text
    .split("\n")
    .map((line) => {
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
  const body = opts.text
    .split("\n")
    .map((line) => {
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
