import { assertNonNeg, money } from "./math";

/**
 * ESOP exercise: perquisite tax and TDS estimate (India, Income-tax Act 2025).
 *
 * Perquisite = (FMV on exercise date − exercise price) × shares allotted. FMV for an unlisted company is a
 * merchant banker's valuation dated not more than 180 days before the exercise (Income-tax Rules 2026,
 * Rule 15(6)(d)). The employer deducts TDS on it as salary at the employee's slab rate.
 *
 * Eligible start-ups (DPIIT recognised and holding the inter-ministerial board certificate for the start-up
 * tax holiday, old s.80-IAC) let employees defer that tax. It becomes due within 14 days of the earliest of:
 *   - 60 months from the end of the tax year of allotment (the old Act said 48 months from the end of the
 *     assessment year, which is the same date),
 *   - the date the employee sells the shares,
 *   - the date the employee leaves the company.
 * Tax is computed at the rates of the year of exercise.
 */
export interface ExerciseTaxInput {
  options: number;
  strikeInr: number;
  fmvInr: number;
  exerciseDate: string;
  /** Employee's marginal rate incl. surcharge and 4% cess, percent. 31.2 = 30% + cess. */
  marginalRatePct: number;
  /** Company is DPIIT-recognised with the IMB start-up certificate. */
  eligibleStartup: boolean;
  /** Valuation report date, to check the 180-day window. */
  valuationDate?: string | null;
  saleDate?: string | null;
  leavingDate?: string | null;
}

export interface ExerciseTaxResult {
  exercisePriceInr: number;
  perquisiteInr: number;
  taxInr: number;
  /** TDS the employer deducts now (0 when deferred). */
  tdsNowInr: number;
  deferred: boolean;
  /** Last date of the 60-month window. */
  deferralEndsOn: string | null;
  /** Earliest trigger, and the date tax must be paid (14 days later). */
  deferralTrigger: "window" | "sale" | "leaving" | null;
  taxDueBy: string | null;
  netCashToExerciseInr: number;
  checks: { label: string; ok: boolean }[];
}

const addDays = (iso: string, d: number) => {
  const t = new Date(`${iso}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + d);
  return t.toISOString().slice(0, 10);
};

/** Indian tax year runs 1 April to 31 March. Returns the 31 March that ends the tax year containing `iso`. */
export function taxYearEnd(iso: string): string {
  const [y, m] = iso.split("-").map(Number) as [number, number];
  return `${m >= 4 ? y + 1 : y}-03-31`;
}

export function exerciseTax(input: ExerciseTaxInput): ExerciseTaxResult {
  assertNonNeg("options", input.options);
  assertNonNeg("strikeInr", input.strikeInr);
  assertNonNeg("fmvInr", input.fmvInr);
  if (!(input.marginalRatePct >= 0 && input.marginalRatePct <= 50)) throw new RangeError("Tax rate must be between 0 and 50%");
  const exercisePriceInr = money(input.options * input.strikeInr);
  const perquisiteInr = money(Math.max(0, input.fmvInr - input.strikeInr) * input.options);
  const taxInr = Math.round((perquisiteInr * input.marginalRatePct) / 100);
  const checks: ExerciseTaxResult["checks"] = [];
  if (input.valuationDate) {
    const age = Math.round((Date.parse(input.exerciseDate) - Date.parse(input.valuationDate)) / 86_400_000);
    checks.push({ label: `Valuation is ${age} days old on the exercise date (limit 180)`, ok: age >= 0 && age <= 180 });
  } else {
    checks.push({ label: "Add a merchant banker valuation dated within 180 days", ok: false });
  }
  if (input.fmvInr < input.strikeInr) checks.push({ label: "FMV is below the exercise price, so there is no perquisite", ok: true });

  let deferralEndsOn: string | null = null;
  let trigger: ExerciseTaxResult["deferralTrigger"] = null;
  let taxDueBy: string | null = null;
  const deferred = input.eligibleStartup && taxInr > 0;
  if (deferred) {
    const end = taxYearEnd(input.exerciseDate);
    deferralEndsOn = `${Number(end.slice(0, 4)) + 5}-03-31`;
    const candidates: { d: string; t: NonNullable<ExerciseTaxResult["deferralTrigger"]> }[] = [{ d: deferralEndsOn, t: "window" }];
    if (input.saleDate) candidates.push({ d: input.saleDate, t: "sale" });
    if (input.leavingDate) candidates.push({ d: input.leavingDate, t: "leaving" });
    const first = candidates.reduce((a, c) => (c.d < a.d ? c : a));
    trigger = first.t;
    taxDueBy = addDays(first.d, 14);
  }
  const tdsNowInr = deferred ? 0 : taxInr;
  return {
    exercisePriceInr,
    perquisiteInr,
    taxInr,
    tdsNowInr,
    deferred,
    deferralEndsOn,
    deferralTrigger: trigger,
    taxDueBy,
    netCashToExerciseInr: money(exercisePriceInr + tdsNowInr),
    checks,
  };
}
