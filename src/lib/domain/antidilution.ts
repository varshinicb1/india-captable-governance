import type { Instrument } from "./types";
import { buildCapTable } from "./captable";
import { assertNonNeg, price, wholeSharesDown } from "./math";

/**
 * Anti-dilution protection for CCPS in a down round.
 *
 * Weighted average (the usual Indian CCPS wording, borrowed from NVCA):
 *   CP2 = CP1 × (A + B) / (A + C)
 *   A = shares outstanding before the new issue (broad-based: fully diluted incl. pool and options;
 *       narrow-based: issued shares only, CCPS as converted)
 *   B = shares the new money would have bought at CP1 (new money ÷ CP1)
 *   C = shares actually issued in the new round
 * Full ratchet: CP2 = the new issue price.
 * No adjustment when the new price is at or above CP1. The holder then converts at
 * (invested ÷ CP2) equity shares instead of (invested ÷ CP1), which we express as a new conversion ratio.
 */
export type AntiDilutionMethod = "broad_weighted" | "narrow_weighted" | "full_ratchet" | "none";

export const ANTI_DILUTION_LABEL: Record<AntiDilutionMethod, string> = {
  broad_weighted: "Broad-based weighted average",
  narrow_weighted: "Narrow-based weighted average",
  full_ratchet: "Full ratchet",
  none: "No protection",
};

export interface AdjustedPriceInput {
  originalPriceInr: number;
  newPriceInr: number;
  newSharesIssued: number;
  sharesOutstanding: number;
  method: AntiDilutionMethod;
}

/** The adjusted conversion price, rounded to 4 decimals. Never above the original price. */
export function adjustedConversionPrice(i: AdjustedPriceInput): number {
  assertNonNeg("originalPriceInr", i.originalPriceInr);
  assertNonNeg("newPriceInr", i.newPriceInr);
  assertNonNeg("newSharesIssued", i.newSharesIssued);
  assertNonNeg("sharesOutstanding", i.sharesOutstanding);
  if (i.originalPriceInr <= 0) throw new RangeError("Original conversion price must be greater than zero");
  if (i.method === "none" || i.newPriceInr >= i.originalPriceInr || i.newSharesIssued === 0) return price(i.originalPriceInr);
  if (i.method === "full_ratchet") return price(i.newPriceInr);
  if (i.sharesOutstanding <= 0) throw new RangeError("Shares outstanding must be greater than zero");
  const A = i.sharesOutstanding;
  const B = (i.newSharesIssued * i.newPriceInr) / i.originalPriceInr;
  const C = i.newSharesIssued;
  return price((i.originalPriceInr * (A + B)) / (A + C));
}

export interface AntiDilutionRow {
  id: string;
  holder: string;
  series: string;
  ccpsShares: number;
  originalPriceInr: number;
  adjustedPriceInr: number;
  oldRatio: number;
  newRatio: number;
  sharesBefore: number;
  sharesAfter: number;
  extraShares: number;
}

export interface AntiDilutionResult {
  method: AntiDilutionMethod;
  downRound: boolean;
  baseShares: number;
  rows: AntiDilutionRow[];
  totalExtraShares: number;
  assumptions: string[];
}

/**
 * Applies anti-dilution to every CCPS line in `protectedSeries` (all CCPS when empty) for a new issue of
 * `newSharesIssued` at `newPriceInr`. The original conversion price is invested ÷ as-converted shares.
 */
export function antiDilution(
  instruments: Instrument[],
  input: { newPriceInr: number; newSharesIssued: number; method: AntiDilutionMethod; protectedSeries?: string[] },
): AntiDilutionResult {
  const cap = buildCapTable(instruments);
  const base = input.method === "narrow_weighted" ? cap.totalIssued : cap.totalFd;
  const only = new Set(input.protectedSeries ?? []);
  const rows: AntiDilutionRow[] = [];
  let downRound = false;
  for (const i of instruments) {
    if (i.kind !== "ccps" || i.shares <= 0 || i.investedInr <= 0) continue;
    if (only.size > 0 && !only.has(i.series)) continue;
    const oldRatio = i.conversionRatio || 1;
    const sharesBefore = i.shares * oldRatio;
    const cp1 = i.investedInr / sharesBefore;
    if (input.newPriceInr < cp1) downRound = true;
    const cp2 = adjustedConversionPrice({
      originalPriceInr: cp1,
      newPriceInr: input.newPriceInr,
      newSharesIssued: input.newSharesIssued,
      sharesOutstanding: base,
      method: input.method,
    });
    // Whole equity shares on conversion; the holder never gets fewer than before.
    const sharesAfter = Math.max(sharesBefore, wholeSharesDown(i.investedInr / cp2));
    rows.push({
      id: i.id,
      holder: i.holder,
      series: i.series,
      ccpsShares: i.shares,
      originalPriceInr: price(cp1),
      adjustedPriceInr: cp2,
      oldRatio,
      newRatio: sharesAfter / i.shares,
      sharesBefore,
      sharesAfter,
      extraShares: sharesAfter - sharesBefore,
    });
  }
  return {
    method: input.method,
    downRound,
    baseShares: base,
    rows,
    totalExtraShares: rows.reduce((a, r) => a + r.extraShares, 0),
    assumptions: [
      "Original conversion price = amount invested ÷ equity shares on conversion today.",
      "Weighted average: CP2 = CP1 × (A + B) ÷ (A + C). Broad-based A counts every fully diluted share (pool and options included); narrow-based A counts issued shares only.",
      "Extra equity shares are rounded down to whole shares. Your SHA's exact wording (carve-outs, pay-to-play) wins over this model.",
    ],
  };
}
