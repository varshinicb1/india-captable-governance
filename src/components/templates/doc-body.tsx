import { Fragment, type ReactNode } from "react";

const SIGN = /^\[\[sign:([^|\]]*)\|?([^\]]*)\]\]$/;

/** Inline **bold** spans. */
function inline(text: string, keyBase: string): ReactNode[] {
  const out: ReactNode[] = [];
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  parts.forEach((p, i) => {
    if (p.startsWith("**") && p.endsWith("**") && p.length > 4) {
      out.push(<strong key={`${keyBase}-${i}`} className="font-semibold text-[#11161b]">{p.slice(2, -2)}</strong>);
    } else if (p) {
      out.push(<Fragment key={`${keyBase}-${i}`}>{p}</Fragment>);
    }
  });
  return out;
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
          {signatureFor(m[1]!.trim(), m[2]!.trim())}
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
      if (!m) return line.replace(/\*\*([^*]+)\*\*/g, "$1");
      return `For and on behalf of ${companyName}\n\n\n______________________________\n${m[1]!.trim()}\n${m[2]!.trim()}`;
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
        return `<p style="margin-top:28px">For and on behalf of ${esc(opts.companyName)}</p><p style="margin-top:42px">______________________________<br>${esc(m[1]!.trim())}<br>${esc(m[2]!.trim())}</p>`;
      }
      const html = esc(line).replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>");
      return html ? `<p>${html}</p>` : "";
    })
    .join("\n");
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(opts.title)}</title><style>
body{font-family:Georgia,'Times New Roman',serif;margin:48px;color:#14191e;font-size:11.5pt;line-height:1.55}
h1{font-size:16pt;margin:0;color:${opts.accent}}p.meta{font-size:9pt;color:#555;border-bottom:2px solid ${opts.accent};padding-bottom:8px;margin-bottom:22px}
p{margin:0 0 8px}</style></head><body><h1>${esc(opts.companyName)}</h1><p class="meta">${esc(opts.headerLine)}</p>${body}</body></html>`;
}
