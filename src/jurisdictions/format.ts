import type { LocaleSpec } from "./types";

/**
 * Money, number and date formatting for a company's pack.
 *
 * India keeps the exact output of src/lib/format.ts (₹ prefix, en-IN grouping, lakh/crore compact) so no
 * Indian screen or document changes; india-snapshot.test.ts pins that. Every other locale uses Intl with the
 * pack's currency and locale.
 */
export interface Formatter {
  currency: string;
  locale: string;
  /** Whole units: ₹1,25,000 / $125,000 / £125,000. */
  money(n: number): string;
  /** Two decimals: ₹10.00 / $10.00. */
  money2(n: number): string;
  /** Short form: ₹1.25 Cr / $1.25M. */
  compact(n: number): string;
  /** Whole number with local grouping. */
  number(n: number): string;
  /** "3 Dec 2026" / "Dec 3, 2026" from an ISO date (treated as a calendar date, not a moment). */
  date(iso: string): string;
  /** "3 December 2026" / "December 3, 2026". */
  longDate(iso: string): string;
  /** Currency symbol on its own ("₹", "$", "£", "CA$" outside Canada). */
  symbol: string;
  /** Big-number unit for valuation inputs: crore in India, million elsewhere. */
  unit: { short: string; long: string; factor: number };
}

const cache = new Map<string, Formatter>();

export function formatterFor(locale: Pick<LocaleSpec, "currency" | "numberLocale" | "compact">): Formatter {
  const key = `${locale.currency}|${locale.numberLocale}|${locale.compact}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const f = locale.currency === "INR" && locale.compact === "indian" ? indianFormatter(locale.numberLocale) : intlFormatter(locale);
  cache.set(key, f);
  return f;
}

function dateFormatters(loc: string) {
  const short = new Intl.DateTimeFormat(loc, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const long = new Intl.DateTimeFormat(loc, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  const at = (iso: string) => new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  return {
    date: (iso: string) => (iso ? short.format(at(iso)) : ""),
    longDate: (iso: string) => (iso ? long.format(at(iso)) : ""),
  };
}

/** Byte-for-byte the same as fmtInr / fmtInr2 / fmtInrCompact / fmtNum in src/lib/format.ts. */
function indianFormatter(loc: string): Formatter {
  const inr = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
  const inr2 = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return {
    currency: "INR",
    locale: loc,
    symbol: "₹",
    unit: { short: "Cr", long: "Crore", factor: 1e7 },
    money: (n) => `₹${inr.format(Math.round(n))}`,
    money2: (n) => `₹${inr2.format(n)}`,
    compact: (n) => {
      const a = Math.abs(n);
      const s = n < 0 ? "-" : "";
      if (a >= 1e7) return `${s}₹${+(a / 1e7).toFixed(2)} Cr`;
      if (a >= 1e5) return `${s}₹${+(a / 1e5).toFixed(2)} L`;
      return `${s}₹${inr.format(a)}`;
    },
    number: (n) => inr.format(Math.round(n)),
    ...dateFormatters("en-IN"),
  };
}

function intlFormatter(l: Pick<LocaleSpec, "currency" | "numberLocale">): Formatter {
  const loc = l.numberLocale;
  const cur = (opts: Intl.NumberFormatOptions) => {
    try {
      return new Intl.NumberFormat(loc, { style: "currency", currency: l.currency, ...opts });
    } catch {
      return new Intl.NumberFormat(loc, { style: "currency", currency: "USD", ...opts });
    }
  };
  const whole = cur({ maximumFractionDigits: 0, minimumFractionDigits: 0 });
  const two = cur({ minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const short = cur({ notation: "compact", maximumFractionDigits: 2 });
  const num = new Intl.NumberFormat(loc, { maximumFractionDigits: 0 });
  const symbol = whole.formatToParts(0).find((p) => p.type === "currency")?.value ?? l.currency;
  return {
    currency: l.currency,
    locale: loc,
    symbol,
    unit: { short: "M", long: "million", factor: 1e6 },
    money: (n) => whole.format(Math.round(n)),
    money2: (n) => two.format(n),
    compact: (n) => short.format(n),
    number: (n) => num.format(Math.round(n)),
    ...dateFormatters(loc),
  };
}
