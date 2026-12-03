import type { Instrument } from "./types";
import { assertNonNeg } from "./math";

export interface Holding {
  holder: string;
  holderType: Instrument["holderType"];
  /** Fully diluted (as-converted, issued + pool) shares. */
  fdShares: number;
  /** Issued shares only (equity + CCPS as-converted), excluding pool/options. */
  issuedShares: number;
  fdPct: number;
  investedInr: number;
}

export interface CapTable {
  holdings: Holding[];
  totalFd: number;
  totalIssued: number;
  /** Unallocated ESOP pool shares. */
  unallocatedPool: number;
  /** Granted options shares (vested + unvested). */
  grantedOptions: number;
  /** Vested ESOP grant shares. */
  vestedOptions: number;
  /** Unvested ESOP grant shares. */
  unvestedOptions: number;
  /** Total ESOP pool = unallocated + granted. */
  totalEsopPool: number;
  /** Notes (CCD/iSAFE) outstanding, not counted until conversion. */
  unconvertedNotes: Instrument[];
  /** Total principal across unconverted CCD/iSAFE notes. */
  unconvertedNotesInr: number;
  /** Phantom units and cash-settled SARs, excluded from ownership percentages. */
  phantomUnits: number;
  /** Shares under outstanding warrants (in fully diluted, not issued). */
  warrantShares: number;
  /** Outstanding contractual revenue-share cap remaining (INR). */
  revShareRemainingInr: number;
}

export function sharesAsConverted(i: Instrument): number {
  if (i.kind === "equity") return i.shares;
  if (i.kind === "ccps") return i.shares * (i.conversionRatio || 1);
  return 0;
}

/** Ownership on a fully diluted basis. Notes and phantom units are excluded until converted / never (phantom). */
export function buildCapTable(instruments: Instrument[]): CapTable {
  const byHolder = new Map<string, Holding>();
  let unallocatedPool = 0;
  let grantedOptions = 0;
  let vestedOptions = 0;
  let phantomUnits = 0;
  let warrantShares = 0;
  let revShareRemainingInr = 0;
  const notes: Instrument[] = [];

  const add = (i: Instrument, fd: number, issued: number) => {
    const key = `${i.holder}|${i.holderType}`;
    const h = byHolder.get(key) ?? {
      holder: i.holder,
      holderType: i.holderType,
      fdShares: 0,
      issuedShares: 0,
      fdPct: 0,
      investedInr: 0,
    };
    h.fdShares += fd;
    h.issuedShares += issued;
    h.investedInr += i.investedInr;
    byHolder.set(key, h);
  };

  for (const i of instruments) {
    assertNonNeg("shares", i.shares);
    switch (i.kind) {
      case "equity":
      case "ccps": {
        const s = sharesAsConverted(i);
        add(i, s, s);
        break;
      }
      case "esop_grant": {
        grantedOptions += i.shares;
        const vested = Math.min(i.shares, Math.max(0, i.vestedShares ?? i.shares));
        vestedOptions += vested;
        add(i, i.shares, 0);
        break;
      }
      case "esop_pool":
        unallocatedPool += i.shares;
        add(i, i.shares, 0);
        break;
      case "phantom":
      case "sar":
        phantomUnits += i.shares;
        break;
      case "warrant":
        warrantShares += i.shares;
        add(i, i.shares, 0);
        break;
      case "ccd":
      case "isafe":
        notes.push(i);
        break;
      case "rev_share":
        revShareRemainingInr += Math.max(0, i.investedInr * i.liqMultiple - i.paidToDateInr);
        break;
    }
  }
  const holdings = [...byHolder.values()];
  const totalFd = holdings.reduce((a, h) => a + h.fdShares, 0);
  const totalIssued = holdings.reduce((a, h) => a + h.issuedShares, 0);
  for (const h of holdings) h.fdPct = totalFd > 0 ? (h.fdShares / totalFd) * 100 : 0;
  holdings.sort((a, b) => b.fdShares - a.fdShares);
  return {
    holdings,
    totalFd,
    totalIssued,
    unallocatedPool,
    grantedOptions,
    vestedOptions,
    unvestedOptions: Math.max(0, grantedOptions - vestedOptions),
    totalEsopPool: unallocatedPool + grantedOptions,
    unconvertedNotes: notes,
    unconvertedNotesInr: notes.reduce((a, n) => a + n.investedInr, 0),
    phantomUnits,
    warrantShares,
    revShareRemainingInr,
  };
}
