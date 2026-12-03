import type { ExerciseTaxInput, ExerciseTaxResult, Rule } from "../types";
import { valueAt } from "../rules";
import { S } from "./sources";
import { parts } from "./dates";

/**
 * Canadian employee stock option tax (federal rules only), as an estimate.
 *
 * - Benefit: share value at exercise minus exercise price, times options (ITA s.7(1)).
 * - CCPC options to an arm's-length employee: taxed in the year the shares are sold, not at exercise (s.7(1.1)).
 * - 50% deduction (s.110(1)(d)): exercise price not below FMV at grant, prescribed (ordinary common) shares, arm's
 *   length, and for options granted after 2021-06-30 by a non-CCPC employer with revenue over $500M, only the
 *   first $200,000 of options vesting in a year (valued at grant) qualify.
 * - 50% deduction for CCPC shares held two years after exercise (s.110(1)(d.1)).
 *
 * Quebec's own provincial treatment, AMT and the employer's payroll mechanics are out of scope; see REVIEW_ITEMS.
 */

/** Share of the stock option benefit deducted under s.110(1)(d)/(d.1). */
export const OPTION_DEDUCTION_RATE: Rule<number>[] = [
  { value: 0.5, effectiveFrom: "2000-10-18", source: S.itaS110, note: "One-half since October 2000. A 2024 proposal to cut it above $250,000 lapsed with the cancelled inclusion-rate change." },
];

/** Annual vesting limit for the 50% deduction (non-CCPC employers over $500M revenue; options granted after 2021-06-30). */
export const NON_CCPC_VESTING_LIMIT: Rule<number>[] = [
  { value: 200_000, effectiveFrom: "2021-07-01", source: S.itaS110, note: "Measured at FMV of the underlying shares at grant, per vesting year." },
];

/** Fraction of a capital gain that is taxable. */
export const CAPITAL_GAINS_INCLUSION_RATE: Rule<number>[] = [
  { value: 0.5, effectiveFrom: "2000-10-18", source: S.itaS38, note: "The proposed two-thirds rate (Budget 2024) was cancelled on 2025-03-21." },
];

/** Lifetime capital gains exemption for qualified small business corporation shares (ITA s.110.6). */
export const LCGE_QSBC: Rule<number>[] = [
  {
    value: 1_250_000,
    effectiveFrom: "2024-06-25",
    effectiveTo: "2025-12-31",
    source: S.craLcge,
    note: "Kept when the inclusion-rate change was cancelled (PM release 2025-03-21). Earlier years are not encoded.",
  },
  { value: 1_275_000, effectiveFrom: "2026-01-01", effectiveTo: "2026-12-31", source: S.craIndexation, note: "Indexed for 2026 (deduction limit $637,500)." },
  { value: 1_308_150, effectiveFrom: "2027-01-01", effectiveTo: "2027-12-31", source: S.craIndexation, note: "Indexed for 2027, as published by the CRA." },
];

/** Proposed, not law. Shown as information only; never used in a calculation. */
export const PROPOSED_MEASURES = [
  {
    id: "canada-growth-incentive",
    label: "Canada Growth Incentive (Budget 2026, tabled 2026-11-05)",
    summary: "Proposed capital gains exemption of up to $15M per individual per business on qualifying shares issued from budget day and before 2037. Not enacted.",
    status: "proposed" as const,
  },
];

const twoYearsAfter = (date: string) => {
  const [y, m, d] = parts(date);
  return `${y + 2}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
};
const april30After = (date: string) => `${parts(date)[0] + 1}-04-30`;
const flag = (i: ExerciseTaxInput, k: string, dflt: boolean) => (i.flags?.[k] === undefined || i.flags?.[k] === null ? dflt : Boolean(i.flags?.[k]));

/**
 * Flags: `ccpc` (employer is a CCPC at grant, default false), `armsLength` (default true), `strikeAtLeastFmvAtGrant`
 * (default false: the deduction is never assumed), `prescribedShare` (default true), `withinVestingLimit`
 * (default true; set false when the $200k limit bites or the employer designated the options non-qualified).
 */
export function exerciseTax(i: ExerciseTaxInput): ExerciseTaxResult {
  const ccpc = flag(i, "ccpc", false);
  const armsLength = flag(i, "armsLength", true);
  const strikeOk = flag(i, "strikeAtLeastFmvAtGrant", false);
  const prescribed = flag(i, "prescribedShare", true);
  const withinLimit = flag(i, "withinVestingLimit", true);

  const benefit = Math.max(0, (i.fmv - i.strike) * i.options);
  const rate = valueAt(OPTION_DEDUCTION_RATE, i.exerciseDate, 0.5);

  const dOk = strikeOk && prescribed && armsLength && (ccpc || withinLimit);
  const heldTwoYears = Boolean(ccpc && armsLength && i.saleDate && i.saleDate >= twoYearsAfter(i.exerciseDate));
  const deductionApplies = dOk || heldTwoYears;
  const deduction = deductionApplies ? benefit * rate : 0;
  const taxable = benefit - deduction;
  const tax = Math.round(taxable * (i.marginalRatePct / 100) * 100) / 100;

  const deferred = ccpc && armsLength;
  const taxYearDate = deferred ? i.saleDate ?? null : i.exerciseDate;
  const taxDueBy = taxYearDate ? april30After(taxYearDate) : null;
  const withheldNow = deferred ? 0 : tax;

  const checks = [
    { label: "Exercise price at least the share value at grant (s.110(1)(d))", ok: strikeOk },
    { label: "Prescribed shares (ordinary common shares)", ok: prescribed },
    { label: "Employee deals at arm's length with the employer", ok: armsLength },
    { label: ccpc ? "CCPC: $200,000 vesting limit does not apply" : "Within the $200,000 annual vesting limit (or employer under $500M revenue)", ok: ccpc || withinLimit },
  ];
  if (ccpc) checks.push({ label: "CCPC shares held at least two years after exercise (s.110(1)(d.1))", ok: heldTwoYears });

  const notes = [
    "Estimate only. Federal rules; confirm with a Canadian CPA before acting.",
    deferred
      ? "CCPC option: the benefit is taxed in the year the shares are sold (ITA s.7(1.1)); nothing is withheld at exercise."
      : "Non-CCPC option: the benefit is taxed in the year of exercise; the employer withholds income tax and CPP (not EI).",
    "Reported on the T4 with codes 38 (benefit), 39 (s.110(1)(d) deduction) or 41 (s.110(1)(d.1) deduction). Quebec residents also get an RL-1 and Quebec's deduction can differ.",
  ];
  if (!dOk && !heldTwoYears) notes.push("No 50% deduction assumed: one of the s.110(1)(d) conditions is not confirmed.");
  if (i.exerciseDate >= "2026-11-05") notes.push("Budget 2026 proposals (Canada Growth Incentive) are not law and are not applied.");

  return {
    taxable: Math.round(taxable * 100) / 100,
    tax,
    withheldNow,
    deferred,
    taxDueBy,
    netCashToExercise: Math.round((i.strike * i.options + withheldNow) * 100) / 100,
    checks,
    notes,
  };
}

/**
 * Non-qualified designation (ITA s.110(1.4)-(1.9)): the employer notifies the employee in writing within 30 days
 * after the option agreement, and the CRA in prescribed form (T2 Schedule 59) by its filing-due date for that year.
 */
export function nonQualifiedEmployeeNoticeDue(grantDate: string): string {
  const [y, m, d] = parts(grantDate);
  const t = new Date(Date.UTC(y, m - 1, d + 30));
  return t.toISOString().slice(0, 10);
}

/** Options vesting in one calendar year that exceed the $200,000 limit (by FMV at grant). Pure helper for the equity tools. */
export function vestingLimitExcess(vestingsInYear: { options: number; fmvAtGrant: number }[], onDate: string): number {
  const limit = valueAt(NON_CCPC_VESTING_LIMIT, onDate, 200_000);
  const total = vestingsInYear.reduce((s, v) => s + v.options * v.fmvAtGrant, 0);
  return Math.max(0, total - limit);
}

/** Internal: exported for tests. */
export const _internal = { twoYearsAfter, april30After };
