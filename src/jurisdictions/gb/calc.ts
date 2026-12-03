import { ruleAt, valueAt } from "../rules";
import { addDays, addMonths, addMonthsEom, isLastDayOfMonth, iso, lastDayOfMonth, parse, taxYearStart } from "./dates";
import { EIS_LIMITS, EIS_LIMITS_NI, EMI_LIMITS, EMI_LIMITS_NI, EMI_NOTICE, SEIS_LIMITS, STAMP_DUTY, type EisLimits, type EmiLimits, type SeisLimits } from "./rules-data";

/**
 * UK calculators. Pure functions; every date is an ISO string passed in. Each one maps to a rule in
 * rules-data.ts or a cited section in sources.ts.
 */

/* ------------------------------------------- Share issues and transfers ------------------------------------------ */

/** SH01 return of allotment: within one month of the allotment (CA 2006 s.555). */
export function sh01Due(allotmentDate: string): string {
  return addMonths(allotmentDate, 1);
}

/** Share certificates ready within two months of allotment (s.769) or of a transfer being lodged (s.776). */
export function certificatesDue(date: string): string {
  return addMonths(date, 2);
}

/** Special resolutions (and other s.29 resolutions) to Companies House within 15 days (s.30). */
export function resolutionFilingDue(passedOn: string): string {
  return addDays(passedOn, 15);
}

/** Proposed written resolution lapses at the end of 28 days beginning with the circulation date (s.297). */
export function writtenResolutionLapses(circulatedOn: string): string {
  return addDays(circulatedOn, 27);
}

export interface StampDutyResult {
  duty: number;
  /** Certificate 1 on the back of the stock transfer form when consideration is £1,000 or less. */
  certificate: "none" | "certificate-1";
  /** Date by which the form must be emailed to HMRC and the duty paid, or null when nothing is payable. */
  dueBy: string | null;
  note?: string;
}

/**
 * Stamp Duty on a paper share transfer (stock transfer form). 0.5% of the consideration when it is over £1,000,
 * rounded up to the nearest £5; form and payment to HMRC within 30 days of signing. `partOfLargerSeries` is true
 * when the transfer is part of a bigger transaction or series over £1,000 (then certificate 1 cannot be used).
 */
export function stampDuty(consideration: number, signedOn: string, opts: { partOfLargerSeries?: boolean } = {}): StampDutyResult {
  const r = valueAt(STAMP_DUTY, signedOn, { rate: 0.005, threshold: 1000, roundTo: 5, dueDays: 30 });
  if (!(consideration > 0)) return { duty: 0, certificate: "none", dueBy: null, note: "No consideration: no duty and usually no need to send the form to HMRC." };
  if (consideration <= r.threshold && !opts.partOfLargerSeries) return { duty: 0, certificate: "certificate-1", dueBy: null };
  const duty = Math.ceil((consideration * r.rate) / r.roundTo - 1e-9) * r.roundTo;
  return { duty, certificate: "none", dueBy: addDays(signedOn, r.dueDays) };
}

/* ------------------------------------------- EMI ---------------------------------------------------------------- */

/** Date HMRC must be told about an EMI option grant, using the rule in force on the grant date. */
export function emiNotificationDue(grantDate: string): string {
  const rule = ruleAt(EMI_NOTICE, grantDate)?.value ?? { kind: "6-july-after-tax-year" as const };
  if (rule.kind === "days-after-grant") return addDays(grantDate, rule.days);
  return `${taxYearStart(grantDate) + 1}-07-06`;
}

/** Annual ERS return for a tax year (named by its start year): 6 July after it ends. */
export function ersReturnDue(taxYear: number): string {
  return `${taxYear + 1}-07-06`;
}

/** A VAL231 valuation agreed with HMRC is valid for 90 days from agreement. */
export function emiValuationExpires(agreedOn: string): string {
  return addDays(agreedOn, 90);
}

/** EMI relief survives a disqualifying event only if the option is exercised within 90 days of it. */
export function emiDisqualifyingEventDeadline(eventDate: string): string {
  return addDays(eventDate, 90);
}

export function emiLimitsAt(grantDate: string, opts: { niGoodsOrElectricity?: boolean } = {}): EmiLimits {
  const rules = opts.niGoodsOrElectricity ? EMI_LIMITS_NI : EMI_LIMITS;
  return ruleAt(rules, grantDate)!.value;
}

export interface EmiCompanyCheck {
  ok: boolean;
  checks: { label: string; ok: boolean }[];
  limits: EmiLimits;
}

/** Company-level EMI tests that are numbers. Qualitative tests (independence, trade, UK presence) need an adviser. */
export function emiCompanyCheck(input: {
  grantDate: string;
  grossAssets: number;
  fullTimeEmployees: number;
  unexercisedOptionsValue: number;
  newGrantValue: number;
  niGoodsOrElectricity?: boolean;
}): EmiCompanyCheck {
  const l = emiLimitsAt(input.grantDate, { niGoodsOrElectricity: input.niGoodsOrElectricity });
  const checks = [
    { label: `Gross assets £${l.grossAssetsMax.toLocaleString("en-GB")} or less`, ok: input.grossAssets <= l.grossAssetsMax },
    { label: `Fewer than ${l.employeesBelow} full-time equivalent employees`, ok: input.fullTimeEmployees < l.employeesBelow },
    { label: `Unexercised EMI options £${l.companyOptionsMax.toLocaleString("en-GB")} or less after this grant`, ok: input.unexercisedOptionsValue + input.newGrantValue <= l.companyOptionsMax },
  ];
  return { ok: checks.every((c) => c.ok), checks, limits: l };
}

/* ------------------------------------------- SEIS / EIS --------------------------------------------------------- */

export function seisLimitsAt(issueDate: string): SeisLimits | undefined {
  return ruleAt(SEIS_LIMITS, issueDate)?.value;
}

export function eisLimitsAt(issueDate: string, opts: { niGoodsOrElectricity?: boolean } = {}): EisLimits {
  return ruleAt(opts.niGoodsOrElectricity ? EIS_LIMITS_NI : EIS_LIMITS, issueDate)!.value;
}

/** Share rights HMRC says break SEIS/EIS. The UI should block marking such a class SEIS/EIS-eligible. */
export function seisEisShareProblems(rights: {
  liquidationPreference?: boolean;
  redeemable?: boolean;
  cumulativeOrVariableDividend?: boolean;
  fullyPaidInCashAtIssue?: boolean;
}): string[] {
  const out: string[] = [];
  if (rights.liquidationPreference) out.push("Preferential right to the company's assets on a winding up (liquidation preference).");
  if (rights.redeemable) out.push("Shares are redeemable.");
  if (rights.cumulativeOrVariableDividend) out.push("Preferential dividend that accumulates or can be varied.");
  if (rights.fullyPaidInCashAtIssue === false) out.push("Shares must be fully paid up in cash when issued.");
  return out;
}

/** HMRC's ASA conditions for SEIS/EIS (VCM33025). Returns the problems with a proposed agreement. */
export function asaProblems(asa: { refundable: boolean; canVaryCancelOrAssign: boolean; bearsInterest: boolean; signedOn: string; longstopDate: string | null }): string[] {
  const out: string[] = [];
  if (asa.refundable) out.push("The subscription must not be refundable in any circumstances.");
  if (asa.canVaryCancelOrAssign) out.push("The agreement must not be capable of variation, cancellation or assignment.");
  if (asa.bearsInterest) out.push("The agreement must not bear interest.");
  if (!asa.longstopDate) out.push("The agreement needs a longstop date for issuing the shares.");
  else if (asa.longstopDate > addMonths(asa.signedOn, 6)) out.push("HMRC generally expects the longstop date to be no more than 6 months after signing; advance assurance is unlikely beyond that.");
  return out;
}

/* ------------------------------------------- Accounts, tax and confirmation statement --------------------------- */

/** Default accounting reference date for a company incorporated after 1 April 1996: last day of the month of the first anniversary of incorporation. */
export function defaultFirstArd(incorporatedOn: string): string {
  const { y, m } = parse(incorporatedOn);
  return iso(y + 1, m, lastDayOfMonth(y + 1, m));
}

/**
 * Accounts filing deadline for a private company (CA 2006 s.442). `periodStart` is the first day of the accounting
 * reference period, `ard` its last day. For a first period longer than 12 months the deadline is the later of
 * 9 months from the first anniversary of incorporation and 3 months after the ARD.
 */
export function accountsDue(ard: string, opts: { firstPeriod?: boolean; incorporatedOn?: string } = {}): string {
  const normal = addMonthsEom(ard, 9);
  if (!opts.firstPeriod || !opts.incorporatedOn) return normal;
  const anniversary = addMonths(opts.incorporatedOn, 12);
  if (ard < anniversary) return normal;
  const a = addMonths(anniversary, 9);
  const b = addMonthsEom(ard, 3);
  return a > b ? a : b;
}

/** Corporation tax payment: 9 months and 1 day after the accounting period ends (profits up to £1.5m). */
export function ctPaymentDue(periodEnd: string): string {
  return addDays(addMonthsEom(periodEnd, 9), 1);
}

/** Company Tax Return (CT600): 12 months after the accounting period ends. */
export function ct600Due(periodEnd: string): string {
  return addMonthsEom(periodEnd, 12);
}

/** A period of account longer than 12 months is two corporation tax accounting periods: the first 12 months, then the rest. */
export function ctAccountingPeriods(periodStart: string, periodEnd: string): { start: string; end: string }[] {
  const twelve = addDays(addMonths(periodStart, 12), -1);
  if (periodEnd <= twelve) return [{ start: periodStart, end: periodEnd }];
  return [
    { start: periodStart, end: twelve },
    { start: addDays(twelve, 1), end: periodEnd },
  ];
}

/**
 * Confirmation statement review periods (s.853A): 12 months beginning with the day of incorporation, then each
 * following 12 months. Assumes each statement is made up to the last day of its review period. Filing is due within
 * 14 days after the review period ends.
 */
export function confirmationStatements(incorporatedOn: string, count: number): { reviewEnd: string; due: string }[] {
  const out: { reviewEnd: string; due: string }[] = [];
  let start = incorporatedOn;
  for (let i = 0; i < count; i++) {
    const end = addDays(addMonths(start, 12), -1);
    out.push({ reviewEnd: end, due: addDays(end, 14) });
    start = addDays(end, 1);
  }
  return out;
}

/* ------------------------------------------- Late filing penalties ---------------------------------------------- */

/** Private company accounts penalty band by how late (Companies House table). Doubled if late two years running. */
export function accountsLatePenalty(dueDate: string, filedOn: string, lateLastYearToo = false): number {
  if (filedOn <= dueDate) return 0;
  let amount: number;
  if (filedOn <= addMonths(dueDate, 1)) amount = 150;
  else if (filedOn <= addMonths(dueDate, 3)) amount = 375;
  else if (filedOn <= addMonths(dueDate, 6)) amount = 750;
  else amount = 1500;
  return lateLastYearToo ? amount * 2 : amount;
}

/** Fixed CT600 late filing penalties: £200 after 1 day, another £200 at 3 months; £1,000 each if late 3 times in a row. Tax-geared penalties at 6 and 12 months are not included. */
export function ct600LatePenalty(dueDate: string, filedOn: string, thirdTimeInARow = false): { fixed: number; taxGeared: boolean } {
  if (filedOn <= dueDate) return { fixed: 0, taxGeared: false };
  const each = thirdTimeInARow ? 1000 : 200;
  const fixed = filedOn > addMonths(dueDate, 3) ? each * 2 : each;
  return { fixed, taxGeared: filedOn > addMonths(dueDate, 6) };
}

export { isLastDayOfMonth };
