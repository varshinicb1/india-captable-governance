import { COMPANY, REGISTERED_OFFICE_ONE_LINE } from "@/lib/legal/company";
import { logger } from "@/lib/logger";
import { resolveAppOrigin } from "@/lib/security/google-oauth";

export interface EmailMessage {
  to: string;
  subject: string;
  /** Plain-text body. Keep it complete: some clients only show text. */
  text: string;
  /** Optional call-to-action rendered as a button in the HTML version. */
  action?: { label: string; url: string };
}

export function isEmailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY?.trim());
}

/** Base URL for links in emails sent outside a request (cron, background alerts). */
export function appBaseUrlFromEnv(): string {
  return (process.env.APP_BASE_URL?.trim() || process.env.NEXT_PUBLIC_SITE_URL?.trim() || "http://localhost:3000").replace(/\/+$/, "");
}

/**
 * Base URL for links in emails. A configured URL (APP_BASE_URL, else the site's canonical
 * NEXT_PUBLIC_SITE_URL) is preferred so a forged Host header can never point a password-reset link at
 * someone else's site, and every email links to the same domain.
 */
export function appBaseUrl(req: Request): string {
  const configured = process.env.APP_BASE_URL?.trim() || process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (configured) return configured.replace(/\/+$/, "");
  if (process.env.NODE_ENV === "production") {
    logger.warn("APP_BASE_URL is not set; email links use the request origin. Set APP_BASE_URL in production.");
  }
  return resolveAppOrigin(req);
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

function renderHtml(msg: EmailMessage): string {
  const paragraphs = msg.text
    .split(/\n{2,}/)
    .map((p) => `<p style="margin:0 0 16px;line-height:1.55">${escapeHtml(p).replace(/\n/g, "<br>")}</p>`)
    .join("");
  const button = msg.action
    ? `<p style="margin:24px 0"><a href="${escapeHtml(msg.action.url)}" style="background:#4338ca;color:#fff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:600;display:inline-block">${escapeHtml(msg.action.label)}</a></p>`
    : "";
  return `<!doctype html><html><body style="margin:0;background:#f6f7fb;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#0f172a">
<div style="max-width:560px;margin:0 auto;padding:32px 24px">
<p style="font-weight:700;font-size:18px;margin:0 0 24px">Stakethread</p>
<div style="background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:28px 24px">${paragraphs}${button}</div>
<p style="font-size:12px;color:#64748b;margin:20px 0 0">You received this because of activity on your Stakethread account. If this wasn't you, you can ignore this email.</p>
<p style="font-size:11px;color:#94a3b8;margin:12px 0 0;line-height:1.5">${escapeHtml(COMPANY.legalName)} · CIN ${escapeHtml(COMPANY.cin)}<br>${escapeHtml(REGISTERED_OFFICE_ONE_LINE)}<br>Questions or complaints: ${escapeHtml(COMPANY.email.support)} · Grievance Officer: ${escapeHtml(COMPANY.email.legal)}</p>
</div></body></html>`;
}

/**
 * Sends a transactional email through Resend when RESEND_API_KEY is set. Without a provider, development
 * logs the message (including links) so flows can be tested locally; production logs only that it was skipped.
 * Never throws: callers must not reveal delivery problems in ways that leak whether an account exists.
 */
export async function sendEmail(msg: EmailMessage): Promise<{ delivered: boolean }> {
  const text = msg.action ? `${msg.text}\n\n${msg.action.label}: ${msg.action.url}` : msg.text;
  const key = process.env.RESEND_API_KEY?.trim();
  if (!key) {
    if (process.env.NODE_ENV !== "production") {
      // Local development only: print so you can click the link.
      console.info(`\n[email:dev] To: ${msg.to}\nSubject: ${msg.subject}\n\n${text}\n`);
    } else {
      logger.warn("Email not sent: no email provider configured (set RESEND_API_KEY and EMAIL_FROM)", {
        subject: msg.subject,
      });
    }
    return { delivered: false };
  }
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: JSON.stringify({
        from: process.env.EMAIL_FROM?.trim() || "Stakethread <no-reply@stakethread.mldynamic.com>",
        to: [msg.to],
        subject: msg.subject,
        text,
        html: renderHtml(msg),
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      logger.error("Email provider rejected message", { status: res.status, subject: msg.subject });
      return { delivered: false };
    }
    return { delivered: true };
  } catch (err) {
    logger.error("Email send failed", { error: err instanceof Error ? err.message : String(err), subject: msg.subject });
    return { delivered: false };
  }
}
