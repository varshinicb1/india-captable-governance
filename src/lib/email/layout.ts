import { COMPANY, REGISTERED_OFFICE_ONE_LINE } from "@/lib/legal/company";

/**
 * Pure email rendering: the branded HTML layout and the matching plain-text version.
 * No I/O here, so every template is unit tested.
 *
 * Email clients don't support backdrop blur, so the "glass" look is approximated with a soft white card on
 * the warm canvas. Colours follow the app tokens: ink #1b2733 for actions, red only for overdue/costly items.
 */

export type DhaaguMood = "hello" | "point" | "done" | "cool" | "panic" | "celebrate" | "think";

export interface EmailItem {
  title: string;
  detail?: string;
  /** Overdue or costing money: the only place red is used. */
  late?: boolean;
}

export interface EmailContent {
  subject: string;
  /** Big line at the top of the card. Defaults to the subject. */
  heading?: string;
  /** Plain-text body. Blank lines separate paragraphs. */
  text: string;
  items?: EmailItem[];
  /** A one-time code shown large (e-sign, sign-in). */
  code?: string;
  action?: { label: string; url: string };
  mood?: DhaaguMood;
  /** Short preview line shown by inbox lists. */
  preheader?: string;
}

export interface LayoutOptions {
  baseUrl: string;
  /** Why this person got the email (footer). */
  reason: string;
  /** Present only for optional mail (reminders, updates): one click turns email alerts off. */
  unsubscribeUrl?: string | null;
}

const C = {
  canvas: "#ece9e2",
  card: "#ffffff",
  ink: "#1b2733",
  text: "#1d1b17",
  muted: "#5f6670",
  faint: "#8a8f96",
  line: "#e3dfd6",
  late: "#c0352b",
  marigold: "#d98b1f",
};

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/** Only http(s) links ever reach an href. Anything else becomes "#". */
export function safeHref(url: string): string {
  try {
    const u = new URL(url);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : "#";
  } catch {
    return "#";
  }
}

function paragraphs(text: string): string {
  return text
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p class="tx" style="margin:0 0 14px;font-size:15px;line-height:1.6;color:${C.text}">${escapeHtml(p).replace(/\n/g, "<br>")}</p>`)
    .join("");
}

function itemsHtml(items: EmailItem[]): string {
  const rows = items
    .map((i) => {
      const dot = i.late ? C.late : C.marigold;
      return `<tr><td style="padding:12px 0;border-top:1px solid ${C.line}" class="ln">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%"><tr>
<td width="18" valign="top" style="padding-top:7px"><div style="width:8px;height:8px;border-radius:4px;background:${dot}"></div></td>
<td valign="top"><div class="tx" style="font-size:15px;line-height:1.45;font-weight:600;color:${i.late ? C.late : C.text}">${escapeHtml(i.title)}</div>${
        i.detail ? `<div class="mut" style="font-size:13px;line-height:1.45;color:${C.muted};margin-top:2px">${escapeHtml(i.detail)}</div>` : ""
      }</td></tr></table></td></tr>`;
    })
    .join("");
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:4px 0 18px">${rows}</table>`;
}

export function renderEmailHtml(msg: EmailContent, opts: LayoutOptions): string {
  const base = opts.baseUrl.replace(/\/+$/, "");
  const heading = msg.heading ?? msg.subject;
  const mascot = msg.mood
    ? `<img src="${escapeHtml(`${base}/email/dhaagu-${msg.mood}.png`)}" width="88" height="88" alt="" style="display:block;border:0;width:88px;height:88px;margin:0 0 8px">`
    : "";
  const code = msg.code
    ? `<div style="margin:6px 0 20px"><span class="code" style="display:inline-block;font-family:SFMono-Regular,Menlo,Consolas,monospace;font-size:30px;letter-spacing:8px;font-weight:700;color:${C.ink};background:${C.canvas};border-radius:14px;padding:14px 20px">${escapeHtml(msg.code)}</span></div>`
    : "";
  const href = msg.action ? escapeHtml(safeHref(msg.action.url)) : "";
  const button = msg.action
    ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0 8px"><tr><td class="btn" style="background:${C.ink};border-radius:999px">
<a class="btnt" href="${href}" style="display:inline-block;padding:13px 24px;font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:999px">${escapeHtml(msg.action.label)}</a></td></tr></table>
<p class="mut" style="margin:10px 0 0;font-size:12px;line-height:1.5;color:${C.faint};word-break:break-all">If the button doesn't work, paste this into your browser:<br><a href="${href}" style="color:${C.muted}">${escapeHtml(safeHref(msg.action.url))}</a></p>`
    : "";
  const unsubscribe = opts.unsubscribeUrl
    ? ` <a href="${escapeHtml(safeHref(opts.unsubscribeUrl))}" style="color:${C.muted};text-decoration:underline">Stop these emails</a> · <a href="${escapeHtml(`${base}/account#notifications`)}" style="color:${C.muted};text-decoration:underline">Email settings</a>`
    : "";
  const preheader = msg.preheader ?? msg.text.split("\n").find((l) => l.trim() && !/^hi\b|^hello\b/i.test(l.trim())) ?? "";

  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><title>${escapeHtml(msg.subject)}</title>
<style>
@media (prefers-color-scheme: dark){
.bg{background:#141618!important}.card{background:#1e2124!important;border-color:#2b2f34!important}
.tx{color:#ece9e2!important}.mut{color:#a3a8ae!important}.ln{border-color:#2b2f34!important}
.btn{background:#ece9e2!important}.btnt{color:#1b2733!important}.code{background:#2b2f34!important;color:#ece9e2!important}
}
@media (max-width:600px){.pad{padding:22px 18px!important}}
</style></head>
<body class="bg" style="margin:0;padding:0;background:${C.canvas};font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Inter,Roboto,Helvetica,Arial,sans-serif;-webkit-font-smoothing:antialiased">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent">${escapeHtml(preheader.slice(0, 140))}</div>
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" class="bg" style="background:${C.canvas}"><tr><td align="center" style="padding:28px 12px">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="max-width:560px">
<tr><td style="padding:0 6px 16px"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td valign="middle"><img src="${escapeHtml(`${base}/email/logo.png`)}" width="28" height="28" alt="" style="display:block;border:0;border-radius:8px"></td>
<td valign="middle" class="tx" style="padding-left:10px;font-size:16px;font-weight:700;letter-spacing:-0.2px;color:${C.ink}">Stakethread</td>
</tr></table></td></tr>
<tr><td class="card pad" style="background:${C.card};border:1px solid rgba(27,39,51,0.08);border-radius:22px;padding:30px 28px;box-shadow:0 1px 2px rgba(27,39,51,0.04),0 12px 32px rgba(27,39,51,0.06)">
${mascot}<h1 class="tx" style="margin:0 0 14px;font-size:22px;line-height:1.3;font-weight:700;letter-spacing:-0.3px;color:${C.ink}">${escapeHtml(heading)}</h1>
${paragraphs(msg.text)}${code}${msg.items?.length ? itemsHtml(msg.items) : ""}${button}
</td></tr>
<tr><td style="padding:18px 8px 0">
<p class="mut" style="margin:0 0 10px;font-size:12px;line-height:1.55;color:${C.muted}">${escapeHtml(opts.reason)}${unsubscribe}</p>
<p class="mut" style="margin:0;font-size:11px;line-height:1.55;color:${C.faint}">${escapeHtml(COMPANY.legalName)} · CIN ${escapeHtml(COMPANY.cin)}<br>${escapeHtml(REGISTERED_OFFICE_ONE_LINE)}<br>Help: ${escapeHtml(COMPANY.email.support)} · Grievances: ${escapeHtml(COMPANY.email.legal)}</p>
</td></tr></table></td></tr></table></body></html>`;
}

export function renderEmailText(msg: EmailContent, opts: LayoutOptions): string {
  const parts: string[] = [];
  if (msg.heading && msg.heading !== msg.subject) parts.push(msg.heading);
  parts.push(msg.text.trim());
  if (msg.code) parts.push(`Your code: ${msg.code}`);
  if (msg.items?.length) parts.push(msg.items.map((i) => `• ${i.title}${i.detail ? `\n  ${i.detail}` : ""}`).join("\n\n"));
  if (msg.action) parts.push(`${msg.action.label}: ${safeHref(msg.action.url)}`);
  const footer = [`--`, opts.reason];
  if (opts.unsubscribeUrl) footer.push(`Stop these emails: ${safeHref(opts.unsubscribeUrl)}`);
  footer.push(`${COMPANY.legalName} · CIN ${COMPANY.cin} · ${REGISTERED_OFFICE_ONE_LINE}`, `Help: ${COMPANY.email.support}`);
  parts.push(footer.join("\n"));
  return parts.join("\n\n");
}

const PAN = /\b([A-Z]{5})(\d{4})([A-Z])\b/g;
const AADHAAR = /\b(\d{4})[\s-]?(\d{4})[\s-]?(\d{4})\b/g;

/** Masks PAN and Aadhaar-like numbers so they never leave in an email, even if a caller slips. */
export function scrubSensitive(s: string): string {
  return s.replace(PAN, (_m, _a, _d, l) => `XXXXX••••${l}`).replace(AADHAAR, (_m, _a, _b, c) => `XXXX XXXX ${c}`);
}
