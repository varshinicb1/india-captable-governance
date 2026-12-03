import type { Instrument } from "./types";
import { buildCapTable } from "./captable";
import { modelRound, noteAmount, type PoolTiming } from "./round";
import { money } from "./math";

/**
 * Pending conversions: every SAFE (iSAFE), CCD and CCPS shown converting into the next priced round,
 * so founders see the dilution from notes before they sign a term sheet. Built on the round solver so
 * the numbers match the Round Modeler exactly.
 */
export interface PendingConversionRow {
  id: string;
  holder: string;
  series: string;
  kind: "ccd" | "isafe" | "ccps";
  principalInr: number;
  interestInr: number;
  amountConvertingInr: number;
  conversionPriceInr: number | null;
  basis: string;
  shares: number;
  pctPost: number;
  /** Notes only: the pre-money above which the valuation cap (not the discount) sets the price. */
  capBitesAbovePreMoneyInr: number | null;
}

export interface PendingConversionResult {
  roundPriceInr: number;
  postFd: number;
  rows: PendingConversionRow[];
  noteShares: number;
  notePctPost: number;
  ccpsShares: number;
  warnings: string[];
}

export function pendingConversions(
  instruments: Instrument[],
  input: { preMoneyInr: number; investmentInr: number; targetPoolPct?: number; poolTiming?: PoolTiming },
): PendingConversionResult {
  const r = modelRound(instruments, {
    preMoneyInr: input.preMoneyInr,
    investmentInr: input.investmentInr,
    targetPoolPct: input.targetPoolPct ?? 0,
    poolTiming: input.poolTiming ?? "pre_money",
    investorName: "New investor",
    seriesLabel: "Next round",
    convertNotes: true,
  });
  const cap = buildCapTable(instruments);
  const byId = new Map(instruments.map((i) => [i.id, i]));
  const rows: PendingConversionRow[] = r.convertedNotes.map((c) => {
    const n = byId.get(c.id)!;
    const interest = noteAmount(n) - n.investedInr;
    // Cap beats the discount when cap/FD < price × (1 − d), i.e. pre-money (≈ price × FD) > cap / (1 − d).
    const capBites = n.capInr > 0 ? money(n.capInr / (1 - Math.min(99, n.discountPct) / 100)) : null;
    return {
      id: c.id,
      holder: c.holder,
      series: n.series,
      kind: c.kind,
      principalInr: n.investedInr,
      interestInr: money(interest),
      amountConvertingInr: c.amountConvertedInr,
      conversionPriceInr: c.conversionPriceInr,
      basis: c.basis,
      shares: c.sharesIssued,
      pctPost: (c.sharesIssued / r.postFd) * 100,
      capBitesAbovePreMoneyInr: capBites,
    };
  });
  let ccpsShares = 0;
  for (const i of instruments) {
    if (i.kind !== "ccps" || i.shares <= 0) continue;
    const s = i.shares * (i.conversionRatio || 1);
    ccpsShares += s;
    rows.push({
      id: i.id,
      holder: i.holder,
      series: i.series,
      kind: "ccps",
      principalInr: i.investedInr,
      interestInr: 0,
      amountConvertingInr: i.investedInr,
      conversionPriceInr: s > 0 && i.investedInr > 0 ? money(i.investedInr / s) : null,
      basis: `fixed ratio 1 : ${i.conversionRatio || 1}`,
      shares: s,
      pctPost: (s / r.postFd) * 100,
      capBitesAbovePreMoneyInr: null,
    });
  }
  const noteShares = r.convertedNotes.reduce((a, c) => a + c.sharesIssued, 0);
  const warnings = [...r.warnings.filter((w) => !w.startsWith("Outstanding notes"))];
  if (cap.unconvertedNotes.length === 0) warnings.push("No SAFEs or CCDs are outstanding.");
  return {
    roundPriceInr: r.pricePerShareInr,
    postFd: r.postFd,
    rows,
    noteShares,
    notePctPost: (noteShares / r.postFd) * 100,
    ccpsShares,
    warnings,
  };
}
