/**
 * Late-fee and penalty estimates per filing, so every overdue item shows its rupee cost.
 *
 * Every number cites the rule it comes from and says how sure we are:
 * - "rule": a fixed amount or formula written in the rule itself.
 * - "estimate": the rule is clear but an input is assumed (for example the normal fee slab from authorised capital).
 * - "verify": the law gives a range, discretion or a fee we cannot compute; the CS must check on the portal.
 *
 * Sources (checked December 2026):
 * - MCA additional fees: Companies (Registration Offices and Fees) Rules, 2014, Rule 12 and Annexure (Table of
 *   Fees), as amended w.e.f. 1 July 2018 and 1 July 2022. AOC-4 / MGT-7 / MGT-7A (sections 137 and 92): ₹100 for
 *   every day of delay, no cap. Other fee-based forms: multiples of the normal fee by days of delay (2x up to 30
 *   days, 4x 31-60, 6x 61-90, 10x 91-180, 12x beyond 180). ADT-1 and DIR-3C: 1x up to 15 days, 2x for 16-30.
 *   "Higher additional fee" (third default: PAS-3/INC-22 within 365 days, any other form in the company's life;
 *   s.403(1) third proviso, Companies (Amendment) Act, 2020): 3x / 6x / 9x / 15x / 18x. Charge forms, SH-7,
 *   AOC-4 and MGT-7/7A are outside the higher additional fee.
 * - Normal fee (company with share capital, by nominal/authorised capital): below ₹1 lakh ₹200; ₹1-5 lakh ₹300;
 *   ₹5-25 lakh ₹400; ₹25 lakh-1 crore ₹500; ₹1 crore or more ₹600.
 * - DIR-3 KYC: ₹5,000 fee for filing after the due date / reactivating a deactivated DIN (Rule 12A, Companies
 *   (Appointment and Qualification of Directors) Rules, 2014, as amended by G.S.R. 943(E), 31 Dec 2025).
 * - FEMA late submission fee: RBI A.P. (DIR Series) Circular No. 16 of 30 Sept 2022. Flow forms (FC-GPR, FC-TRS,
 *   ESOP, DI, LLP-I/II, CN): ₹7,500 + 0.025% x amount x years of delay (years counted to the next whole month,
 *   2 decimals), rounded up to the next ₹100, capped at the amount involved. Stock returns (FLA etc.): ₹7,500.
 *   Available up to 3 years from the due date; after that, compounding.
 *
 * These are estimates for planning, not a fee computed by the MCA or RBI portal.
 */

export type Certainty = "rule" | "estimate" | "verify";

export interface LateFee {
  form: string;
  daysLate: number;
  /** Rupee amount, or null when it cannot be computed (see note). */
  amountInr: number | null;
  certainty: Certainty;
  basis: string;
  note?: string;
}

const DAY = 86_400_000;
const toMs = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
export const daysLate = (dueDate: string, on: string) => Math.max(0, Math.round((toMs(on) - toMs(dueDate)) / DAY));

/** Normal MCA filing fee for a company with share capital, from its authorised (nominal) capital. */
export function normalMcaFee(nominalCapitalInr: number): number {
  if (nominalCapitalInr < 100_000) return 200;
  if (nominalCapitalInr < 500_000) return 300;
  if (nominalCapitalInr < 2_500_000) return 400;
  if (nominalCapitalInr < 10_000_000) return 500;
  return 600;
}

/** Forms charged ₹100 a day (sections 92 and 137). */
const PER_DAY_FORMS = new Set(["AOC-4", "AOC-4 CFS", "AOC-4 XBRL", "MGT-7", "MGT-7A"]);
/** Forms with the 15-day 1x slab. */
const SHORT_SLAB_FORMS = new Set(["ADT-1", "DIR-3C"]);
/** Forms outside the higher additional fee. */
const NO_HIGHER_FEE = new Set(["SH-7", "CHG-1", "CHG-4", "CHG-9", ...PER_DAY_FORMS]);
/** Fee-free MCA forms: lateness exposes the company to a penalty, not an additional fee. */
const NO_FEE_FORMS: Record<string, string> = {
  "MSME-1": "No filing fee; late or missed filing is punishable under s.405(4) (fine up to ₹20,000 and ₹1,000 a day, up to ₹3 lakh).",
};
export const FEMA_FLOW_FORMS = new Set(["FC-GPR", "FC-TRS", "ESOP", "DI", "LLP-I", "LLP-II", "CN"]);
const FEMA_STOCK_FORMS = new Set(["FLA"]);

/** Multiple of the normal fee under the Rule 12 table. */
export function additionalFeeMultiple(form: string, days: number, repeatDefault = false): number {
  if (days <= 0) return 0;
  const higher = repeatDefault && !NO_HIGHER_FEE.has(form);
  if (SHORT_SLAB_FORMS.has(form)) {
    if (days <= 15) return 1;
    if (days <= 30) return higher ? 3 : 2;
  } else if (days <= 30) return higher ? 3 : 2;
  if (days <= 60) return higher ? 6 : 4;
  if (days <= 90) return higher ? 9 : 6;
  if (days <= 180) return higher ? 15 : 10;
  return higher ? 18 : 12;
}

/** FEMA late submission fee. `amountInr` is the amount involved in the delayed report. */
export function femaLsf(form: string, amountInr: number, dueDate: string, on: string): LateFee {
  const d = daysLate(dueDate, on);
  if (d === 0) return { form, daysLate: 0, amountInr: 0, certainty: "rule", basis: "On time" };
  const basis = "RBI A.P. (DIR Series) Circular No. 16, 30 Sept 2022 (late submission fee)";
  if (FEMA_STOCK_FORMS.has(form) || !FEMA_FLOW_FORMS.has(form)) {
    return { form, daysLate: d, amountInr: 7500, certainty: "rule", basis, note: "Fixed ₹7,500 per return." };
  }
  // Years of delay counted in whole months, rounded up, to two decimals.
  const due = new Date(toMs(dueDate));
  const at = new Date(toMs(on));
  let months = (at.getUTCFullYear() - due.getUTCFullYear()) * 12 + (at.getUTCMonth() - due.getUTCMonth());
  if (at.getUTCDate() > due.getUTCDate()) months += 1;
  months = Math.max(1, months);
  const years = Math.ceil((months / 12) * 100) / 100;
  const raw = 7500 + 0.00025 * Math.max(0, amountInr) * years;
  const rounded = Math.ceil(raw / 100) * 100;
  const capped = amountInr > 0 ? Math.min(rounded, Math.ceil(amountInr / 100) * 100) : rounded;
  const note =
    d > 3 * 365
      ? "More than 3 years late: late submission fee is no longer available; the delay must be compounded."
      : `₹7,500 + 0.025% x ₹${Math.round(amountInr).toLocaleString("en-IN")} x ${years} years, rounded up to ₹100, capped at the amount.`;
  return { form, daysLate: d, amountInr: d > 3 * 365 ? null : capped, certainty: d > 3 * 365 ? "verify" : "rule", basis, note };
}

export interface FeeInput {
  form: string;
  dueDate: string;
  /** Date filed, or today for an open item. */
  on: string;
  /** Authorised capital in ₹, for the normal fee slab. */
  nominalCapitalInr: number;
  /** Third default (higher additional fee). */
  repeatDefault?: boolean;
  /** Amount involved, for FEMA forms. */
  amountInr?: number;
}

/** Late fee for one filing on a date. Unknown forms return null amount with certainty "verify". */
export function lateFee(input: FeeInput): LateFee {
  const form = input.form.toUpperCase().trim();
  const d = daysLate(input.dueDate, input.on);
  if (d === 0) return { form, daysLate: 0, amountInr: 0, certainty: "rule", basis: "On time" };
  if (FEMA_FLOW_FORMS.has(form) || FEMA_STOCK_FORMS.has(form)) return femaLsf(form, input.amountInr ?? 0, input.dueDate, input.on);
  if (PER_DAY_FORMS.has(form)) {
    return {
      form,
      daysLate: d,
      amountInr: 100 * d,
      certainty: "rule",
      basis: "Rule 12, Companies (Registration Offices and Fees) Rules, 2014: ₹100 a day for forms under s.92 / s.137",
      note: "Plus the normal fee. No upper limit. Penalties for the company and officers apply separately (s.92(5), s.137(3)).",
    };
  }
  if (form === "LLP-11" || form === "LLP-8") {
    return {
      form,
      daysLate: d,
      amountInr: 100 * d,
      certainty: "estimate",
      basis: "LLP (Amendment) Rules, 2022: additional fee ₹100 a day for Form 8 and Form 11",
      note: "Plus the normal fee. Small LLPs may have reduced fees; check on the MCA V3 portal.",
    };
  }
  if (form === "DIR-3 KYC" || form === "DIR-3KYC") {
    return {
      form: "DIR-3 KYC",
      daysLate: d,
      amountInr: 5000,
      certainty: "rule",
      basis: "Rule 12A, Appointment and Qualification of Directors Rules (G.S.R. 943(E), 2025); DIN is deactivated until filed",
    };
  }
  if (NO_FEE_FORMS[form]) return { form, daysLate: d, amountInr: null, certainty: "verify", basis: "Companies Act, 2013", note: NO_FEE_FORMS[form] };
  if (form === "CHG-1" || form === "CHG-4" || form === "CHG-9") {
    return {
      form,
      daysLate: d,
      amountInr: null,
      certainty: "verify",
      basis: "s.77 / s.82 and Rule 12 table for charge forms",
      note:
        d <= 60
          ? "Can still be filed with the Registrar's condonation and an ad valorem additional fee based on the charge amount. Check the fee on the MCA V3 fee calculator."
          : "Beyond the 30 + 60 day window: needs condonation of delay from the Central Government (CHG-8).",
    };
  }
  const normal = normalMcaFee(input.nominalCapitalInr);
  const multiple = additionalFeeMultiple(form, d, input.repeatDefault);
  return {
    form,
    daysLate: d,
    amountInr: normal * multiple,
    certainty: "estimate",
    basis: `Rule 12 table: ${multiple}x the normal fee of ₹${normal}${input.repeatDefault && !NO_HIGHER_FEE.has(form) ? " (higher additional fee, third default)" : ""}`,
    note: "Normal fee slab taken from authorised capital; the MCA portal computes the final amount. Penalties under the relevant section are separate.",
  };
}

/** The form code at the start of a statutory calendar key or pack form, for fee lookups. */
export function formFromCalendarKey(key: string): string | null {
  const map: Record<string, string> = {
    aoc4: "AOC-4",
    mgt7: "MGT-7",
    adt1: "ADT-1",
    dpt3: "DPT-3",
    dir3kyc: "DIR-3 KYC",
    msme1: "MSME-1",
    llp11: "LLP-11",
    llp8: "LLP-8",
    pas6: "PAS-6",
  };
  const head = key.split("-")[0] ?? "";
  return map[head] ?? null;
}
