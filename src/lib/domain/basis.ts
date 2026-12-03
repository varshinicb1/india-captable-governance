import type { Instrument } from "./types";
import { buildCapTable } from "./captable";

/**
 * Ownership on three bases, because different readers ask for different ones:
 * - issued: shares on the register (equity, CCPS as converted). What the register of members and
 *   MGT-7 show, and what voting follows.
 * - outstanding: issued shares plus options already granted (vested or not). Excludes the unallocated pool.
 * - fully_diluted: outstanding plus the unallocated pool. What investors price rounds on.
 * Unconverted notes (SAFE / CCD) and cash-settled units are left out of all three.
 */
export type OwnershipBasis = "issued" | "outstanding" | "fully_diluted";

export const BASIS_LABEL: Record<OwnershipBasis, string> = {
  issued: "Issued",
  outstanding: "Outstanding",
  fully_diluted: "Fully diluted",
};

export interface BasisRow {
  holder: string;
  holderType: string;
  shares: number;
  pct: number;
}

export function ownershipOnBasis(instruments: Instrument[], basis: OwnershipBasis): { rows: BasisRow[]; total: number } {
  const cap = buildCapTable(instruments);
  const rows: BasisRow[] = [];
  for (const h of cap.holdings) {
    let shares: number;
    if (basis === "fully_diluted") shares = h.fdShares;
    else if (basis === "issued") shares = h.issuedShares;
    else shares = h.holderType === "pool" ? 0 : h.fdShares;
    if (shares > 0) rows.push({ holder: h.holder, holderType: h.holderType, shares, pct: 0 });
  }
  const total = rows.reduce((a, r) => a + r.shares, 0);
  for (const r of rows) r.pct = total > 0 ? (r.shares / total) * 100 : 0;
  rows.sort((a, b) => b.shares - a.shares);
  return { rows, total };
}
