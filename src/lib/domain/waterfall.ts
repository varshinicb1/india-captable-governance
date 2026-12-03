import type { Instrument } from "./types";
import { assertNonNeg, money } from "./math";

export interface WaterfallPayout {
  holder: string;
  series: string;
  kind: string;
  /** What the holder elected / how paid. */
  treatment: string;
  amountInr: number;
  pctOfProceeds: number;
}

export interface WaterfallResult {
  exitEquityValueInr: number;
  obligationsPaidInr: number;
  distributedInr: number;
  payouts: WaterfallPayout[];
  pricePerCommonShareInr: number;
  /** Difference between proceeds available and sum of rounded payouts (rounding to paise). */
  roundingResidualInr: number;
  assumptions: string[];
  warnings: string[];
}

export interface WaterfallScenarioRow {
  exitValueInr: number;
  pricePerCommonShareInr: number;
  founderPayoutInr: number;
  investorPayoutInr: number;
  employeeAdvisorPayoutInr: number;
  obligationsPaidInr: number;
}

interface Pref {
  i: Instrument;
  asConv: number;
  prefAmount: number;
  converts: boolean;
}

interface Opt {
  i: Instrument;
  units: number;
  exercised: boolean;
}

export function exitWaterfall(instruments: Instrument[], exitValueInr: number): WaterfallResult {
  assertNonNeg("exitValueInr", exitValueInr);
  const warnings: string[] = [];
  const payouts = new Map<string, WaterfallPayout>();
  const pay = (i: Instrument, treatment: string, amt: number) => {
    const p = payouts.get(i.id) ?? { holder: i.holder, series: i.series, kind: i.kind, treatment, amountInr: 0, pctOfProceeds: 0 };
    p.amountInr += amt;
    p.treatment = treatment;
    payouts.set(i.id, p);
  };

  let remaining = exitValueInr;

  // 1. Contractual revenue-share obligations: debt-like, paid first (pro rata if short).
  const rs = instruments.filter((i) => i.kind === "rev_share");
  const rsDue = rs.map((i) => ({ i, due: Math.max(0, i.investedInr * i.liqMultiple - i.paidToDateInr) }));
  const rsTotal = rsDue.reduce((a, r) => a + r.due, 0);
  const rsPaid = Math.min(rsTotal, remaining);
  for (const r of rsDue) pay(r.i, "contractual obligation (outstanding cap)", rsTotal > 0 ? (r.due / rsTotal) * rsPaid : 0);
  remaining -= rsPaid;
  if (rsPaid < rsTotal) warnings.push("Exit value does not cover outstanding revenue-share obligations.");

  // 2. Build participants.
  const prefs: Pref[] = instruments
    .filter((i) => i.kind === "ccps")
    .map((i) => ({ i, asConv: i.shares * (i.conversionRatio || 1), prefAmount: i.investedInr * i.liqMultiple, converts: false }));
  const commons = instruments.filter((i) => i.kind === "equity");
  const opts: Opt[] = instruments
    .filter((i) => i.kind === "esop_grant" || i.kind === "phantom" || i.kind === "sar" || i.kind === "warrant")
    .map((i) => ({ i, units: i.shares, exercised: false }));
  const commonShares = commons.reduce((a, c) => a + c.shares, 0);

  const distribute = (cash: number) => {
    // Preference stage for non-converting prefs, by seniority.
    const prefPaid = new Map<string, number>();
    let left = cash;
    const ranks = [...new Set(prefs.filter((p) => !p.converts).map((p) => p.i.seniority))].sort((a, b) => a - b);
    for (const r of ranks) {
      const tier = prefs.filter((p) => !p.converts && p.i.seniority === r);
      const need = tier.reduce((a, p) => a + p.prefAmount, 0);
      const paid = Math.min(need, left);
      for (const p of tier) prefPaid.set(p.i.id, need > 0 ? (p.prefAmount / need) * paid : 0);
      left -= paid;
    }
    // Residual stage: common + converting prefs + participating prefs + exercised options (exercise cash added).
    const exerciseCash = opts.filter((o) => o.exercised).reduce((a, o) => a + o.units * o.i.strikeInr, 0);
    const pool = left + exerciseCash;
    const capped = new Map<string, number>(); // id -> residual amount fixed by cap
    let priceCommon = 0;
    for (let guard = 0; guard < 50; guard++) {
      let sh = commonShares;
      for (const p of prefs) {
        const takesResidual = p.converts || p.i.participating;
        if (takesResidual && !capped.has(p.i.id)) sh += p.asConv;
      }
      for (const o of opts) if (o.exercised) sh += o.units;
      const fixed = [...capped.values()].reduce((a, b) => a + b, 0);
      priceCommon = sh > 0 ? Math.max(0, pool - fixed) / sh : 0;
      let changed = false;
      for (const p of prefs) {
        const cap = p.i.participationCapMultiple;
        if (p.i.participating && !p.converts && cap > 0 && !capped.has(p.i.id)) {
          const total = (prefPaid.get(p.i.id) ?? 0) + p.asConv * priceCommon;
          const maxTotal = p.i.investedInr * cap;
          if (total > maxTotal + 1e-9) {
            capped.set(p.i.id, Math.max(0, maxTotal - (prefPaid.get(p.i.id) ?? 0)));
            changed = true;
          }
        }
      }
      if (!changed) break;
    }
    return { prefPaid, capped, priceCommon, exerciseCash };
  };

  // 3. Find stable conversion / exercise decisions (monotone iteration from "nobody converts").
  let result = distribute(remaining);
  for (let guard = 0; guard < 100; guard++) {
    let changed = false;
    for (const p of prefs) {
      if (p.converts) continue;
      const holdsPref = result.prefPaid.get(p.i.id) ?? 0;
      const cappedPart = result.capped.get(p.i.id);
      const current = p.i.participating
        ? holdsPref + (cappedPart ?? p.asConv * result.priceCommon)
        : holdsPref;
      // Test conversion.
      p.converts = true;
      const test = distribute(remaining);
      const asConverted = p.asConv * test.priceCommon;
      p.converts = false;
      if (asConverted > current + 1e-9) {
        p.converts = true;
        result = distribute(remaining);
        changed = true;
      }
    }
    for (const o of opts) {
      if (o.exercised) continue;
      o.exercised = true;
      const test = distribute(remaining);
      if (test.priceCommon > o.i.strikeInr + 1e-12) {
        result = test;
        changed = true;
      } else o.exercised = false;
    }
    // Un-exercise if price fell below strike.
    for (const o of opts) {
      if (o.exercised && result.priceCommon <= o.i.strikeInr) {
        o.exercised = false;
        result = distribute(remaining);
        changed = true;
      }
    }
    if (!changed) break;
  }

  // 4. Record payouts.
  for (const p of prefs) {
    const pp = result.prefPaid.get(p.i.id) ?? 0;
    if (p.converts) pay(p.i, "converts to equity", p.asConv * result.priceCommon);
    else if (p.i.participating) {
      const resid = result.capped.get(p.i.id) ?? p.asConv * result.priceCommon;
      pay(p.i, result.capped.has(p.i.id) ? "preference + participation (capped)" : "preference + participation", pp + resid);
    } else pay(p.i, "takes liquidation preference", pp);
  }
  for (const c of commons) pay(c, "common", c.shares * result.priceCommon);
  for (const o of opts) {
    const cashSettled = o.i.kind === "phantom" || o.i.kind === "sar";
    const what = o.i.kind === "sar" ? "SARs" : o.i.kind === "phantom" ? "phantom" : o.i.kind === "warrant" ? "warrants" : "options";
    if (o.exercised) pay(o.i, cashSettled ? `${what} cash settlement` : `${what} exercised (net of strike)`, o.units * (result.priceCommon - o.i.strikeInr));
    else pay(o.i, `${what}: out of the money${cashSettled ? "" : " / not exercised"}`, 0);
  }

  const list = [...payouts.values()].map((p) => ({ ...p, amountInr: money(p.amountInr) }));
  const distributed = list.reduce((a, p) => a + p.amountInr, 0);
  for (const p of list) p.pctOfProceeds = exitValueInr > 0 ? (p.amountInr / exitValueInr) * 100 : 0;
  list.sort((a, b) => b.amountInr - a.amountInr);

  const unallocated = instruments.filter((i) => i.kind === "esop_pool").reduce((a, i) => a + i.shares, 0);
  if (unallocated > 0) warnings.push(`${unallocated.toLocaleString("en-IN")} unallocated pool options receive nothing (not granted).`);
  if (instruments.some((i) => i.kind === "ccd" || i.kind === "isafe"))
    warnings.push("Unconverted CCDs/iSAFEs are excluded from this waterfall; model a round to convert them first.");
  if (exitValueInr === 0) warnings.push("Zero exit value: nothing to distribute.");

  return {
    exitEquityValueInr: exitValueInr,
    obligationsPaidInr: money(rsPaid),
    distributedInr: money(distributed),
    payouts: list,
    pricePerCommonShareInr: Math.round(result.priceCommon * 10000) / 10000,
    roundingResidualInr: money(exitValueInr - distributed),
    warnings,
    assumptions: [
      "Exit value is net equity proceeds available to shareholders (after debt, fees, escrow, and company-level taxes).",
      "Revenue-share agreements are treated as debt-like contractual obligations for their outstanding capped amount and paid first.",
      "Non-participating preferred holders rationally elect the higher of liquidation preference or as-converted value; participating holders take preference plus pro-rata residual, subject to any cap.",
      "Options are exercised only when common share value exceeds strike price; payouts are shown net of strike. Phantom units are cash-settled net of base price. All granted options are assumed fully accelerated/vested on exit.",
      "Seniority: lower rank is paid first; equal rank is pari passu pro rata to preference amount. Payouts are rounded to INR paise (2dp); residual is explicitly reported.",
      "Illustrative only. Tax (capital gains, TDS), escrow, drag-along, and bespoke SHA waterfall clauses are not modelled.",
    ],
  };
}

export function exitWaterfallScenarios(instruments: Instrument[], exitValuesInr: number[]): WaterfallScenarioRow[] {
  const byId = new Map(instruments.map((i) => [i.id, i]));
  return exitValuesInr.map((exitValueInr) => {
    const res = exitWaterfall(instruments, exitValueInr);
    let founderPayoutInr = 0;
    let investorPayoutInr = 0;
    let employeeAdvisorPayoutInr = 0;
    for (const p of res.payouts) {
      if (p.kind === "rev_share") continue;
      // Find matching holderType from instruments
      const match = [...byId.values()].find((i) => i.holder === p.holder && i.series === p.series && i.kind === p.kind);
      if (match?.holderType === "founder") founderPayoutInr += p.amountInr;
      else if (match?.holderType === "investor") investorPayoutInr += p.amountInr;
      else employeeAdvisorPayoutInr += p.amountInr;
    }
    return {
      exitValueInr,
      pricePerCommonShareInr: res.pricePerCommonShareInr,
      founderPayoutInr: money(founderPayoutInr),
      investorPayoutInr: money(investorPayoutInr),
      employeeAdvisorPayoutInr: money(employeeAdvisorPayoutInr),
      obligationsPaidInr: res.obligationsPaidInr,
    };
  });
}
