/**
 * Pure rules for the client portal: slugs, client kinds, folders, contact normalisation and storage quotas.
 * No database or network here, so everything can be unit-tested and imported from client components.
 */
import type { PlanCode } from "@/lib/billing/catalog";

/**
 * First path segments the app already uses. A firm slug can never be one of these, or the firm's portal
 * address would shadow (or be shadowed by) an app page. Keep in sync with the folders in src/app and public.
 */
export const RESERVED_FIRM_SLUGS = new Set([
  "account", "admin", "api", "app", "approve", "assets", "audit", "auth", "automations", "billing", "blog", "boardroom",
  "brand", "calendar", "capital", "captable", "client", "clients", "compliance", "contact", "contractors", "cookie-policy", "dashboard",
  "desktop", "disclose", "doc-templates", "docs", "email", "filings", "finance", "founder", "guides", "help", "hr", "icons", "import", "investor",
  "invoices", "legal", "letterhead", "login", "logout", "lottie", "mascot", "me", "media", "no-access", "offline", "og", "onboarding", "org",
  "portal", "practice", "pricing", "privacy-policy", "refund-policy", "requests", "rive", "robots.txt", "scenes", "security",
  "settings", "share", "shipping-policy", "sign", "signin", "signup", "sitemap.xml", "startups", "static", "status", "studio",
  "support", "switch-from-pulley", "templates", "terms", "www", "_next", "favicon.ico", "manifest.webmanifest", "sw.js", ".well-known",
  "mcp", "oauth", "partners", "why-stakethread", "llms.txt", "r",
]);

const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{0,46}[a-z0-9])?$/;

/** "Sharma & Co., Chartered Accountants" -> "sharma-co-chartered-accountants" (max 48 chars). */
export function slugify(input: string): string {
  return input
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)
    .replace(/-+$/g, "");
}

export function isValidSlug(slug: string): boolean {
  return SLUG_RE.test(slug) && !slug.includes("--");
}

export function isValidFirmSlug(slug: string): boolean {
  return isValidSlug(slug) && slug.length >= 3 && !RESERVED_FIRM_SLUGS.has(slug);
}

export const CLIENT_KINDS = ["company", "llp", "partnership", "individual", "huf", "trust", "society", "other"] as const;
export type ClientKind = (typeof CLIENT_KINDS)[number];

export const CLIENT_KIND_LABELS: Record<ClientKind, string> = {
  company: "Company",
  llp: "LLP",
  partnership: "Partnership firm",
  individual: "Individual",
  huf: "HUF",
  trust: "Trust",
  society: "Society",
  other: "Other",
};

export function isClientKind(v: unknown): v is ClientKind {
  return typeof v === "string" && (CLIENT_KINDS as readonly string[]).includes(v);
}

/** How documents are organised in a client's portal. */
export const PORTAL_FOLDERS = [
  "income_tax",
  "gst",
  "roc",
  "audit",
  "financials",
  "certificates",
  "agreements",
  "kyc",
  "from_client",
  "other",
] as const;
export type PortalFolder = (typeof PORTAL_FOLDERS)[number];

export const FOLDER_LABELS: Record<PortalFolder, string> = {
  income_tax: "Income tax",
  gst: "GST",
  roc: "ROC and MCA filings",
  audit: "Audit",
  financials: "Financial statements",
  certificates: "Certificates",
  agreements: "Agreements",
  kyc: "KYC",
  from_client: "Sent by you",
  other: "Other",
};

export function isPortalFolder(v: unknown): v is PortalFolder {
  return typeof v === "string" && (PORTAL_FOLDERS as readonly string[]).includes(v);
}

export type ContactKind = "email" | "phone";

const EMAIL_RE = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]{2,}$/;

export function normalizeEmail(input: string): string | null {
  const v = input.trim().toLowerCase();
  return EMAIL_RE.test(v) && v.length <= 254 ? v : null;
}

/**
 * Normalises a phone number to E.164. A bare 10-digit number starting 6-9 is taken as Indian (+91), as is
 * 0 or 91 followed by such a number. Anything else must already carry a country code.
 */
export function normalizePhone(input: string): string | null {
  const trimmed = input.trim();
  const plus = trimmed.startsWith("+");
  const digits = trimmed.replace(/[^\d]/g, "");
  if (!plus) {
    if (/^[6-9]\d{9}$/.test(digits)) return `+91${digits}`;
    if (/^0[6-9]\d{9}$/.test(digits)) return `+91${digits.slice(1)}`;
    if (/^91[6-9]\d{9}$/.test(digits)) return `+${digits}`;
    return null;
  }
  if (!/^[1-9]\d{7,14}$/.test(digits)) return null;
  if (digits.startsWith("91") && !/^91[6-9]\d{9}$/.test(digits)) return null;
  return `+${digits}`;
}

export function normalizeContact(kind: ContactKind, value: string): string | null {
  return kind === "email" ? normalizeEmail(value) : normalizePhone(value);
}

/** Guess the kind of a sign-in identifier the client typed. */
export function detectContactKind(value: string): ContactKind | null {
  if (value.includes("@")) return normalizeEmail(value) ? "email" : null;
  return normalizePhone(value) ? "phone" : null;
}

/** "ravi@example.com" -> "r***@example.com"; "+919812345678" -> "+91 ••••• •5678". */
export function maskContact(kind: ContactKind, value: string): string {
  if (kind === "email") {
    const [user, domain] = value.split("@");
    return `${(user ?? "").slice(0, 1)}***@${domain ?? ""}`;
  }
  return `${value.slice(0, 3)} ••••• •${value.slice(-4)}`;
}

export const GB = 1024 ** 3;

/**
 * Document storage included with each plan (bytes). Storage is part of the client portal, which is on
 * Practice Pro and Practice Scale (and the trial); other plans get 0 and see an upgrade prompt.
 * R2 costs about $0.015 per GB-month beyond the account's free 10 GB, so even a full Scale quota costs
 * the business about $1.50 a month.
 */
export const STORAGE_QUOTA_BYTES: Partial<Record<PlanCode, number>> = {
  trial: 1 * GB,
  practice_pro: 25 * GB,
  practice_scale: 100 * GB,
};

export function storageQuotaBytes(plan: PlanCode): number {
  return STORAGE_QUOTA_BYTES[plan] ?? 0;
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(0)} KB`;
  if (n < GB) return `${(n / 1024 ** 2).toFixed(1)} MB`;
  return `${(n / GB).toFixed(n < 10 * GB ? 1 : 0)} GB`;
}

/** Code issued for portal sign-in: 6 digits, valid 10 minutes, 5 wrong tries and it is dead. */
export const OTP_TTL_MS = 10 * 60_000;
export const OTP_MAX_ATTEMPTS = 5;
/** Codes one identifier can ask for: 3 per 15 minutes and 10 per day. */
export const OTP_SEND_LIMITS = [
  { limit: 3, windowMs: 15 * 60_000 },
  { limit: 10, windowMs: 24 * 60 * 60_000 },
] as const;
/** Sign-in attempts from one IP address: 30 an hour (sends and checks together). */
export const OTP_IP_LIMIT = { limit: 30, windowMs: 60 * 60_000 } as const;
/** Portal sessions last 8 hours and end after 1 hour without use. */
export const PORTAL_SESSION_TTL_MS = 8 * 60 * 60_000;
export const PORTAL_SESSION_IDLE_MS = 60 * 60_000;
/** Download links live 5 minutes. */
export const DOWNLOAD_LINK_TTL_SEC = 5 * 60;

/** True for /<firm>/<client> portal addresses (two segments, the first not an app route). */
export function isClientPortalPath(pathname: string): boolean {
  const parts = pathname.split("/").filter(Boolean);
  return parts.length === 2 && !RESERVED_FIRM_SLUGS.has(parts[0]!.toLowerCase()) && isValidSlug(parts[0]!.toLowerCase());
}
