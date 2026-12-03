import type { Instrument } from "./types";
import { buildCapTable } from "./captable";
import { largestRemainder } from "./prorata";
import { assertNonNeg, money } from "./math";

/**
 * Secondary transfer checks against the usual SHA rights: right of first refusal (ROFR), tag-along and
 * drag-along. Also the paperwork (SH-4, stamp duty, FC-TRS) and the FEMA pricing rule.
 *
 * - ROFR: the seller must first offer the shares to the ROFR holders, pro rata to their holdings.
 * - Tag-along: if the sale passes the tag threshold (as % of the company's fully diluted shares the buyer
 *   ends up with, or a founder selling), every other holder may sell the same proportion of their shares.
 * - Drag-along: if holders of at least the drag threshold agree to sell, the rest can be made to sell.
 * - FEMA: resident → non-resident at or above fair value; non-resident → resident at or below it.
 */
export interface TransferRightsTerms {
  rofrHolderTypes: Array<"investor" | "founder" | "employee" | "advisor">;
  rofrDays: number;
  tagThresholdPct: number;
  tagOnFounderSale: boolean;
  dragThresholdPct: number;
}

export const DEFAULT_TERMS: TransferRightsTerms = {
  rofrHolderTypes: ["investor"],
  rofrDays: 30,
  tagThresholdPct: 50,
  tagOnFounderSale: true,
  dragThresholdPct: 75,
};

export interface ProposedTransfer {
  seller: string;
  buyer: string;
  shares: number;
  pricePerShareInr: number;
  sellerResident: boolean;
  buyerResident: boolean;
  fmvPerShareInr?: number | null;
  /** Holders (by name) who have agreed to sell alongside, for the drag-along test. */
  agreeingHolders?: string[];
}

export interface TransferCheck {
  label: string;
  tone: "ok" | "due" | "late" | "info";
}

export interface TransferReview {
  sellerShares: number;
  considerationInr: number;
  stampDutyInr: number;
  rofr: { holder: string; shares: number }[];
  tagAlong: { holder: string; mayAlsoSell: number }[] | null;
  dragAvailable: boolean;
  agreeingPct: number;
  buyerPctAfter: number;
  checks: TransferCheck[];
  forms: string[];
}

export function reviewTransfer(instruments: Instrument[], t: ProposedTransfer, terms: TransferRightsTerms = DEFAULT_TERMS): TransferReview {
  assertNonNeg("shares", t.shares);
  assertNonNeg("pricePerShareInr", t.pricePerShareInr);
  const cap = buildCapTable(instruments);
  const sellerShares = instruments
    .filter((i) => i.holder === t.seller && (i.kind === "equity" || i.kind === "ccps"))
    .reduce((a, i) => a + i.shares, 0);
  const checks: TransferCheck[] = [];
  if (t.shares <= 0) checks.push({ label: "Enter how many shares are being sold", tone: "late" });
  if (t.shares > sellerShares) checks.push({ label: `${t.seller} holds only ${sellerShares.toLocaleString("en-IN")} shares`, tone: "late" });

  const considerationInr = money(t.shares * t.pricePerShareInr);
  const stampDutyInr = Math.ceil(considerationInr * 0.00015);

  // ROFR: offered to holders of the chosen types, excluding the seller and the buyer, pro rata to issued shares.
  const rofrHolders = cap.holdings.filter(
    (h) => h.issuedShares > 0 && h.holder !== t.seller && h.holder !== t.buyer && (terms.rofrHolderTypes as string[]).includes(h.holderType),
  );
  const rofrAlloc = largestRemainder(rofrHolders.map((h) => h.issuedShares), Math.min(t.shares, sellerShares));
  const rofr = rofrHolders.map((h, k) => ({ holder: h.holder, shares: rofrAlloc[k]! }));
  if (rofr.length > 0) {
    checks.push({ label: `Offer the shares to ${rofr.length} ROFR holder${rofr.length === 1 ? "" : "s"} first and wait up to ${terms.rofrDays} days`, tone: "due" });
  } else {
    checks.push({ label: "No ROFR holders under these terms", tone: "info" });
  }

  const buyerBefore = cap.holdings.filter((h) => h.holder === t.buyer).reduce((a, h) => a + h.fdShares, 0);
  const buyerPctAfter = cap.totalFd > 0 ? ((buyerBefore + t.shares) / cap.totalFd) * 100 : 0;
  const sellerIsFounder = cap.holdings.some((h) => h.holder === t.seller && h.holderType === "founder");
  const tagTriggered = buyerPctAfter >= terms.tagThresholdPct || (terms.tagOnFounderSale && sellerIsFounder);
  let tagAlong: TransferReview["tagAlong"] = null;
  if (tagTriggered && sellerShares > 0) {
    const fraction = Math.min(1, t.shares / sellerShares);
    tagAlong = cap.holdings
      .filter((h) => h.issuedShares > 0 && h.holder !== t.seller && h.holder !== t.buyer)
      .map((h) => ({ holder: h.holder, mayAlsoSell: Math.floor(h.issuedShares * fraction + 1e-9) }))
      .filter((x) => x.mayAlsoSell > 0);
    checks.push({ label: "Tag-along applies: tell the other holders they may sell the same proportion", tone: "due" });
  }

  const agreeing = new Set([t.seller, ...(t.agreeingHolders ?? [])]);
  const agreeingShares = cap.holdings.filter((h) => agreeing.has(h.holder)).reduce((a, h) => a + h.issuedShares, 0);
  const agreeingPct = cap.totalIssued > 0 ? (agreeingShares / cap.totalIssued) * 100 : 0;
  const dragAvailable = agreeingPct >= terms.dragThresholdPct;
  if (dragAvailable) checks.push({ label: `Holders of ${agreeingPct.toFixed(1)}% agree: drag-along can be used`, tone: "info" });

  const forms = ["SH-4 share transfer deed", `Stamp duty ₹${stampDutyInr.toLocaleString("en-IN")} (0.015%, paid by the seller unless agreed otherwise)`, "Board approval and register of transfers entry"];
  if (t.sellerResident !== t.buyerResident) {
    forms.push("FC-TRS within 60 days of receiving the money");
    const fmv = t.fmvPerShareInr ?? null;
    if (fmv === null) checks.push({ label: "Add a FEMA valuation (under 90 days old) for this resident / non-resident transfer", tone: "due" });
    else if (t.sellerResident && t.pricePerShareInr + 0.005 < fmv)
      checks.push({ label: `Price is below fair value ₹${fmv}: a sale to a non-resident must be at or above it`, tone: "late" });
    else if (!t.sellerResident && t.pricePerShareInr > fmv + 0.005)
      checks.push({ label: `Price is above fair value ₹${fmv}: a non-resident selling to a resident must be at or below it`, tone: "late" });
    else checks.push({ label: "Price meets the FEMA pricing rule", tone: "ok" });
  }
  return { sellerShares, considerationInr, stampDutyInr, rofr, tagAlong, dragAvailable, agreeingPct, buyerPctAfter, checks, forms };
}
