import type { JurisdictionPack, PackCode, PackSummary } from "./types";
import { basicPack } from "./basic";
import { formatterFor, type Formatter } from "./format";
import { isCountryCode } from "./countries";

/**
 * Which packs exist, and how to load one.
 *
 * Each full pack is a dynamic import, so its rules (deadlines, templates, tax tables) load only for companies
 * that use it. The summary next to each loader is the small part every page needs synchronously: currency,
 * formats and which features to show.
 *
 * To add a pack: create src/jurisdictions/<code>/index.ts that default-exports a JurisdictionPack, add a line
 * below, and run `npx vitest run src/jurisdictions`. See docs/DEVELOPING-A-PACK.md.
 */
const PACKS: Record<PackCode, PackSummary> = {
  in: {
    code: "in",
    country: "IN",
    name: "India",
    tier: "full",
    version: "1.0.0",
    locale: {
      currency: "INR",
      numberLocale: "en-IN",
      compact: "indian",
      dateOrder: "dmy",
      timeZone: "Asia/Kolkata",
      languages: ["en", "hi"],
      fiscalYearStart: { month: 4, day: 1 },
    },
    features: { filings: true, foreignInvestment: true, secretarialDesk: true, registers: true, certificates: true, stampDuty: true, payroll: true },
    load: () => import("./in").then((m) => m.default),
  },
  gb: {
    code: "gb",
    country: "GB",
    name: "United Kingdom",
    tier: "beta",
    version: "0.1.0",
    locale: {
      currency: "GBP",
      numberLocale: "en-GB",
      compact: "western",
      dateOrder: "dmy",
      timeZone: "Europe/London",
      languages: ["en"],
      fiscalYearStart: { month: 4, day: 1 },
    },
    features: { filings: true, foreignInvestment: false, secretarialDesk: false, registers: true, certificates: true, stampDuty: true, payroll: false },
    load: () => import("./gb").then((m) => m.default),
  },
  "us-de": {
    code: "us-de",
    country: "US",
    name: "United States: Delaware",
    tier: "beta",
    version: "0.1.0",
    locale: { currency: "USD", numberLocale: "en-US", compact: "western", dateOrder: "mdy", timeZone: "America/New_York", languages: ["en"], fiscalYearStart: { month: 1, day: 1 } },
    features: { filings: true, foreignInvestment: false, secretarialDesk: false, registers: true, certificates: true, stampDuty: false, payroll: false },
    load: () => import("./us-de").then((m) => m.default),
  },
  ca: {
    code: "ca",
    country: "CA",
    name: "Canada: federal (CBCA)",
    tier: "beta",
    version: "0.2.0",
    locale: {
      currency: "CAD",
      numberLocale: "en-CA",
      compact: "western",
      dateOrder: "ymd",
      timeZone: "America/Toronto",
      languages: ["en", "fr"],
      fiscalYearStart: { month: 1, day: 1 },
    },
    features: { filings: true, foreignInvestment: false, secretarialDesk: false, registers: true, certificates: true, stampDuty: false, payroll: false },
    load: () => import("./ca").then((m) => m.default),
  },
};

/** Default for every existing company and for anyone who doesn't choose: India, so nothing changes for them. */
export const DEFAULT_PACK: PackCode = "in";
export const DEFAULT_COUNTRY = "IN";

/** Pack codes with a full or beta pack (not the basic fallback). */
export function registeredPacks(): PackSummary[] {
  return Object.values(PACKS);
}

/** Packs for one country (a country can have several: US states, Canadian federal and provinces). */
export function packsForCountry(country: string): PackSummary[] {
  return registeredPacks().filter((p) => p.country === country.toUpperCase());
}

/**
 * The pack a company uses. `jurisdiction` is the stored pack code; `country` the ISO code. A code that isn't
 * registered (a pack not yet built, or bad data) falls back to the country's own pack if it has exactly one,
 * then to the basic pack for that country, then to India for rows from before countries existed.
 */
export function resolvePackCode(company: { jurisdiction?: string | null; country?: string | null }): PackCode {
  const j = company.jurisdiction?.trim().toLowerCase();
  if (j && PACKS[j]) return j;
  const c = company.country?.trim().toUpperCase();
  if (c && isCountryCode(c)) {
    const own = packsForCountry(c);
    if (own.length === 1) return own[0]!.code;
    if (j?.startsWith("basic-") && j.slice(6).toUpperCase() === c) return j;
    return `basic-${c.toLowerCase()}`;
  }
  return DEFAULT_PACK;
}

const basicCache = new Map<string, JurisdictionPack>();
function basicFor(code: PackCode): JurisdictionPack {
  const cc = code.slice(6).toUpperCase();
  let p = basicCache.get(cc);
  if (!p) {
    p = basicPack(isCountryCode(cc) ? cc : "US");
    basicCache.set(cc, p);
  }
  return p;
}

/** Synchronous summary for a pack code (registered or basic). Unknown codes get India. */
export function packSummary(code: PackCode): PackSummary {
  const hit = PACKS[code];
  if (hit) return hit;
  if (code.startsWith("basic-")) {
    const p = basicFor(code);
    return { code: p.code, country: p.country, name: p.name, tier: p.tier, version: p.version, locale: p.locale, features: p.features, load: async () => p };
  }
  return PACKS[DEFAULT_PACK]!;
}

/** Full pack, loaded lazily. */
export function loadPack(code: PackCode): Promise<JurisdictionPack> {
  return packSummary(code).load();
}

/** Formatter for a company's money, numbers and dates. India gives exactly the old fmtInr output. */
export function formatterForPack(code: PackCode): Formatter {
  return formatterFor(packSummary(code).locale);
}

/** Convenience: formatter straight from a company row. */
export function companyFormatter(company: { jurisdiction?: string | null; country?: string | null; currency?: string | null }): Formatter {
  const s = packSummary(resolvePackCode(company));
  const currency = company.currency?.trim().toUpperCase();
  return formatterFor(currency && /^[A-Z]{3}$/.test(currency) ? { ...s.locale, currency, compact: currency === "INR" ? s.locale.compact : "western" } : s.locale);
}

/**
 * Columns to store on a new company registered in `country`: its pack code and reporting currency.
 * India (and anything unknown) gives exactly what every company had before countries existed.
 */
export function jurisdictionColumns(country: string | null | undefined): { country: string; jurisdiction: PackCode; currency: string } {
  const cc = country?.trim().toUpperCase();
  if (!cc || !isCountryCode(cc) || cc === "IN" || !globalPacksEnabled()) return { country: "IN", jurisdiction: "in", currency: "INR" };
  const code = resolvePackCode({ country: cc });
  return { country: cc, jurisdiction: code, currency: packSummary(code).locale.currency };
}

/**
 * Feature flag for everything country-related in the UI (picker, non-India packs). India behaviour never
 * depends on it. Set NEXT_PUBLIC_GLOBAL_PACKS=0 to hide the picker and treat every new company as India.
 */
export function globalPacksEnabled(): boolean {
  return process.env.NEXT_PUBLIC_GLOBAL_PACKS !== "0";
}
