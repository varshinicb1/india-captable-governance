import type { Instrument } from "./types";
import { buildCapTable } from "./captable";
import { assertNonNeg, money, price, wholeSharesDown } from "./math";

export type PoolTiming = "pre_money" | "post_money";

export interface RoundInput {
  preMoneyInr: number;
  investmentInr: number;
  /** Target unallocated ESOP pool as % of post-money fully diluted. 0 = no top-up. */
  targetPoolPct: number;
  /** Whether the ESOP pool expansion dilutes existing holders only ("pre_money") or all holders incl. new investor ("post_money"). */
  poolTiming?: PoolTiming;
  /** Name for the new investor line. */
  investorName: string;
  seriesLabel: string;
  /** Convert outstanding CCD/iSAFE in this round (included in pre-money share count). */
  convertNotes: boolean;
}

export interface ConvertedNote {
  id: string;
  holder: string;
  kind: "ccd" | "isafe";
  amountConvertedInr: number;
  conversionPriceInr: number;
  basis: "round price discount" | "valuation cap" | "round price (no discount/cap)";
  sharesIssued: number;
}

export interface RoundHolding {
  holder: string;
  holderType: string;
  beforeShares: number;
  beforePct: number;
  afterShares: number;
  afterPct: number;
  dilutionPts: number;
}

export interface RoundResult {
  poolTiming: PoolTiming;
  pricePerShareInr: number;
  newInvestorShares: number;
  poolTopUpShares: number;
  convertedNotes: ConvertedNote[];
  preFd: number;
  postFd: number;
  postMoneyInr: number;
  /** Effective post-money = price × post FD shares (differs slightly from headline due to share rounding or post-money pool). */
  impliedPostMoneyInr: number;
  investorPct: number;
  poolPctPost: number;
  holdings: RoundHolding[];
  assumptions: string[];
  warnings: string[];
  iterations: number;
}

export function noteAmount(n: Instrument): number {
  const interest = n.kind === "ccd" ? n.investedInr * (n.interestPct / 100) * n.accruedYears : 0;
  return n.investedInr + interest;
}

export function modelRound(instruments: Instrument[], input: RoundInput): RoundResult {
  assertNonNeg("preMoneyInr", input.preMoneyInr);
  assertNonNeg("investmentInr", input.investmentInr);
  assertNonNeg("targetPoolPct", input.targetPoolPct);
  if (input.preMoneyInr <= 0) throw new RangeError("Pre-money valuation must be greater than zero");
  if (input.targetPoolPct >= 50) throw new RangeError("Target pool must be below 50%");

  const poolTiming: PoolTiming = input.poolTiming ?? "pre_money";
  const warnings: string[] = [];
  const cap = buildCapTable(instruments);
  const baseFd = cap.totalFd; // excludes unconverted notes
  if (baseFd <= 0) throw new RangeError("Cap table has no shares; add equity before modelling a round");
  const notes = input.convertNotes ? cap.unconvertedNotes : [];
  const post = input.preMoneyInr + input.investmentInr;
  const target = input.targetPoolPct / 100;

  let topUp = 0;
  let noteShares = 0;
  let p = input.preMoneyInr / baseFd;
  let iterations = 0;
  let conv: { n: Instrument; priceInr: number; basis: ConvertedNote["basis"]; shares: number }[] = [];

  for (; iterations < 500; iterations++) {
    // In pre_money timing, topUp is included in the pre-money share denominator (existing holders bear 100% of pool shuffle).
    // In post_money timing, price is struck before pool expansion, so existing holders and the new investor share pool dilution.
    const priceDenom = poolTiming === "pre_money" ? baseFd + topUp + noteShares : baseFd + noteShares;
    p = input.preMoneyInr / priceDenom;
    conv = notes.map((n) => {
      const candidates: { v: number; b: ConvertedNote["basis"] }[] = [
        { v: p, b: "round price (no discount/cap)" },
      ];
      if (n.discountPct > 0) candidates.push({ v: p * (1 - n.discountPct / 100), b: "round price discount" });
      // Cap price = cap / existing fully diluted capitalisation (before notes and pool top-up). Documented assumption.
      if (n.capInr > 0) candidates.push({ v: n.capInr / baseFd, b: "valuation cap" });
      const best = candidates.reduce((a, c) => (c.v < a.v ? c : a));
      return { n, priceInr: best.v, basis: best.b, shares: noteAmount(n) / best.v };
    });
    const newNoteShares = conv.reduce((a, c) => a + c.shares, 0);
    let newTopUp: number;
    if (poolTiming === "pre_money") {
      newTopUp = Math.max(0, target * priceDenom * (post / input.preMoneyInr) - cap.unallocatedPool);
    } else {
      const invSharesContinuous = input.investmentInr / p;
      const beforePool = baseFd + newNoteShares + invSharesContinuous;
      newTopUp = target > 0 ? Math.max(0, (target * beforePool - cap.unallocatedPool) / (1 - target)) : 0;
    }
    const delta = Math.abs(newNoteShares - noteShares) + Math.abs(newTopUp - topUp);
    noteShares = newNoteShares;
    topUp = newTopUp;
    if (delta < 1e-7) break;
  }
  if (iterations >= 500) warnings.push("Round solver did not fully converge; treat figures as approximate.");

  const priceR = price(p);
  const newInvestorShares = wholeSharesDown(input.investmentInr / priceR);
  const poolTopUpShares = topUp > 1e-9 ? Math.ceil(topUp - 1e-9) : 0;
  const convertedNotes: ConvertedNote[] = conv.map((c) => {
    const cp = price(c.priceInr);
    return {
      id: c.n.id,
      holder: c.n.holder,
      kind: c.n.kind as "ccd" | "isafe",
      amountConvertedInr: money(noteAmount(c.n)),
      conversionPriceInr: cp,
      basis: c.basis,
      sharesIssued: wholeSharesDown(noteAmount(c.n) / cp),
    };
  });
  const notesSharesFinal = convertedNotes.reduce((a, c) => a + c.sharesIssued, 0);
  const preFd = poolTiming === "pre_money" ? baseFd + poolTopUpShares + notesSharesFinal : baseFd + notesSharesFinal;
  const postFd = baseFd + poolTopUpShares + notesSharesFinal + newInvestorShares;

  const before = new Map(cap.holdings.map((h) => [`${h.holder}|${h.holderType}`, h]));
  const after = new Map<string, { holder: string; holderType: string; shares: number }>();
  for (const h of cap.holdings) after.set(`${h.holder}|${h.holderType}`, { holder: h.holder, holderType: h.holderType, shares: h.fdShares });
  const bump = (holder: string, type: string, shares: number) => {
    if (shares <= 0) return;
    const k = `${holder}|${type}`;
    const e = after.get(k) ?? { holder, holderType: type, shares: 0 };
    e.shares += shares;
    after.set(k, e);
  };
  if (poolTopUpShares > 0) bump("ESOP Pool (Unallocated)", "pool", poolTopUpShares);
  for (const c of convertedNotes) bump(c.holder, "investor", c.sharesIssued);
  bump(input.investorName || "New Investor", "investor", newInvestorShares);

  const holdings: RoundHolding[] = [...after.entries()]
    .map(([k, a]) => {
      const b = before.get(k);
      const bs = b?.fdShares ?? 0;
      const bp = baseFd > 0 ? (bs / baseFd) * 100 : 0;
      const ap = (a.shares / postFd) * 100;
      return { holder: a.holder, holderType: a.holderType, beforeShares: bs, beforePct: bp, afterShares: a.shares, afterPct: ap, dilutionPts: ap - bp };
    })
    .sort((a, b) => b.afterShares - a.afterShares);

  const poolPostShares = cap.unallocatedPool + poolTopUpShares;
  if (input.investmentInr === 0) warnings.push("Investment is zero: no new investor shares are issued.");
  if (newInvestorShares === 0 && input.investmentInr > 0) warnings.push("Investment is too small to buy a whole share at this price.");
  if (poolTopUpShares === 0 && target > 0) warnings.push("Existing unallocated pool already meets or exceeds the target; no top-up added.");
  if (notes.length === 0 && cap.unconvertedNotes.length > 0) warnings.push("Outstanding notes are NOT converted in this scenario and would dilute later.");

  return {
    poolTiming,
    pricePerShareInr: priceR,
    newInvestorShares,
    poolTopUpShares,
    convertedNotes,
    preFd,
    postFd,
    postMoneyInr: post,
    impliedPostMoneyInr: money(priceR * postFd),
    investorPct: (newInvestorShares / postFd) * 100,
    poolPctPost: (poolPostShares / postFd) * 100,
    holdings,
    iterations,
    warnings,
    assumptions: [
      poolTiming === "pre_money"
        ? "Pre-money ESOP shuffle: unallocated ESOP top-up and converting notes are included in pre-money shares, so existing holders absorb 100% of the pool expansion dilution."
        : "Post-money ESOP expansion: share price is struck before the ESOP top-up, so both existing holders and the new investor share pool expansion dilution pro rata.",
      "Price per share = pre-money ÷ pre-money fully diluted shares, rounded half away from zero to 4 decimals; newly issued shares are rounded down to whole shares (no fractional shares).",
      "Note conversion price = lowest of round price, discounted round price, and valuation cap ÷ existing fully diluted capitalisation (excl. notes & top-up). CCD interest is simple annual interest accrued for the entered period.",
      "Target pool is measured as unallocated options as a % of post-money fully diluted shares. Phantom units and revenue-share agreements are non-equity and excluded.",
      "Illustrative model only — instrument terms, valuation reports (IBBI / FEMA / Income Tax), and Indian Companies Act filings require qualified CA/CS/legal review.",
    ],
  };
}
