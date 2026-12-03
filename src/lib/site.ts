/**
 * One place for the public site's identity: canonical URL, names and copy reused by
 * metadata, JSON-LD, the sitemap and the OG image. Set NEXT_PUBLIC_SITE_URL in each
 * deploy so canonical links and the sitemap point at the real domain.
 */
const FALLBACK_URL = "https://india-captable-governance-978232153579.us-central1.run.app";

export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || FALLBACK_URL).replace(/\/+$/, "");

export const SITE = {
  name: "SutraLedger",
  legalName: "ML Dynamic Solutions Private Limited",
  tagline: "Cap tables and secretarial compliance for Indian companies",
  title: "SutraLedger: cap table, ESOP and statutory registers for Indian companies",
  description:
    "SutraLedger keeps your cap table, ESOP pool, statutory registers and MCA filings in one audited ledger. Built for Indian startups and the CA and CS firms who look after them, with Delaware support for US parents.",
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
  supportEmail: process.env.NEXT_PUBLIC_SUPPORT_EMAIL || "support@mldynamicsolutions.in",
  locale: "en_IN",
} as const;

export const BRAND_COLORS = {
  neel: "#3a49c0",
  ink: "#1d1b17",
  paper: "#f6f4ef",
  marigold: "#d98b1f",
} as const;
