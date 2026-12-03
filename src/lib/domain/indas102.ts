import { assertNonNeg, money, roundTo } from "./math";

/**
 * ESOP expense for auditors (Ind AS 102, equity-settled).
 *
 * Fair value per option at grant: Black-Scholes-Merton with a continuous dividend yield.
 *   d1 = [ln(S/K) + (r − q + σ²/2)T] / (σ√T),  d2 = d1 − σ√T
 *   C  = S·e^(−qT)·N(d1) − K·e^(−rT)·N(d2)
 * Graded vesting: each tranche is its own award and its cost is spread evenly from grant date to its own
 * vesting date (Ind AS 102 IG11), which front-loads the expense. Expected forfeitures reduce the number of
 * options expected to vest. The result is a valuation working, not bookkeeping.
 */

/** Standard normal CDF, W. J. Cody / Hart double-precision rational approximation (West, 2005). */
export function normCdf(x: number): number {
  const z = Math.abs(x);
  let c: number;
  if (z > 37) c = 0;
  else {
    const e = Math.exp((-z * z) / 2);
    if (z < 7.07106781186547) {
      let n = 3.52624965998911e-2 * z + 0.700383064443688;
      n = n * z + 6.37396220353165;
      n = n * z + 33.912866078383;
      n = n * z + 112.079291497871;
      n = n * z + 221.213596169931;
      n = n * z + 220.206867912376;
      let d = 8.83883476483184e-2 * z + 1.75566716318264;
      d = d * z + 16.064177579207;
      d = d * z + 86.7807322029461;
      d = d * z + 296.564248779674;
      d = d * z + 637.333633378831;
      d = d * z + 793.826512519948;
      d = d * z + 440.413735824752;
      c = (e * n) / d;
    } else {
      let b = z + 0.65;
      b = z + 4 / b;
      b = z + 3 / b;
      b = z + 2 / b;
      b = z + 1 / b;
      c = e / b / 2.506628274631;
    }
  }
  return x > 0 ? 1 - c : c;
}

export interface BlackScholesInput {
  /** FMV per share on grant date. */
  spotInr: number;
  strikeInr: number;
  /** Expected life in years. */
  years: number;
  /** Annual volatility, percent. */
  volatilityPct: number;
  /** Risk-free rate (government bond yield for the expected life), percent. */
  riskFreePct: number;
  dividendYieldPct: number;
}

export function blackScholesCall(i: BlackScholesInput): number {
  assertNonNeg("spotInr", i.spotInr);
  assertNonNeg("strikeInr", i.strikeInr);
  assertNonNeg("years", i.years);
  assertNonNeg("volatilityPct", i.volatilityPct);
  const S = i.spotInr;
  const K = i.strikeInr;
  const T = i.years;
  const r = i.riskFreePct / 100;
  const q = i.dividendYieldPct / 100;
  const v = i.volatilityPct / 100;
  if (S === 0) return 0;
  if (K === 0) return roundTo(S * Math.exp(-q * T), 4);
  if (T === 0 || v === 0) return roundTo(Math.max(0, S * Math.exp(-q * T) - K * Math.exp(-r * T)), 4);
  const sq = v * Math.sqrt(T);
  const d1 = (Math.log(S / K) + (r - q + (v * v) / 2) * T) / sq;
  const d2 = d1 - sq;
  return roundTo(S * Math.exp(-q * T) * normCdf(d1) - K * Math.exp(-r * T) * normCdf(d2), 4);
}

export interface Tranche {
  vestDate: string;
  options: number;
}

export interface ExpenseInput {
  grantDate: string;
  tranches: Tranche[];
  fairValuePerOptionInr: number;
  /** Expected annual forfeiture (employees leaving before vesting), percent. */
  annualForfeiturePct: number;
}

export interface ExpenseYear {
  /** e.g. "FY 2026-27" */
  label: string;
  yearEnd: string;
  expenseInr: number;
  cumulativeInr: number;
}

const DAY = 86_400_000;
const ms = (iso: string) => Date.parse(`${iso}T00:00:00Z`);

/** Expense per Indian financial year (April–March), graded attribution. Totals are rounded to the rupee. */
export function esopExpenseSchedule(i: ExpenseInput): { totalFairValueInr: number; years: ExpenseYear[] } {
  assertNonNeg("fairValuePerOptionInr", i.fairValuePerOptionInr);
  if (!(i.annualForfeiturePct >= 0 && i.annualForfeiturePct < 100)) throw new RangeError("Forfeiture must be 0 to 99%");
  const g = ms(i.grantDate);
  const tr = i.tranches
    .filter((t) => t.options > 0)
    .map((t) => {
      const end = ms(t.vestDate);
      if (end <= g) throw new RangeError("Each vesting date must be after the grant date");
      const yrs = (end - g) / (365 * DAY);
      const expected = t.options * Math.pow(1 - i.annualForfeiturePct / 100, yrs);
      return { start: g, end, cost: expected * i.fairValuePerOptionInr };
    });
  if (tr.length === 0) return { totalFairValueInr: 0, years: [] };
  const lastEnd = Math.max(...tr.map((t) => t.end));
  const firstFyEndYear = (() => {
    const d = new Date(g);
    return d.getUTCMonth() >= 3 ? d.getUTCFullYear() + 1 : d.getUTCFullYear();
  })();
  const years: ExpenseYear[] = [];
  let cumulative = 0;
  let cumulativeRounded = 0;
  for (let y = firstFyEndYear; ; y++) {
    const fyStart = ms(`${y - 1}-04-01`);
    const fyEnd = ms(`${y}-03-31`) + DAY; // exclusive
    let amt = 0;
    for (const t of tr) {
      const a = Math.max(fyStart, t.start);
      const b = Math.min(fyEnd, t.end);
      if (b > a) amt += (t.cost * (b - a)) / (t.end - t.start);
    }
    cumulative += amt;
    // Round the running total, then difference it, so the years add up exactly to the rounded total.
    const rounded = Math.round(cumulative);
    years.push({ label: `FY ${y - 1}-${String(y).slice(2)}`, yearEnd: `${y}-03-31`, expenseInr: rounded - cumulativeRounded, cumulativeInr: rounded });
    cumulativeRounded = rounded;
    if (fyEnd >= lastEnd) break;
  }
  return { totalFairValueInr: money(tr.reduce((a, t) => a + t.cost, 0)), years };
}

/** Tranches for a standard schedule: `totalMonths` with a cliff, vesting every `frequencyMonths`. */
export function tranchesFor(grantDate: string, options: number, totalMonths: number, cliffMonths: number, frequencyMonths: number): Tranche[] {
  const add = (m: number) => {
    const [y, mo, d] = grantDate.split("-").map(Number) as [number, number, number];
    const t = mo - 1 + m;
    const year = y + Math.floor(t / 12);
    const month = t % 12;
    const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    return new Date(Date.UTC(year, month, Math.min(d, last))).toISOString().slice(0, 10);
  };
  const out: Tranche[] = [];
  let vestedSoFar = 0;
  for (let m = frequencyMonths; m <= totalMonths; m += frequencyMonths) {
    if (m < cliffMonths) continue;
    const cum = Math.floor((options * m) / totalMonths);
    if (cum > vestedSoFar) out.push({ vestDate: add(m), options: cum - vestedSoFar });
    vestedSoFar = cum;
  }
  if (vestedSoFar < options) out.push({ vestDate: add(totalMonths), options: options - vestedSoFar });
  return out;
}
