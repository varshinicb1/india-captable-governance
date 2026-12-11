/**
 * Partner programme terms for CA, CS, CMA and law firms that refer clients to Stakethread.
 * Pure data, safe to import from pages. Changing a rate here changes the public page and every dashboard,
 * so bump `version` too (partners accept a version when they join).
 */
export const PARTNER_TERMS = {
  version: "2026-12-11",
  /** Share of each payment, before GST, for the first `introMonths` after the client signs up. */
  introRate: 0.2,
  introMonths: 24,
  /** Share after that, for as long as the client keeps paying. */
  ongoingRate: 0.1,
  /** Payments become payable after this many days (refund window). */
  holdDays: 30,
  /** Smallest payout, in paise (₹1,000). */
  minPayoutPaise: 100_000,
  /** How long a referral link is remembered in the visitor's browser. */
  cookieDays: 90,
} as const;

export const pct = (r: number) => `${Math.round(r * 100)}%`;

/** The rate that applies to a payment made `monthsSinceReferral` months after the client signed up. */
export function rateFor(monthsSinceReferral: number): number {
  return monthsSinceReferral < PARTNER_TERMS.introMonths ? PARTNER_TERMS.introRate : PARTNER_TERMS.ongoingRate;
}

export function monthsBetween(from: Date, to: Date): number {
  let m = (to.getUTCFullYear() - from.getUTCFullYear()) * 12 + (to.getUTCMonth() - from.getUTCMonth());
  if (to.getUTCDate() < from.getUTCDate()) m -= 1;
  return Math.max(0, m);
}

export const REF_COOKIE = "st_ref";
const CODE_RE = /^[A-Z0-9]{6,12}$/;
export const isPartnerCode = (s: string | null | undefined): s is string => typeof s === "string" && CODE_RE.test(s);
