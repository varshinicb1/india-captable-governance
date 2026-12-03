import type { Instrument } from "./types";
import { buildCapTable } from "./captable";
import { assertNonNeg, money } from "./math";

/**
 * Pre-emptive and pro-rata rights.
 *
 * Rights issue (Companies Act s.62(1)(a)): new equity shares are offered to existing equity holders in
 * proportion to the paid-up equity they hold. The offer stays open at least 15 and at most 30 days (a private
 * company may shorten this if 90% of members agree, under its 2015 exemption notification).
 * Contractual pro-rata (SHA): each investor may take its fully diluted percentage of a new round.
 *
 * Whole shares are allocated by the largest-remainder method, so the parts always add up to the total.
 */
export interface Allocation {
  holder: string;
  basisShares: number;
  pct: number;
  exact: number;
  shares: number;
  amountInr: number;
}

export function largestRemainder(weights: number[], total: number): number[] {
  const sum = weights.reduce((a, w) => a + w, 0);
  if (sum <= 0 || total <= 0) return weights.map(() => 0);
  const exact = weights.map((w) => (w / sum) * total);
  const floors = exact.map((e) => Math.floor(e + 1e-9));
  let left = total - floors.reduce((a, f) => a + f, 0);
  const order = exact.map((e, i) => ({ i, r: e - floors[i]! })).sort((a, b) => b.r - a.r || a.i - b.i);
  for (const o of order) {
    if (left <= 0) break;
    floors[o.i]! += 1;
    left -= 1;
  }
  return floors;
}

/** Rights issue entitlement by equity shares held (CCPS do not take part unless their terms say so). */
export function rightsEntitlement(instruments: Instrument[], newShares: number, pricePerShareInr: number): Allocation[] {
  assertNonNeg("newShares", newShares);
  assertNonNeg("pricePerShareInr", pricePerShareInr);
  if (!Number.isInteger(newShares)) throw new RangeError("Offer a whole number of shares");
  const by = new Map<string, number>();
  for (const i of instruments) if (i.kind === "equity" && i.shares > 0) by.set(i.holder, (by.get(i.holder) ?? 0) + i.shares);
  const holders = [...by.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const total = holders.reduce((a, [, s]) => a + s, 0);
  const alloc = largestRemainder(holders.map(([, s]) => s), newShares);
  return holders.map(([holder, s], k) => ({
    holder,
    basisShares: s,
    pct: total > 0 ? (s / total) * 100 : 0,
    exact: total > 0 ? (s / total) * newShares : 0,
    shares: alloc[k]!,
    amountInr: money(alloc[k]! * pricePerShareInr),
  }));
}

/** Contractual pro-rata in a new round: each investor's fully diluted % of the round size. */
export function proRataRights(instruments: Instrument[], roundInr: number, pricePerShareInr: number): Allocation[] {
  assertNonNeg("roundInr", roundInr);
  if (!(pricePerShareInr > 0)) throw new RangeError("Enter the round price per share");
  const cap = buildCapTable(instruments);
  const roundShares = Math.floor(roundInr / pricePerShareInr + 1e-9);
  const investors = cap.holdings.filter((h) => h.holderType === "investor" && h.fdShares > 0);
  return investors.map((h) => {
    const exact = (h.fdShares / cap.totalFd) * roundShares;
    const shares = Math.floor(exact + 1e-9);
    return { holder: h.holder, basisShares: h.fdShares, pct: h.fdPct, exact, shares, amountInr: money(shares * pricePerShareInr) };
  });
}

/** Plain-language rights issue offer letter (a draft for the company secretary). */
export function rightsOfferLetter(o: {
  company: string;
  holder: string;
  sharesHeld: number;
  sharesOffered: number;
  pricePerShareInr: number;
  faceValueInr: number;
  offerDate: string;
  closeDate: string;
  renounceable: boolean;
}): string {
  const amt = money(o.sharesOffered * o.pricePerShareInr).toLocaleString("en-IN", { minimumFractionDigits: 2 });
  return [
    `${o.company}`,
    `Letter of offer: rights issue of equity shares under section 62(1)(a) of the Companies Act, 2013`,
    ``,
    `Date: ${o.offerDate}`,
    `To: ${o.holder}`,
    ``,
    `You hold ${o.sharesHeld.toLocaleString("en-IN")} equity shares of the company. In proportion to that holding, the Board offers you ${o.sharesOffered.toLocaleString("en-IN")} equity shares of ₹${o.faceValueInr} each at ₹${o.pricePerShareInr.toLocaleString("en-IN")} per share (including premium), for a total of ₹${amt}.`,
    ``,
    `This offer is open until ${o.closeDate}. If we do not hear from you by then, the offer will be treated as declined.`,
    o.renounceable
      ? `You may renounce all or part of these shares in favour of any other person by filling in the renunciation form attached.`
      : `This offer cannot be renounced in favour of another person.`,
    `Shares you decline may be allotted by the Board in a manner that is not disadvantageous to the shareholders and the company.`,
    ``,
    `To accept, sign the attached application form and pay the amount due to the company's bank account before the closing date.`,
    ``,
    `For ${o.company}`,
    `Director / Company Secretary`,
  ].join("\n");
}
