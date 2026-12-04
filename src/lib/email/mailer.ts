import { COMPANY } from "@/lib/legal/company";
import { logger } from "@/lib/logger";
import { resolveAppOrigin } from "@/lib/security/google-oauth";
import { consumeRateLimit } from "@/lib/security/throttle";
import { renderEmailHtml, renderEmailText, scrubSensitive, type EmailContent } from "./layout";
import { releaseSend, reserveSend, unsubscribeUrl } from "./quota";

export type { DhaaguMood, EmailItem } from "./layout";

/**
 * Kinds of email. Essential mail (sign-in, security, invitations, signing) always goes and has no
 * unsubscribe link. Optional mail respects the person's email preference and carries a one-click
 * unsubscribe link, so it needs the recipient's user id.
 */
export const ESSENTIAL_KINDS = ["verify_email", "password_reset", "email_change", "security", "account", "invite", "esign_request", "esign_code", "portal_code", "portal_notice"] as const;
export const OPTIONAL_KINDS = ["reminder", "activity", "report", "investor_update", "document_request"] as const;
export type EssentialKind = (typeof ESSENTIAL_KINDS)[number];
export type OptionalKind = (typeof OPTIONAL_KINDS)[number];
export type EmailKind = EssentialKind | OptionalKind;

export const isEssential = (k: EmailKind): k is EssentialKind => (ESSENTIAL_KINDS as readonly string[]).includes(k);

type Base = EmailContent & {
  to: string;
  /** Base URL for images and links in the layout; defaults to APP_BASE_URL. */
  baseUrl?: string;
  /** Overrides the default footer line explaining why this email was sent. */
  reason?: string;
  /** Set by callers that already checked the person's email preference (saves a query). */
  prefsChecked?: boolean;
};
export type EmailMessage = (Base & { kind: EssentialKind; userId?: string }) | (Base & { kind: OptionalKind; userId: string });

export type SendResult = { delivered: boolean; skipped?: "not_configured" | "opted_out" | "budget" | "throttled" | "invalid" | "failed" };

const DEFAULT_REASON: Record<EmailKind, string> = {
  verify_email: "You got this because someone signed up to Stakethread with this address. If it wasn't you, ignore it.",
  password_reset: "You got this because a password reset was asked for on your Stakethread account.",
  email_change: "You got this because of a change to your Stakethread sign-in email.",
  security: "Security notices are always sent for your Stakethread account.",
  account: "You got this because of a change to your Stakethread account.",
  invite: "You got this because someone invited this address to Stakethread. If you don't expect it, ignore it.",
  esign_request: "You got this because a company sent you a document to sign on Stakethread.",
  esign_code: "You got this because a signing code was asked for. If it wasn't you, ignore it and don't share the code.",
  portal_code: "You got this because a sign-in code was asked for on your CA/CS firm's client portal. If it wasn't you, ignore it and don't share the code.",
  portal_notice: "You got this because your CA/CS firm shared documents with you on Stakethread.",
  reminder: "You get deadline reminders because email alerts are on for your Stakethread account.",
  activity: "You get team activity alerts because email alerts are on for your Stakethread account.",
  report: "You get this monthly report because you turned it on in Reports.",
  investor_update: "You get investor updates for companies you hold shares in on Stakethread.",
  document_request: "You get document requests from your CA/CS firm on Stakethread.",
};

const EMAIL_RE = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/;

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

/**
 * Sends one email through Resend when RESEND_API_KEY is set (plain fetch, no SDK). Without a key it does
 * nothing: development prints the message so links can be clicked, production logs that it was skipped.
 *
 * On the way out it: masks PAN/Aadhaar-like numbers, skips optional mail for people who turned email off,
 * keeps inside the free plan's daily/monthly budget (optional mail can't starve essential mail), limits
 * how much one address can receive per hour, and adds one-click unsubscribe headers to optional mail.
 *
 * Never throws: callers must not reveal delivery problems in ways that leak whether an account exists.
 */
export async function sendEmail(msg: EmailMessage): Promise<SendResult> {
  const to = msg.to.trim().toLowerCase();
  if (!EMAIL_RE.test(to) || to.length > 254) return { delivered: false, skipped: "invalid" };
  const essential = isEssential(msg.kind);
  const baseUrl = (msg.baseUrl ?? appBaseUrlFromEnv()).replace(/\/+$/, "");
  const content: EmailContent = {
    code: msg.code,
    action: msg.action,
    mood: msg.mood,
    preheader: msg.preheader ? scrubSensitive(msg.preheader) : undefined,
    subject: scrubSensitive(msg.subject).replace(/[\r\n]+/g, " ").slice(0, 200),
    heading: msg.heading ? scrubSensitive(msg.heading) : undefined,
    text: scrubSensitive(msg.text),
    items: msg.items?.slice(0, 25).map((i) => ({ ...i, title: scrubSensitive(i.title), detail: i.detail ? scrubSensitive(i.detail) : undefined })),
  };
  const unsub = !essential && msg.userId ? unsubscribeUrl(baseUrl, msg.userId) : null;
  const opts = { baseUrl, reason: msg.reason ?? DEFAULT_REASON[msg.kind], unsubscribeUrl: unsub };
  const text = renderEmailText(content, opts);

  const key = process.env.RESEND_API_KEY?.trim();
  if (!key) {
    if (process.env.NODE_ENV !== "production") {
      console.info(`\n[email:dev] (${msg.kind}) To: ${to}\nSubject: ${content.subject}\n\n${text}\n`);
    } else {
      logger.warn("Email not sent: no email provider configured (set RESEND_API_KEY)", { kind: msg.kind });
    }
    return { delivered: false, skipped: "not_configured" };
  }

  try {
    if (!essential && !msg.prefsChecked) {
      const { getPrefs } = await import("@/lib/notifications/store");
      const prefs = await getPrefs(msg.userId!);
      if (!prefs.email) return { delivered: false, skipped: "opted_out" };
    }
    const perAddress = await consumeRateLimit(`email-to:${to}`, essential ? 20 : 8, 60 * 60_000);
    if (!perAddress.allowed) {
      logger.warn("Email held back: too many to one address this hour", { kind: msg.kind });
      return { delivered: false, skipped: "throttled" };
    }
    if (!(await reserveSend(essential))) {
      logger.warn("Email held back: free-plan sending budget used up", { kind: msg.kind, essential });
      return { delivered: false, skipped: "budget" };
    }
  } catch (err) {
    logger.warn("Email pre-checks failed", { error: err instanceof Error ? err.message : String(err) });
    if (!essential) return { delivered: false, skipped: "failed" };
  }

  const headers: Record<string, string> = {};
  if (unsub) {
    headers["List-Unsubscribe"] = `<${unsub}>`;
    headers["List-Unsubscribe-Post"] = "List-Unsubscribe=One-Click";
  }
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: JSON.stringify({
        from: process.env.EMAIL_FROM?.trim() || "Stakethread <no-reply@mldynamic.com>",
        to: [to],
        reply_to: process.env.EMAIL_REPLY_TO?.trim() || COMPANY.email.support,
        subject: content.subject,
        text,
        html: renderEmailHtml(content, opts),
        headers,
        tags: [{ name: "kind", value: msg.kind }],
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      await releaseSend();
      logger.error("Email provider rejected message", { status: res.status, kind: msg.kind });
      return { delivered: false, skipped: "failed" };
    }
    return { delivered: true };
  } catch (err) {
    await releaseSend();
    logger.error("Email send failed", { error: err instanceof Error ? err.message : String(err), kind: msg.kind });
    return { delivered: false, skipped: "failed" };
  }
}
