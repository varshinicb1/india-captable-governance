import type { Instrument } from "./types";
import { assertNonNeg, money } from "./math";

/**
 * Per-class terms the cap table row can't hold by itself, keyed by series:
 * - Differential voting rights (Companies (Share Capital and Debentures) Rules, Rule 4): votes per share.
 *   DVR shares may carry at most 74% of the total voting power.
 * - Partly-paid shares: amount called and paid per share. Voting on equity is in proportion to the share of
 *   paid-up equity capital (s.47(1)(b)); unpaid calls are "calls in arrears".
 * - Sweat equity (s.54, Rule 8): shares issued for know-how or services. Per year at most 15% of paid-up
 *   capital or ₹5 crore, whichever is higher; in total at most 25% of paid-up capital (a start-up may go to
 *   50% within 10 years of incorporation). Locked in for 3 years.
 * Preference shares (CCPS) vote only on resolutions that affect their rights (s.47(2)), so they carry no
 * general votes here.
 */
export interface ClassTerms {
  series: string;
  votesPerShare: number;
  /** Face value + premium payable per share. */
  issuePriceInr: number;
  /** Amount called up per share so far. */
  calledUpInr: number;
  /** Amount actually paid per share. */
  paidUpInr: number;
  sweat: boolean;
  /** Date of sweat issue, for the 3-year lock-in. */
  sweatIssuedOn?: string | null;
}

export interface VotingRow {
  holder: string;
  shares: number;
  votes: number;
  votingPct: number;
  economicPct: number;
}

export interface ClassReport {
  voting: VotingRow[];
  totalVotes: number;
  dvrVotingPct: number;
  calls: { series: string; shares: number; calledInr: number; paidInr: number; arrearsInr: number; uncalledInr: number }[];
  sweat: { series: string; shares: number; paidUpValueInr: number; lockInUntil: string | null }[];
  checks: { label: string; ok: boolean }[];
}

const addYears = (iso: string, y: number) => `${Number(iso.slice(0, 4)) + y}${iso.slice(4, 10)}`;

export function classReport(
  instruments: Instrument[],
  terms: ClassTerms[],
  company: { faceValueInr: number; incorporationYear: number; today: string; isStartup?: boolean },
): ClassReport {
  const fv = company.faceValueInr || 10;
  const bySeries = new Map(terms.map((t) => [t.series, t]));
  for (const t of terms) {
    assertNonNeg("votesPerShare", t.votesPerShare);
    assertNonNeg("paidUpInr", t.paidUpInr);
  }
  const equity = instruments.filter((i) => i.kind === "equity" && i.shares > 0);
  const totalEquity = equity.reduce((a, i) => a + i.shares, 0);

  // Paid-up fraction of face value drives voting weight for partly-paid shares.
  const weight = (i: Instrument) => {
    const t = bySeries.get(i.series);
    const votes = t ? t.votesPerShare : 1;
    const paidFrac = t && t.issuePriceInr > 0 ? Math.min(1, Math.min(t.paidUpInr, fv) / fv) : 1;
    return votes * paidFrac;
  };
  // The ordinary class is the one with the most shares; any class voting differently from it is a DVR class.
  const sharesBySeries = new Map<string, number>();
  for (const i of equity) sharesBySeries.set(i.series, (sharesBySeries.get(i.series) ?? 0) + i.shares);
  const ordinary = [...sharesBySeries.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  const ordinaryVotes = ordinary ? (bySeries.get(ordinary)?.votesPerShare ?? 1) : 1;
  const holders = new Map<string, { shares: number; votes: number }>();
  let dvrVotes = 0;
  for (const i of equity) {
    const v = i.shares * weight(i);
    const h = holders.get(i.holder) ?? { shares: 0, votes: 0 };
    h.shares += i.shares;
    h.votes += v;
    holders.set(i.holder, h);
    const t = bySeries.get(i.series);
    if ((t?.votesPerShare ?? 1) !== ordinaryVotes) dvrVotes += v;
  }
  const totalVotes = [...holders.values()].reduce((a, h) => a + h.votes, 0);
  const voting = [...holders.entries()]
    .map(([holder, h]) => ({
      holder,
      shares: h.shares,
      votes: h.votes,
      votingPct: totalVotes > 0 ? (h.votes / totalVotes) * 100 : 0,
      economicPct: totalEquity > 0 ? (h.shares / totalEquity) * 100 : 0,
    }))
    .sort((a, b) => b.votes - a.votes);

  const calls: ClassReport["calls"] = [];
  const sweat: ClassReport["sweat"] = [];
  let sweatPaidUp = 0;
  for (const t of terms) {
    const shares = equity.filter((i) => i.series === t.series).reduce((a, i) => a + i.shares, 0);
    if (shares === 0) continue;
    if (t.paidUpInr + 1e-9 < t.issuePriceInr) {
      calls.push({
        series: t.series,
        shares,
        calledInr: money(shares * t.calledUpInr),
        paidInr: money(shares * t.paidUpInr),
        arrearsInr: money(shares * Math.max(0, t.calledUpInr - t.paidUpInr)),
        uncalledInr: money(shares * Math.max(0, t.issuePriceInr - t.calledUpInr)),
      });
    }
    if (t.sweat) {
      sweatPaidUp += shares * fv;
      sweat.push({ series: t.series, shares, paidUpValueInr: money(shares * fv), lockInUntil: t.sweatIssuedOn ? addYears(t.sweatIssuedOn, 3) : null });
    }
  }
  const paidUpCapital = totalEquity * fv;
  const dvrVotingPct = totalVotes > 0 ? (dvrVotes / totalVotes) * 100 : 0;
  const checks: ClassReport["checks"] = [];
  if (dvrVotes > 0) checks.push({ label: `DVR shares carry ${dvrVotingPct.toFixed(1)}% of voting power (limit 74%, Rule 4)`, ok: dvrVotingPct <= 74 + 1e-9 });
  if (sweat.length > 0) {
    const young = company.isStartup !== false && Number(company.today.slice(0, 4)) - company.incorporationYear < 10;
    const cap = young ? 50 : 25;
    const pct = paidUpCapital > 0 ? (sweatPaidUp / paidUpCapital) * 100 : 0;
    checks.push({ label: `Sweat equity is ${pct.toFixed(1)}% of paid-up capital (limit ${cap}%${young ? " for a start-up in its first 10 years" : ""})`, ok: pct <= cap + 1e-9 });
  }
  for (const c of calls) if (c.arrearsInr > 0) checks.push({ label: `${c.series}: ₹${c.arrearsInr.toLocaleString("en-IN")} called but not paid (calls in arrears)`, ok: false });
  return { voting, totalVotes, dvrVotingPct, calls, sweat, checks };
}

/** Largest sweat equity issue allowed this year: the higher of 15% of paid-up capital and ₹5 crore (Rule 8(4)). */
export function sweatAnnualLimitInr(paidUpCapitalInr: number): number {
  return Math.max(0.15 * paidUpCapitalInr, 5e7);
}
