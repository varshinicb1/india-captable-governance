/**
 * Dates and fees for the public guides. Pure functions: the pages render a worked example on the server and the
 * calculators run the same code in the browser. Fee tables come from the app's own late-fees.ts.
 */
import { additionalFeeMultiple, lateFee, normalMcaFee } from "@/lib/filings/late-fees";

export { additionalFeeMultiple, normalMcaFee };

const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** A real calendar date in YYYY-MM-DD between 2000 and 2100. Date boxes can hold half-typed years. */
export function isDate(s: string): boolean {
  if (!ISO.test(s) || s < "2000-01-01" || s > "2100-12-31") return false;
  const t = Date.parse(`${s}T00:00:00Z`);
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === s;
}

export function addDays(iso: string, days: number): string {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

/**
 * Last dates without additional fees for financial year 2025-26: MCA General Circular 05/2026 of 24 October 2026.
 * A form filed after these dates pays from its original due date, not from the extended one.
 */
export const EXTENSION = {
  fy: "2025-26",
  circular: "General Circular 05/2026, 24 October 2026",
  aoc4: "2026-12-31",
  mgt7: "2027-01-31",
} as const;

/**
 * Due dates that follow an AGM. AOC-4 is due "within thirty days of" the meeting (s.137), which can be read as
 * counting the meeting day, so this returns the earlier, safe date. MGT-7 is due sixty days "from" it (s.92).
 */
export function annualDates(agm: string): { aoc4: string; mgt7: string } {
  return { aoc4: addDays(agm, 29), mgt7: addDays(agm, 60) };
}

export type AllotmentRoute = "private-placement" | "other";
export const PAS3_DAYS: Record<AllotmentRoute, number> = { "private-placement": 15, other: 30 };
export const pas3Due = (allotted: string, route: AllotmentRoute) => addDays(allotted, PAS3_DAYS[route]);
export const mgt14Due = (passed: string) => addDays(passed, 30);
export const fcGprDue = (issued: string) => addDays(issued, 30);

export const FEE_FORMS = [
  { id: "AOC-4", label: "AOC-4, financial statements" },
  { id: "MGT-7", label: "MGT-7, annual return" },
  { id: "MGT-7A", label: "MGT-7A, small company or OPC return" },
  { id: "PAS-3", label: "PAS-3, return of allotment" },
  { id: "MGT-14", label: "MGT-14, resolutions" },
  { id: "DIR-12", label: "DIR-12, director changes" },
  { id: "ADT-1", label: "ADT-1, auditor appointment" },
  { id: "DPT-3", label: "DPT-3, deposits and loans" },
] as const;
export type FeeForm = (typeof FEE_FORMS)[number]["id"];

export const isAnnualForm = (f: FeeForm) => f === "AOC-4" || f === "MGT-7" || f === "MGT-7A";

export const CAPITAL_SLABS = [
  { label: "Below ₹1 lakh", sample: 50_000 },
  { label: "₹1 lakh to below ₹5 lakh", sample: 100_000 },
  { label: "₹5 lakh to below ₹25 lakh", sample: 500_000 },
  { label: "₹25 lakh to below ₹1 crore", sample: 2_500_000 },
  { label: "₹1 crore or more", sample: 10_000_000 },
] as const;

export interface FeeEstimate {
  daysLate: number;
  normal: number;
  additional: number;
  total: number;
  why: string;
}

export function estimateMcaFee(i: {
  form: FeeForm;
  due: string;
  filed: string;
  capital: number;
  /** Annual form for financial year 2025-26, which has extended dates. */
  extendedYear?: boolean;
  /** PAS-3 only: late on two or more occasions within 365 days. */
  repeat?: boolean;
}): FeeEstimate | null {
  if (!isDate(i.due) || !isDate(i.filed)) return null;
  const normal = normalMcaFee(i.capital);
  const until = i.form === "AOC-4" ? EXTENSION.aoc4 : EXTENSION.mgt7;
  const fee = lateFee({ form: i.form, dueDate: i.due, on: i.filed, nominalCapitalInr: i.capital, repeatDefault: i.form === "PAS-3" && i.repeat });
  if (fee.daysLate === 0) return { daysLate: 0, normal, additional: 0, total: normal, why: "Filed on time, so only the normal fee applies." };
  if (isAnnualForm(i.form)) {
    if (i.extendedYear && i.filed <= until) {
      return { daysLate: fee.daysLate, normal, additional: 0, total: normal, why: "Filed within the MCA's extended date, so there is no additional fee." };
    }
    const additional = fee.amountInr ?? 0;
    return {
      daysLate: fee.daysLate,
      normal,
      additional,
      total: normal + additional,
      why: `₹100 for each day after the due date.${i.extendedYear ? " The extended date has passed, so the count goes back to the original due date." : ""}`,
    };
  }
  const additional = fee.amountInr ?? 0;
  return { daysLate: fee.daysLate, normal, additional, total: normal + additional, why: `${additional / normal} times the normal fee of ₹${normal}.` };
}

/** RBI late submission fee for FC-GPR. `fee` is null once the three-year window for paying it has closed. */
export function estimateFcGprFee(i: { issued: string; filed: string; amount: number }): { due: string; daysLate: number; fee: number | null } | null {
  if (!isDate(i.issued) || !isDate(i.filed) || !(i.amount > 0)) return null;
  const due = fcGprDue(i.issued);
  const f = lateFee({ form: "FC-GPR", dueDate: due, on: i.filed, nominalCapitalInr: 0, amountInr: i.amount });
  return { due, daysLate: f.daysLate, fee: f.amountInr };
}
