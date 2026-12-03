import { COMPANY } from "@/lib/legal/company";

/**
 * One place for the public site's identity: canonical URL, names and copy reused by
 * metadata, JSON-LD, the sitemap and the OG image. Set NEXT_PUBLIC_SITE_URL in each
 * deploy so canonical links and the sitemap point at the real domain.
 */
const FALLBACK_URL = "https://stakethread.mldynamic.com";

export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || FALLBACK_URL).replace(/\/+$/, "");

export const SITE = {
  name: "Stakethread",
  legalName: COMPANY.legalName,
  tagline: "Cap tables and secretarial compliance for Indian companies",
  title: "Stakethread: cap table, ESOP and statutory registers for Indian companies",
  description:
    "Stakethread keeps your cap table, ESOP pool, statutory registers and MCA filings in one audited ledger. Built for Indian startups and the CA and CS firms who look after them, with Delaware support for US parents.",
  keywords: [
    "cap table software India",
    "ESOP management India",
    "statutory registers",
    "register of members MGT-1",
    "PAS-3 return of allotment",
    "SH-7",
    "MGT-7",
    "FC-GPR",
    "company secretary software",
    "CA practice management",
    "secretarial compliance",
    "Companies Act 2013",
    "Delaware C-Corp India subsidiary",
    "data room for investors",
  ],
  supportEmail: COMPANY.email.support,
  locale: "en_IN",
} as const;

export const BRAND_COLORS = {
  neel: "#1b2733",
  ink: "#1d1b17",
  paper: "#f6f4ef",
  marigold: "#d98b1f",
} as const;

/**
 * The sister accounting product shown where the old Money module used to be. MyCA is ML Dynamic's
 * accounting app (listed on mldynamic.com/products.html#myca). Override with NEXT_PUBLIC_ACCOUNTING_APP_*.
 */
export const ACCOUNTING_APP = {
  name: process.env.NEXT_PUBLIC_ACCOUNTING_APP_NAME?.trim() || "MyCA",
  url: process.env.NEXT_PUBLIC_ACCOUNTING_APP_URL?.trim() || "https://myca-site.pages.dev/",
};
