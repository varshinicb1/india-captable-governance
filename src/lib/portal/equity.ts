/**
 * Employee and investor equity portal: the numbers one holder may see about their own grants and shares.
 *
 * Pure (no I/O) so it can be unit-tested and reused in the browser for the "what is my equity worth"
 * calculator. The server decides WHICH instruments are passed in (only the signed-in holder's own);
 * nothing here may be trusted to filter by holder.
 */
import { DEFAULT_SCHEDULE, vestingStatus, type VestingSchedule, type VestingStatus } from "@/lib/capital/vesting";

export interface PortalInstrument {
  id: string;
  kind: string;
  series: string;
  shares: number;
  vestedShares: number;
  strikeInr: number;
  investedInr: number;
  issueDate: string | null;
  conversionRatio?: number;
}

export interface ExerciseRecord {
  series: string;
  options: number;
  date: string;
  strikeInr?: number;
  fmvInr?: number;
}

/** Indian financial year label (April to March) for a date, like "FY 2026-27". */
export function financialYear(iso: string): string {
  const [y, m] = iso.slice(0, 7).split("-").map(Number) as [number, number];
  const start = m >= 4 ? y : y - 1;
  return `FY ${start}-${String((start + 1) % 100).padStart(2, "0")}`;
}

export interface TaxYearRow {
  fy: string;
  exercises: { date: string; series: string; options: number; strikeInr: number; fmvInr: number; perquisiteInr: number }[];
  perquisiteInr: number;
}

/**
 * Perquisite on exercise (Form 12BA inputs): (FMV on exercise date − exercise price) × shares, taxed as salary
 * in the year of exercise. Grouped by financial year, newest first.
 */
export function taxStatements(exercises: ExerciseRecord[]): TaxYearRow[] {
  const byFy = new Map<string, TaxYearRow>();
  for (const e of exercises) {
    const strike = e.strikeInr ?? 0;
    const fmv = e.fmvInr ?? 0;
    const perq = Math.max(0, fmv - strike) * Math.max(0, e.options);
    const fy = financialYear(e.date);
    const row = byFy.get(fy) ?? { fy, exercises: [], perquisiteInr: 0 };
    row.exercises.push({ date: e.date, series: e.series, options: e.options, strikeInr: strike, fmvInr: fmv, perquisiteInr: perq });
    row.perquisiteInr += perq;
    byFy.set(fy, row);
  }
  return [...byFy.values()].sort((a, b) => b.fy.localeCompare(a.fy));
}

export type PriceBasis = "fmv_report" | "last_round" | "none";

export interface SharePrice {
  perShareInr: number;
  basis: PriceBasis;
  asOf: string | null;
}

/**
 * Value of one equity share for the portal. A registered valuer's FMV report is the best basis
 * (it is what perquisite tax uses); without one we fall back to the latest round valuation divided
 * by fully diluted shares. Either way it is an estimate, never an offer to buy.
 */
export function sharePrice(input: {
  latestFmvPerShareInr?: number | null;
  latestFmvDate?: string | null;
  latestValuationInr: number;
  totalFdShares: number;
}): SharePrice {
  if (input.latestFmvPerShareInr && input.latestFmvPerShareInr > 0) {
    return { perShareInr: input.latestFmvPerShareInr, basis: "fmv_report", asOf: input.latestFmvDate ?? null };
  }
  if (input.latestValuationInr > 0 && input.totalFdShares > 0) {
    return { perShareInr: input.latestValuationInr / input.totalFdShares, basis: "last_round", asOf: null };
  }
  return { perShareInr: 0, basis: "none", asOf: null };
}

/** Gain on options: units × (price − strike), never negative (an underwater option is worth nothing to exercise). */
export function optionGain(units: number, perShareInr: number, strikeInr: number): number {
  return Math.max(0, units) * Math.max(0, perShareInr - strikeInr);
}

export interface VestPoint {
  date: string;
  cumulative: number;
}

function addMonths(iso: string, months: number): string {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number) as [number, number, number];
  const total = m - 1 + months;
  const year = y + Math.floor(total / 12);
  const month = ((total % 12) + 12) % 12;
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(d, last))).toISOString().slice(0, 10);
}

/** Every vesting date with the cumulative units vested on it (start, cliff, then each step). */
export function vestingTimeline(granted: number, s: VestingSchedule): VestPoint[] {
  const total = Math.max(1, s.totalMonths);
  const out: VestPoint[] = [{ date: s.startDate.slice(0, 10), cumulative: 0 }];
  let last = 0;
  for (let m = 1; m <= total; m += 1) {
    if (m < s.cliffMonths) continue;
    const stepped = Math.min(total, Math.floor(m / s.frequencyMonths) * s.frequencyMonths);
    // The last tranche vests at the end of the schedule even when the length isn't a multiple of the frequency.
    const v = m >= total ? granted : Math.floor((granted * stepped) / total);
    if (v > last) {
      out.push({ date: addMonths(s.startDate, m), cumulative: v });
      last = v;
    }
  }
  return out;
}

/**
 * The terms an employee accepts. If any of these change after acceptance (more options, new strike,
 * different schedule) the old acceptance no longer covers the grant and it must be accepted again.
 */
export function grantTermsFingerprint(g: {
  id: string;
  series: string;
  granted: number;
  strikeInr: number;
  schedule: VestingSchedule;
}): string {
  const s = g.schedule;
  return [
    "grant-v1",
    g.id,
    g.series,
    Math.round(g.granted),
    g.strikeInr.toFixed(4),
    s.startDate.slice(0, 10),
    s.totalMonths,
    s.cliffMonths,
    s.frequencyMonths,
  ].join("|");
}

export interface PortalGrant extends VestingStatus {
  id: string;
  series: string;
  granted: number;
  strikeInr: number;
  grantDate: string | null;
  schedule: VestingSchedule;
  customSchedule: boolean;
  exercised: number;
  exercisable: number;
  timeline: VestPoint[];
  vestedGainInr: number;
  totalGainInr: number;
  fingerprint: string;
}

export interface PortalShareHolding {
  id: string;
  kind: string;
  series: string;
  shares: number;
  investedInr: number;
  valueInr: number;
  /** CCDs and SAFEs: money in, shares only once they convert in a priced round. */
  pendingConversion: boolean;
}

export interface HolderEquity {
  grants: PortalGrant[];
  exercises: ExerciseRecord[];
  shares: PortalShareHolding[];
  price: SharePrice;
  totals: {
    optionsGranted: number;
    optionsVested: number;
    optionsExercisable: number;
    vestedGainInr: number;
    totalGainInr: number;
    sharesHeld: number;
    sharesValueInr: number;
    investedInr: number;
    /** Share of the company on a fully diluted basis, in percent. */
    fdPct: number;
  };
}

const OPTION_KINDS = new Set(["esop_grant"]);

/**
 * Builds one holder's portal view. `instruments` MUST already be limited to this holder by the caller.
 * `schedules` are custom vesting schedules recorded for this holder (by series); `exercises` are their
 * recorded ESOP exercises.
 */
export function buildHolderEquity(input: {
  instruments: PortalInstrument[];
  schedules: { series: string; schedule: VestingSchedule }[];
  exercises: ExerciseRecord[];
  price: SharePrice;
  totalFdShares: number;
  today: string;
}): HolderEquity {
  const { price, today } = input;
  const scheduleBySeries = new Map(input.schedules.map((s) => [s.series, s.schedule]));
  const exercisedBySeries = new Map<string, number>();
  for (const e of input.exercises) exercisedBySeries.set(e.series, (exercisedBySeries.get(e.series) ?? 0) + Math.max(0, e.options));

  const grants: PortalGrant[] = [];
  const shares: PortalShareHolding[] = [];
  for (const i of input.instruments) {
    if (OPTION_KINDS.has(i.kind)) {
      if (i.shares <= 0) continue;
      const own = scheduleBySeries.get(i.series);
      const schedule: VestingSchedule = own ?? { ...DEFAULT_SCHEDULE, startDate: i.issueDate ?? today };
      const st = vestingStatus(i.shares, schedule, today);
      const exercised = Math.min(st.vestedAsOf, exercisedBySeries.get(i.series) ?? 0);
      const exercisable = Math.max(0, st.vestedAsOf - exercised);
      grants.push({
        ...st,
        id: i.id,
        series: i.series,
        granted: i.shares,
        strikeInr: i.strikeInr,
        grantDate: i.issueDate,
        schedule,
        customSchedule: Boolean(own),
        exercised,
        exercisable,
        timeline: vestingTimeline(i.shares, schedule),
        vestedGainInr: optionGain(exercisable, price.perShareInr, i.strikeInr),
        totalGainInr: optionGain(i.shares - exercised, price.perShareInr, i.strikeInr),
        fingerprint: grantTermsFingerprint({ id: i.id, series: i.series, granted: i.shares, strikeInr: i.strikeInr, schedule }),
      });
    } else if (i.kind !== "esop_pool") {
      const asConverted = i.kind === "equity" || i.kind === "phantom" ? i.shares : i.kind === "ccps" ? i.shares * (i.conversionRatio || 1) : 0;
      if (asConverted <= 0 && i.investedInr <= 0) continue;
      shares.push({
        id: i.id,
        kind: i.kind,
        series: i.series,
        shares: asConverted,
        investedInr: i.investedInr,
        valueInr: asConverted * price.perShareInr,
        pendingConversion: asConverted <= 0,
      });
    }
  }

  const sum = <T,>(xs: T[], f: (x: T) => number) => xs.reduce((a, x) => a + f(x), 0);
  const optionsGranted = sum(grants, (g) => g.granted);
  // Phantom units are cash-settled: they have a value but are not shares in the company.
  const sharesHeld = sum(shares.filter((s) => s.kind !== "phantom"), (s) => s.shares);
  const fdUnits = sharesHeld + sum(grants, (g) => g.granted - g.exercised);
  return {
    grants,
    exercises: input.exercises,
    shares,
    price,
    totals: {
      optionsGranted,
      optionsVested: sum(grants, (g) => g.vestedAsOf),
      optionsExercisable: sum(grants, (g) => g.exercisable),
      vestedGainInr: sum(grants, (g) => g.vestedGainInr),
      totalGainInr: sum(grants, (g) => g.totalGainInr),
      sharesHeld,
      sharesValueInr: sum(shares, (s) => s.valueInr),
      investedInr: sum(shares, (s) => s.investedInr),
      fdPct: input.totalFdShares > 0 ? (fdUnits / input.totalFdShares) * 100 : 0,
    },
  };
}

/**
 * "What is my equity worth" at an exit valuation. Simple pro-rata on fully diluted shares, before
 * investor preferences and taxes, so it is labelled as an estimate in the UI.
 */
export function exitScenario(input: {
  exitValuationInr: number;
  totalFdShares: number;
  options: { units: number; strikeInr: number }[];
  shares: number;
}) {
  const perShare = input.totalFdShares > 0 ? Math.max(0, input.exitValuationInr) / input.totalFdShares : 0;
  const optionsValue = input.options.reduce((a, o) => a + optionGain(o.units, perShare, o.strikeInr), 0);
  const exerciseCost = input.options.reduce((a, o) => a + (perShare > o.strikeInr ? o.units * o.strikeInr : 0), 0);
  return { perShareInr: perShare, optionsValueInr: optionsValue, sharesValueInr: input.shares * perShare, exerciseCostInr: exerciseCost };
}

export type AcceptanceState = "accepted" | "pending" | "terms_changed";

/** Whether a grant is accepted, still waiting, or was accepted on terms that have since changed. */
export function acceptanceState(
  grant: { id: string; fingerprintHash: string },
  acceptances: { instrumentId: string; termsHash: string }[],
): AcceptanceState {
  const mine = acceptances.filter((a) => a.instrumentId === grant.id);
  if (mine.some((a) => a.termsHash === grant.fingerprintHash)) return "accepted";
  return mine.length > 0 ? "terms_changed" : "pending";
}
