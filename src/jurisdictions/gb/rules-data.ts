import type { Rule } from "../types";
import { S } from "./sources";

/**
 * Time-dependent UK rules. Pick the one in force with ruleAt()/valueAt() from ../rules, using the date that matters
 * for the rule (EMI: the grant date; EIS: the share issue date; registers: today).
 *
 * Where a rule's start date is not the date the rule began but just "before the change", the note says so.
 */

/* ---------------------------------- EMI notification deadline (by grant date) ---------------------------------- */

export type EmiNotice = { kind: "days-after-grant"; days: number } | { kind: "6-july-after-tax-year" };

export const EMI_NOTICE: Rule<EmiNotice>[] = [
  {
    value: { kind: "days-after-grant", days: 92 },
    effectiveFrom: "2000-01-01",
    effectiveTo: "2024-04-05",
    source: S.hmrcEmiNotify,
    note: "Grants before 6 April 2024: notify within 92 days. Start date is a placeholder for 'any earlier grant'.",
  },
  {
    value: { kind: "6-july-after-tax-year" },
    effectiveFrom: "2024-04-06",
    source: S.hmrcEmiNotify,
    note: "Grants on or after 6 April 2024: notify by 6 July after the end of the tax year of grant.",
  },
];

/* ---------------------------------- EMI company limits (by grant date) ---------------------------------------- */

export interface EmiLimits {
  grossAssetsMax: number;
  /** Full-time equivalent employees must be fewer than this. */
  employeesBelow: number;
  /** Total value (at grant) of unexercised EMI options the company may have. */
  companyOptionsMax: number;
  exerciseYearsMax: number;
  /** Per-employee limit on unexercised EMI (and CSOP) options. */
  employeeLimit: number;
}

const EMI_OLD: EmiLimits = { grossAssetsMax: 30_000_000, employeesBelow: 250, companyOptionsMax: 3_000_000, exerciseYearsMax: 10, employeeLimit: 250_000 };
const EMI_2026: EmiLimits = { grossAssetsMax: 120_000_000, employeesBelow: 500, companyOptionsMax: 6_000_000, exerciseYearsMax: 15, employeeLimit: 250_000 };

export const EMI_LIMITS: Rule<EmiLimits>[] = [
  { value: EMI_OLD, effectiveFrom: "2000-01-01", effectiveTo: "2026-04-05", source: S.hmrcEmiNotify, note: "Limits for grants on or before 5 April 2026. Start date is a placeholder." },
  { value: EMI_2026, effectiveFrom: "2026-04-06", source: S.hmrcEmiLimits, note: "Not for companies registered in Northern Ireland that trade in goods or electricity: use EMI_LIMITS_NI." },
];

/** Northern Ireland companies trading in goods or electricity keep the old limits. */
export const EMI_LIMITS_NI: Rule<EmiLimits>[] = [{ value: EMI_OLD, effectiveFrom: "2000-01-01", source: S.hmrcEmiLimits, note: "Start date is a placeholder." }];

/* ---------------------------------- SEIS / EIS / VCT (by share issue date) ------------------------------------ */

export interface SeisLimits {
  companyMax: number;
  grossAssetsMax: number;
  employeesBelow: number;
  tradeAgeMaxYears: number;
  investorReliefPct: number;
  investorMax: number;
}

export const SEIS_LIMITS: Rule<SeisLimits>[] = [
  {
    value: { companyMax: 250_000, grossAssetsMax: 350_000, employeesBelow: 25, tradeAgeMaxYears: 3, investorReliefPct: 50, investorMax: 200_000 },
    effectiveFrom: "2023-04-06",
    source: S.hmrcSeis,
    note: "Investor figures from HMRC's investor guidance. Earlier (pre-April 2023) limits are not encoded.",
  },
];

export interface EisLimits {
  annualMax: number;
  annualMaxKic: number;
  lifetimeMax: number;
  lifetimeMaxKic: number;
  grossAssetsBeforeMax: number;
  grossAssetsAfterMax: number;
}

const EIS_OLD: EisLimits = { annualMax: 5_000_000, annualMaxKic: 10_000_000, lifetimeMax: 12_000_000, lifetimeMaxKic: 20_000_000, grossAssetsBeforeMax: 15_000_000, grossAssetsAfterMax: 16_000_000 };
const EIS_2026: EisLimits = { annualMax: 10_000_000, annualMaxKic: 20_000_000, lifetimeMax: 24_000_000, lifetimeMaxKic: 40_000_000, grossAssetsBeforeMax: 30_000_000, grossAssetsAfterMax: 35_000_000 };

export const EIS_LIMITS: Rule<EisLimits>[] = [
  { value: EIS_OLD, effectiveFrom: "2000-01-01", effectiveTo: "2026-04-05", source: S.hmrcEisVct2026, note: "Limits before 6 April 2026 (the 'from' column of HMRC's policy paper). Start date is a placeholder." },
  { value: EIS_2026, effectiveFrom: "2026-04-06", source: S.hmrcEisVct2026, note: "Not for NI companies trading in goods or electricity: use EIS_LIMITS_NI." },
];

export const EIS_LIMITS_NI: Rule<EisLimits>[] = [{ value: EIS_OLD, effectiveFrom: "2000-01-01", source: S.hmrcEisVct2026, note: "Start date is a placeholder." }];

export const EIS_INVESTOR = { reliefPct: 30, max: 1_000_000, maxWithKic: 2_000_000, employeesBelow: 250, firstCommercialSaleYears: 7 } as const;

export const VCT_RELIEF_PCT: Rule<number>[] = [
  { value: 30, effectiveFrom: "2000-01-01", effectiveTo: "2026-04-05", source: S.hmrcEisVct2026, note: "Start date is a placeholder." },
  { value: 20, effectiveFrom: "2026-04-06", source: S.hmrcEisVct2026 },
];

/* ---------------------------------- Statutory registers a company keeps (by date) ----------------------------- */

export const LOCAL_REGISTERS: Rule<string[]>[] = [
  {
    value: ["members", "directors", "directors-residential-addresses", "secretaries", "psc"],
    effectiveFrom: "2009-10-01",
    effectiveTo: "2025-11-17",
    source: S.ca2006,
    note: "Companies Act 2006 registers before ECCTA. PSC register from 6 April 2016.",
  },
  {
    value: ["members"],
    effectiveFrom: "2025-11-18",
    source: S.ca2006s162,
    note: "Registers of directors, directors' residential addresses, secretaries and PSCs abolished; Companies House holds the only register.",
  },
];

/* ---------------------------------- Pay and fees (by date) ----------------------------------------------------- */

export interface MinimumWage {
  age21plus: number;
  age18to20: number;
  under18: number;
  apprentice: number;
}

export const MINIMUM_WAGE: Rule<MinimumWage>[] = [
  { value: { age21plus: 12.71, age18to20: 10.85, under18: 8.0, apprentice: 8.0 }, effectiveFrom: "2026-04-01", effectiveTo: "2027-03-31", source: S.nmw },
  { value: { age21plus: 13.21, age18to20: 11.27, under18: 8.31, apprentice: 8.31 }, effectiveFrom: "2027-04-01", source: S.nmw },
];

export const COMPANIES_HOUSE_FEES: Rule<{ incorporationOnline: number; confirmationStatementOnline: number; confirmationStatementPaper: number; chargeOnline: number }>[] = [
  { value: { incorporationOnline: 100, confirmationStatementOnline: 50, confirmationStatementPaper: 110, chargeOnline: 14 }, effectiveFrom: "2026-02-01", source: S.chFees },
];

/** Stamp Duty on paper share transfers: 0.5% when consideration is over £1,000, rounded up to the next £5. */
export const STAMP_DUTY: Rule<{ rate: number; threshold: number; roundTo: number; dueDays: number }>[] = [
  { value: { rate: 0.005, threshold: 1000, roundTo: 5, dueDays: 30 }, effectiveFrom: "2020-03-25", source: S.hmrcStamp, note: "Electronic submission process from 25 March 2020; rate long-standing." },
];

/** Unfair dismissal qualifying period, by dismissal date. */
export const UNFAIR_DISMISSAL_MONTHS: Rule<number>[] = [
  { value: 24, effectiveFrom: "2012-04-06", effectiveTo: "2026-12-31", source: S.eraTimeline, note: "Two years before the Employment Rights Act 2025 change. Start date from general knowledge, not the cited page: verify." },
  { value: 6, effectiveFrom: "2027-01-01", source: S.eraTimeline },
];
