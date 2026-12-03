export type InstrumentKind =
  | "equity"
  | "ccps"
  | "ccd"
  | "isafe"
  | "esop_pool"
  | "esop_grant"
  | "phantom"
  | "rev_share"
  /** Share warrant: right to subscribe equity at the strike (equity-settled, in fully diluted). */
  | "warrant"
  /** Stock appreciation rights, cash-settled: like phantom units, outside ownership. */
  | "sar";

export interface Instrument {
  id: string;
  holder: string;
  holderType: "founder" | "investor" | "employee" | "advisor" | "pool";
  kind: InstrumentKind;
  series: string;
  /** shares (equity/ccps/esop_grant), units (phantom), pool size (esop_pool). 0 for notes. */
  shares: number;
  /** Vested portion of shares/options (especially meaningful for esop_grant & phantom). */
  vestedShares?: number;
  /** INR invested / principal / funded amount. */
  investedInr: number;
  /** CCPS: equity shares per CCPS. */
  conversionRatio: number;
  /** CCPS / rev_share: multiple of invested amount. */
  liqMultiple: number;
  participating: boolean;
  /** CCPS participating: total payout cap as multiple of invested (0 = uncapped). */
  participationCapMultiple: number;
  /** Lower number = more senior. Equal rank = pari passu. */
  seniority: number;
  /** Options / phantom base price per share. */
  strikeInr: number;
  /** CCD annual simple interest, percent. */
  interestPct: number;
  /** Conversion discount to round price, percent. */
  discountPct: number;
  /** Valuation cap for conversion, INR (0 = none). */
  capInr: number;
  /** rev_share: amount already repaid. */
  paidToDateInr: number;
  /** Years of interest accrued (CCD) as of the round. */
  accruedYears: number;
}
