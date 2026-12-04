import { valueAt } from "../rules";
import { addDays, addMonths, irsDue, secDue } from "./dates";
import { DELAWARE_CORP, QSBS, RULE_701_DISCLOSURE } from "./rules";

/**
 * US calculators. Pure functions; every result says how sure it is. Nothing here is tax or legal advice: the
 * pack is tier "beta" until US counsel and a CPA sign it off (see docs in the project folder jurisdictions/us/).
 */

export type Certainty = "rule" | "estimate" | "verify";

/* ------------------------------------------------------------------------------------------------ */
/* Delaware franchise tax (8 Del. C. 503; corp.delaware.gov/frtaxcalc)                               */
/* ------------------------------------------------------------------------------------------------ */

export interface ShareClassForTax {
  authorized: number;
  /** Par value per share in USD; null for no-par stock. */
  parValue: number | null;
}

export interface FranchiseTaxInput {
  classes: ShareClassForTax[];
  /** Total issued shares of all classes at year end. */
  issuedShares: number;
  /** Total gross assets (Form 1120 Schedule L "total assets") at year end. */
  grossAssets: number;
  /** Tax year end date (ISO), used to pick the amounts in force. */
  on: string;
  largeCorporateFiler?: boolean;
}

export interface FranchiseTaxResult {
  authorizedSharesMethod: number;
  /** Null when the method cannot be used (no issued shares, no gross assets, or no-par classes). */
  assumedParValueMethod: number | null;
  /** The lesser of the two methods, which is what Delaware charges. */
  tax: number;
  method: "authorized-shares" | "assumed-par-value-capital";
  annualReportFee: number;
  totalDue: number;
  certainty: Certainty;
  notes: string[];
}

/** Authorized Shares method: $175 up to 5,000 shares, $250 up to 10,000, +$85 per further 10,000 or part. */
export function authorizedSharesTax(totalAuthorized: number, on = "2026-12-31", largeCorporateFiler = false): number {
  const a = valueAt(DELAWARE_CORP, on, DELAWARE_CORP[0]!.value);
  const max = largeCorporateFiler ? a.maxTaxLargeCorporateFiler : a.maxTax;
  if (totalAuthorized <= 5_000) return a.minAuthorizedShares;
  if (totalAuthorized <= 10_000) return 250;
  return Math.min(max, 250 + Math.ceil((totalAuthorized - 10_000) / 10_000) * 85);
}

/** Assumed Par Value Capital tax from the capital figure: $400 per $1,000,000 or part, minimum $400. */
export function assumedParTaxFromCapital(capital: number, on = "2026-12-31", largeCorporateFiler = false): number {
  const a = valueAt(DELAWARE_CORP, on, DELAWARE_CORP[0]!.value);
  const max = largeCorporateFiler ? a.maxTaxLargeCorporateFiler : a.maxTax;
  return Math.min(max, Math.max(a.minAssumedPar, Math.ceil(capital / 1_000_000) * 400));
}

/** Assumed par value capital: shares with par below the assumed par count at assumed par, the rest at their par. */
export function assumedParValueCapital(classes: ShareClassForTax[], issuedShares: number, grossAssets: number): number | null {
  if (issuedShares <= 0 || grossAssets < 0) return null;
  if (classes.some((c) => c.parValue === null)) return null;
  const assumedPar = Math.round((grossAssets / issuedShares) * 1e6) / 1e6;
  return classes.reduce((sum, c) => sum + c.authorized * (c.parValue! < assumedPar ? assumedPar : c.parValue!), 0);
}

export function delawareFranchiseTax(i: FranchiseTaxInput): FranchiseTaxResult {
  const a = valueAt(DELAWARE_CORP, i.on, DELAWARE_CORP[0]!.value);
  const totalAuthorized = i.classes.reduce((s, c) => s + c.authorized, 0);
  const asm = authorizedSharesTax(totalAuthorized, i.on, i.largeCorporateFiler);
  const capital = assumedParValueCapital(i.classes, i.issuedShares, i.grossAssets);
  const apv = capital === null ? null : assumedParTaxFromCapital(capital, i.on, i.largeCorporateFiler);
  const useApv = apv !== null && apv < asm;
  const tax = useApv ? apv : asm;
  const notes = ["Estimate. File and pay at corp.delaware.gov; the Division's own calculation is final."];
  if (capital === null)
    notes.push("Assumed Par Value Capital method not computed: it needs issued shares, gross assets and a par value for every class. Delaware bills by the Authorized Shares method unless you report them.");
  if (tax >= a.estimatedPaymentThreshold) notes.push("Tax of $5,000 or more is paid in estimated instalments: 40% by 1 June, 20% by 1 September, 20% by 1 December, rest by 1 March.");
  return {
    authorizedSharesMethod: asm,
    assumedParValueMethod: apv,
    tax,
    method: useApv ? "assumed-par-value-capital" : "authorized-shares",
    annualReportFee: a.annualReportFee,
    totalDue: tax + a.annualReportFee,
    certainty: "estimate",
    notes,
  };
}

/* ------------------------------------------------------------------------------------------------ */
/* Deadlines raised by events                                                                        */
/* ------------------------------------------------------------------------------------------------ */

/** 83(b) election: 30 days after the transfer of the shares; weekend/holiday rolls forward (IRC 7503). */
export function eightyThreeBDeadline(transferDate: string): string {
  return irsDue(addDays(transferDate, 30));
}

/** Form D: 15 calendar days after the first sale; weekend/federal holiday rolls forward (Rule 503(a)(1)). */
export function formDDeadline(firstSaleDate: string): string {
  return secDue(addDays(firstSaleDate, 15));
}

/* ------------------------------------------------------------------------------------------------ */
/* 409A valuation age                                                                                */
/* ------------------------------------------------------------------------------------------------ */

export interface ValuationCheck {
  status: "ok" | "expired" | "stale" | "missing";
  /** Last day a grant can rely on this valuation (12 months), if there is one. */
  validUntil: string | null;
  note: string;
}

/**
 * An independent appraisal is presumed reasonable for grants within 12 months of its valuation date, unless
 * material information arrives after it (e.g. a priced round, an acquisition offer). Treas. Reg.
 * 1.409A-1(b)(5)(iv)(B)(2)(i).
 */
export function valuation409aStatus(valuationDate: string | null, grantDate: string, materialEventAfterValuation?: string | null): ValuationCheck {
  if (!valuationDate) return { status: "missing", validUntil: null, note: "No 409A valuation on file. Options priced without one risk 409A penalties." };
  const validUntil = addDays(addMonths(valuationDate, 12), -1);
  if (materialEventAfterValuation && materialEventAfterValuation > valuationDate && materialEventAfterValuation <= grantDate)
    return { status: "stale", validUntil, note: "A material event happened after the valuation. Get a new 409A before granting." };
  if (grantDate > validUntil) return { status: "expired", validUntil, note: "The valuation is more than 12 months old on the grant date." };
  if (grantDate < valuationDate) return { status: "missing", validUntil, note: "The valuation is dated after the grant." };
  return { status: "ok", validUntil, note: "Within 12 months of an independent valuation (verify no material change since)." };
}

/* ------------------------------------------------------------------------------------------------ */
/* ISO rules (IRC 422)                                                                               */
/* ------------------------------------------------------------------------------------------------ */

export interface IsoGrantInput {
  grantDate: string;
  exercisePrice: number;
  fmvAtGrant: number;
  /** Expiry date of the option. */
  expiresOn: string;
  /** Holder owns more than 10% of the combined voting power. */
  tenPercentHolder: boolean;
  /** Date the board adopted the plan, and the date stockholders approved it (null if not yet). */
  planAdoptedOn: string;
  planApprovedByStockholdersOn: string | null;
}

export function isoGrantChecks(g: IsoGrantInput): { label: string; ok: boolean }[] {
  const minPrice = g.fmvAtGrant * (g.tenPercentHolder ? 1.1 : 1);
  const maxExpiry = addDays(addMonths(g.grantDate, (g.tenPercentHolder ? 5 : 10) * 12), -1);
  const approvalWindowStart = addMonths(g.planAdoptedOn, -12);
  const approvalWindowEnd = addMonths(g.planAdoptedOn, 12);
  const approved = g.planApprovedByStockholdersOn;
  return [
    { label: g.tenPercentHolder ? "Exercise price at least 110% of fair market value (10% holder)" : "Exercise price at least fair market value", ok: g.exercisePrice + 1e-9 >= minPrice },
    { label: g.tenPercentHolder ? "Term no longer than 5 years (10% holder)" : "Term no longer than 10 years", ok: g.expiresOn <= maxExpiry },
    { label: "Plan approved by stockholders within 12 months of board adoption", ok: approved !== null && approved >= approvalWindowStart && approved <= approvalWindowEnd },
  ];
}

export interface IsoTranche {
  grantId: string;
  grantDate: string;
  /** Date these shares first become exercisable (vesting date, or grant date for early-exercisable options). */
  exercisableOn: string;
  shares: number;
  fmvAtGrant: number;
}

export interface IsoLimitYear {
  year: number;
  isoValue: number;
  nsoValue: number;
  tranches: { grantId: string; exercisableOn: string; isoShares: number; nsoShares: number }[];
}

/**
 * $100,000 limit (IRC 422(d)): for each calendar year, the grant-date value of ISO shares first exercisable that
 * year counts in the order the options were granted; the excess is treated as NSO (Treas. Reg. 1.422-4).
 */
export function isoHundredKLimit(tranches: IsoTranche[], limit = 100_000): IsoLimitYear[] {
  const byYear = new Map<number, IsoTranche[]>();
  for (const t of tranches) {
    const y = Number(t.exercisableOn.slice(0, 4));
    byYear.set(y, [...(byYear.get(y) ?? []), t]);
  }
  return [...byYear.entries()]
    .sort(([a], [b]) => a - b)
    .map(([year, ts]) => {
      let room = limit;
      let isoValue = 0;
      let nsoValue = 0;
      const rows = [...ts]
        .sort((a, b) => a.grantDate.localeCompare(b.grantDate) || a.grantId.localeCompare(b.grantId))
        .map((t) => {
          const fit = t.fmvAtGrant > 0 ? Math.max(0, Math.min(t.shares, Math.floor((room + 1e-9) / t.fmvAtGrant))) : t.shares;
          room -= fit * t.fmvAtGrant;
          isoValue += fit * t.fmvAtGrant;
          nsoValue += (t.shares - fit) * t.fmvAtGrant;
          return { grantId: t.grantId, exercisableOn: t.exercisableOn, isoShares: fit, nsoShares: t.shares - fit };
        });
      return { year, isoValue, nsoValue, tranches: rows };
    });
}

/** ISO status survives only if exercised within 3 months after employment ends (12 months on disability). */
export function isoExerciseWindowEnds(leavingDate: string, disability = false): string {
  return addMonths(leavingDate, disability ? 12 : 3);
}

/* ------------------------------------------------------------------------------------------------ */
/* QSBS and Rule 701 helpers                                                                         */
/* ------------------------------------------------------------------------------------------------ */

/** Exclusion percent for QSBS acquired on `acquiredOn` and sold on `soldOn`, under the rule for the acquisition date. */
export function qsbsExclusionPct(acquiredOn: string, soldOn: string): { pct: number; certainty: Certainty } {
  const r = QSBS.find((q) => q.effectiveFrom <= acquiredOn && (!q.effectiveTo || q.effectiveTo >= acquiredOn));
  if (!r) return { pct: 0, certainty: "verify" };
  // "More than 5 years" (old rule) vs "at least 3/4/5 years" (new rule): count whole years held.
  const old = r.effectiveTo !== undefined;
  for (const t of r.value.tiers) {
    const reached = addMonths(acquiredOn, t.years * 12);
    if (old ? soldOn > reached : soldOn >= reached) return { pct: t.pct, certainty: "verify" };
  }
  return { pct: 0, certainty: "verify" };
}

/** Whether 12-month Rule 701 sales need the extra Rule 701(e) disclosure. */
export function rule701NeedsDisclosure(salesLast12MonthsUsd: number, on: string): boolean {
  return salesLast12MonthsUsd > valueAt(RULE_701_DISCLOSURE, on, 10_000_000);
}
