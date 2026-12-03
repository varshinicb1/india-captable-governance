import type { Rule } from "../types";
import { S } from "./sources";

/**
 * Time-dependent US rules. Pick one with ruleAt() / valueAt() from ../rules. Only amounts read from a primary
 * page are given; earlier history we have not verified is left out (valueAt then returns the caller's fallback).
 * `effectiveFrom` for the Delaware amounts is the first date we verified, not the date the amount was enacted.
 */

export interface DelawareCorpAmounts {
  annualReportFee: number;
  latePenalty: number;
  interestPctPerMonth: number;
  minAuthorizedShares: number;
  minAssumedPar: number;
  maxTax: number;
  maxTaxLargeCorporateFiler: number;
  estimatedPaymentThreshold: number;
}

export const DELAWARE_CORP: Rule<DelawareCorpAmounts>[] = [
  {
    value: {
      annualReportFee: 50,
      latePenalty: 200,
      interestPctPerMonth: 1.5,
      minAuthorizedShares: 175,
      minAssumedPar: 400,
      maxTax: 200_000,
      maxTaxLargeCorporateFiler: 250_000,
      estimatedPaymentThreshold: 5_000,
    },
    effectiveFrom: "2026-01-01",
    source: S.deFranchise,
    note: "Amounts as published by the Division of Corporations when checked on 2026-12-03; earlier years not recorded here.",
  },
];

export const DELAWARE_LLC_TAX: Rule<{ annualTax: number; latePenalty: number }>[] = [
  { value: { annualTax: 400, latePenalty: 200 }, effectiveFrom: "2026-01-01", source: S.deFranchise, note: "Due 1 June; no annual report for LLCs." },
];

export interface QsbsRule {
  /** Exclusion percent by full years held, highest tier first. */
  tiers: { years: number; pct: number }[];
  perIssuerCap: number;
  grossAssetsLimit: number;
  indexedFrom: number | null;
}

/** Keyed by the date the stock was acquired, not the date it is sold. */
export const QSBS: Rule<QsbsRule>[] = [
  {
    value: { tiers: [{ years: 5, pct: 100 }], perIssuerCap: 10_000_000, grossAssetsLimit: 50_000_000, indexedFrom: null },
    effectiveFrom: "2010-09-28",
    effectiveTo: "2025-07-04",
    source: S.irc1202,
    note: "100% exclusion for stock acquired after 27 Sep 2010 and held more than 5 years; cap greater of $10M or 10x basis.",
  },
  {
    value: { tiers: [{ years: 5, pct: 100 }, { years: 4, pct: 75 }, { years: 3, pct: 50 }], perIssuerCap: 15_000_000, grossAssetsLimit: 75_000_000, indexedFrom: 2027 },
    effectiveFrom: "2025-07-05",
    source: S.obbba,
    note: "OBBBA: stock acquired after 4 Jul 2025. Cap greater of $15M or 10x basis; both limits inflation-indexed from 2027. Verify with a CPA.",
  },
];

/** Form 1099-NEC / 1099-MISC reporting threshold for payments made in the period. */
export const NEC_THRESHOLD: Rule<number>[] = [
  { value: 600, effectiveFrom: "1990-01-01", effectiveTo: "2025-12-31", source: S.i1099nec, note: "Long-standing amount; the start date here is a placeholder, not the enactment date." },
  { value: 2_000, effectiveFrom: "2026-01-01", source: S.obbba, note: "Raised by OBBBA for payments after 31 Dec 2025, indexed after 2026. Verify with a CPA." },
];

/** Rule 701(e): extra disclosure when compensatory sales in 12 months exceed this amount. */
export const RULE_701_DISCLOSURE: Rule<number>[] = [
  {
    value: 10_000_000,
    effectiveFrom: "2018-07-24",
    source: S.rule701,
    note: "Raised from $5M by the SEC in July 2018 as directed by the Economic Growth, Regulatory Relief, and Consumer Protection Act, s.507. Exact effective date to verify; earlier $5M period not recorded.",
  },
];

export interface RegCfLimits {
  offeringCap: number;
  investorThreshold: number;
  investorFloor: number;
  investorCap: number;
}
export const REG_CF: Rule<RegCfLimits>[] = [
  { value: { offeringCap: 5_000_000, investorThreshold: 124_000, investorFloor: 2_500, investorCap: 124_000 }, effectiveFrom: "2026-01-01", source: S.regCf, note: "As published by the SEC (guide updated 21 Jul 2025); earlier inflation amounts not recorded." },
];

export const TEXAS_FRANCHISE: Rule<{ noTaxDueThreshold: number; rateRetailPct: number; rateOtherPct: number }>[] = [
  { value: { noTaxDueThreshold: 2_650_000, rateRetailPct: 0.375, rateOtherPct: 0.75 }, effectiveFrom: "2026-01-01", effectiveTo: "2027-12-31", source: S.txFranchise, note: "2026 and 2027 report years. Below the threshold, still file a Public Information Report or Ownership Information Report." },
];

/** States where employee non-competes are void outright (with sale-of-business style exceptions). */
export const NONCOMPETE_BANNED: Rule<string[]>[] = [
  { value: ["CA", "MN", "ND", "OK"], effectiveFrom: "2023-07-01", effectiveTo: "2027-06-29", source: S.mnNoncompete, note: "Minnesota ban from 1 Jul 2023 joined California, North Dakota and Oklahoma." },
  { value: ["CA", "MN", "ND", "OK", "WA"], effectiveFrom: "2027-06-30", source: S.waNoncompete, note: "Washington ESHB 1155 voids all non-competes from 30 Jun 2027. Verify statute text with counsel." },
];
