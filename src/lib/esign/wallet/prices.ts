import type { LeegalityMethod } from "@/lib/esign/providers/methods";
import { GST_REGISTERED } from "@/lib/legal/company";

/**
 * What a company pays from its signing balance for Leegality signatures, in paise, before 18% GST.
 * Client-safe (the composer shows the price before sending).
 *
 * Leegality's Basic Plan costs us ₹25 per Aadhaar eSign signer, ₹15 per DSC signer and ₹45 per
 * e-stamp paper plus ₹500 per stamp order (stamp papers are bought in orders of 30 or more).
 * Our prices add a small margin for payment gateway fees, failed signing attempts and support.
 * Stamp duty goes to the state and is passed on at cost, with no margin.
 * The simple e-signature stays free and never touches the balance.
 */
export const SIGNING_PRICES = {
  /** Per signer, Aadhaar eSign (also on e-stamp paper). Our cost ₹25. */
  aadhaarPerSigner: 35_00,
  /** Per signer, DSC. Our cost ₹15. */
  dscPerSigner: 25_00,
  /** Per e-stamp paper, on top of the duty. Our cost ₹45 + about ₹17 of the ₹500 order fee. */
  stampPaper: 75_00,
} as const;

export const TOPUP_PRESETS_PAISE = [500_00, 1_000_00, 2_500_00, 5_000_00] as const;
export const TOPUP_MIN_PAISE = 200_00;
export const TOPUP_MAX_PAISE = 2_00_000_00;
export const SIGNING_GST_BPS = 1800;

export interface QuoteLine {
  key: "signer" | "stamp_paper" | "stamp_duty";
  label: string;
  quantity: number;
  unitPaise: number;
  amountPaise: number;
}

export interface SigningQuote {
  method: LeegalityMethod;
  lines: QuoteLine[];
  /** Taken from the balance (no GST: GST was charged on the top-up). */
  totalPaise: number;
  /** Per signer, refunded for anyone who has not signed when the agreement is withdrawn. */
  perSignerPaise: number;
}

export function perSignerPrice(method: LeegalityMethod): number {
  return method === "dsc" ? SIGNING_PRICES.dscPerSigner : SIGNING_PRICES.aadhaarPerSigner;
}

/**
 * Price of sending one agreement. `stampDutyPaise` is the duty on one paper and `papers` the number
 * of papers (1 for a state group; the quantity for a series).
 */
export function quoteSigning(method: LeegalityMethod, signers: number, stamp: { dutyPaise: number; papers: number } | null): SigningQuote {
  const per = perSignerPrice(method);
  const lines: QuoteLine[] = [
    {
      key: "signer",
      label: method === "dsc" ? "DSC signature" : "Aadhaar eSign signature",
      quantity: signers,
      unitPaise: per,
      amountPaise: per * signers,
    },
  ];
  if (method === "aadhaar_estamp" && stamp) {
    const papers = Math.max(1, Math.floor(stamp.papers));
    lines.push({ key: "stamp_paper", label: "E-stamp paper", quantity: papers, unitPaise: SIGNING_PRICES.stampPaper, amountPaise: SIGNING_PRICES.stampPaper * papers });
    if (stamp.dutyPaise > 0) {
      lines.push({ key: "stamp_duty", label: "Stamp duty (paid to the state, at cost)", quantity: papers, unitPaise: stamp.dutyPaise, amountPaise: stamp.dutyPaise * papers });
    }
  }
  return { method, lines, totalPaise: lines.reduce((s, l) => s + l.amountPaise, 0), perSignerPaise: per };
}

/** GST on a top-up; zero while the company is not registered under GST. */
export function gstOn(paise: number): number {
  if (!GST_REGISTERED) return 0;
  return Math.round((paise * SIGNING_GST_BPS) / 10_000);
}

export function rupees(paise: number): string {
  const r = paise / 100;
  return `₹${r.toLocaleString("en-IN", { minimumFractionDigits: Number.isInteger(r) ? 0 : 2, maximumFractionDigits: 2 })}`;
}
