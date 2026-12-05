/**
 * Capital: the money side of secretarial and equity work (not accounting).
 *
 * Everything here is a pure function over the cap table (`instruments`), the securities ledger
 * (`securities_events`) and a few company-secretary records the ledger can't hold on its own
 * (money received against an allotment, valuation reports, ESOP exercises, dividends).
 * Due dates are working drafts for CS review, not legal advice.
 */

import { fmtDay } from "@/lib/format";

/** Stamp duty under the Indian Stamp Act, 1899 (as amended from 1 July 2020): on the issue of shares. */
export const STAMP_DUTY_ISSUE_RATE = 0.00005; // 0.005%
/**
 * Stamp duty on a transfer of shares on delivery basis: Schedule I Article 56A(b), collected under s.9B when the transfer
 * isn't through an exchange or depository (physical SH-4 included; old Article 62 was omitted). The rate is central law
 * (Constitution, Union List entry 91); States only run collection (e-stamp, franking, share transfer stamps).
 */
export const STAMP_DUTY_TRANSFER_RATE = 0.00015; // 0.015%

/** Companies Act s.42(6): allot within 60 days of receiving application money, else refund within 15 days. */
export const ALLOT_WITHIN_DAYS = 60;
export const REFUND_WITHIN_DAYS = 15;
/**
 * PAS-3, return of allotment. Rule 12(1) of the Companies (Prospectus and Allotment of Securities) Rules: within
 * 30 days of an allotment (ESOP exercise, rights, bonus). A private placement (s.42(8), the usual funding round)
 * must be filed within 15 days; the MCA's PAS-3 instruction kit lists both.
 */
export const PAS3_WITHIN_DAYS = 30;
export const PAS3_PRIVATE_PLACEMENT_WITHIN_DAYS = 15;
/** FEMA (NDI) Rules: FC-GPR within 30 days of issue to a person resident outside India. */
export const FCGPR_WITHIN_DAYS = 30;
/**
 * FEMA pricing for issues to non-residents (NDI Rule 21; RBI Master Direction para 8.11): the fair-value certificate
 * may be at most 90 days old on the investment date. (The old income-tax 90-day window went with angel tax; FMV for
 * income tax is now Rule 57 of the Income-tax Rules, 2026.)
 */
export const VALUATION_ISSUE_WINDOW_DAYS = 90;
/** ESOP perquisite FMV (Income-tax Rules 2026, Rule 15(6)(d), formerly Rule 3(8)): merchant banker valuation dated up to 180 days before exercise. */
export const VALUATION_ESOP_WINDOW_DAYS = 180;
/** Companies Act s.127: pay a declared dividend within 30 days; s.124: move unpaid to the Unpaid Dividend Account within 7 days after that. */
export const DIVIDEND_PAY_DAYS = 30;
export const UNPAID_DIVIDEND_TRANSFER_DAYS = 37;

export type CapitalEntryKind = "receipt" | "valuation" | "exercise" | "dividend" | "vesting";

export interface ReceiptData {
  holder: string;
  series: string;
  amountInr: number;
  mode: "bank" | "foreign_remittance" | "other";
  reference?: string;
  /** Allotment ledger event this money was received against, when known. */
  eventId?: string | null;
}

export interface ValuationData {
  fmvPerShareInr: number;
  method: "dcf" | "nav" | "comparable" | "other";
  valuer: string;
  valuerType: "merchant_banker" | "registered_valuer" | "chartered_accountant" | "other";
  purpose: "share_issue" | "esop" | "fema" | "other";
  reportRef?: string;
}

export interface ExerciseData {
  holder: string;
  series: string;
  options: number;
  strikeInr: number;
  /** FMV per share on the exercise date, for the perquisite. */
  fmvInr: number;
  paidInr: number;
}

export interface DividendData {
  series: string;
  perShareInr: number;
  sharesEligible: number;
  kind: "interim" | "final";
  paidOn?: string | null;
}

/** A vesting schedule for one grant (holder + plan). entryDate is the vesting start date. */
export interface VestingData {
  holder: string;
  series: string;
  totalMonths: number;
  cliffMonths: number;
  frequencyMonths: 1 | 3 | 12;
}

export type CapitalEntry =
  | { id: string; kind: "receipt"; entryDate: string; data: ReceiptData; createdAt?: string }
  | { id: string; kind: "valuation"; entryDate: string; data: ValuationData; createdAt?: string }
  | { id: string; kind: "exercise"; entryDate: string; data: ExerciseData; createdAt?: string }
  | { id: string; kind: "dividend"; entryDate: string; data: DividendData; createdAt?: string }
  | { id: string; kind: "vesting"; entryDate: string; data: VestingData; createdAt?: string };

/** The slice of the cap table and ledger this module reads. */
export interface CapInstrument {
  holder: string;
  holderType: string;
  kind: string;
  series: string;
  shares: number;
  investedInr: number;
  interestPct: number;
  accruedYears: number;
  issueDate?: string | null;
}

export interface CapEvent {
  id: string;
  eventType: string;
  eventDate: string;
  kind: string;
  series: string;
  holder: string;
  counterparty: string | null;
  quantity: number;
  pricePerUnit: number;
  amountInr: number;
}

export interface CapStartup {
  faceValueInr: number;
  authorisedShares: number;
  latestValuationInr: number;
}

export interface Residency {
  name: string;
  residentStatus: string;
}

const SHARE_KINDS = new Set(["equity", "ccps"]);
const CONVERTIBLE_KINDS = new Set(["ccd", "isafe"]);
const ISSUE_EVENTS = new Set(["allotment", "opening_balance"]);

export const addDays = (iso: string, days: number) => {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

export const daysBetween = (fromIso: string, toIso: string) =>
  Math.round((Date.parse(`${toIso.slice(0, 10)}T00:00:00Z`) - Date.parse(`${fromIso.slice(0, 10)}T00:00:00Z`)) / 86_400_000);

const round2 = (n: number) => Math.round(n * 100) / 100;
const norm = (s: string) => s.trim().toLowerCase();

export interface ShareCapital {
  authorisedCapitalInr: number;
  issuedShares: number;
  paidUpCapitalInr: number;
  securitiesPremiumInr: number;
  headroomShares: number;
  headroomPct: number;
  convertiblePrincipalInr: number;
  convertibleInterestInr: number;
  totalRaisedInr: number;
}

export function shareCapital(startup: CapStartup, instruments: CapInstrument[]): ShareCapital {
  const fv = startup.faceValueInr || 10;
  let issuedShares = 0;
  let consideration = 0;
  let premium = 0;
  let convertiblePrincipalInr = 0;
  let convertibleInterestInr = 0;
  for (const i of instruments) {
    if (SHARE_KINDS.has(i.kind)) {
      issuedShares += i.shares;
      consideration += i.investedInr;
      // Founders often subscribed at par with no amount on the cap table, so premium is counted per holding and never negative.
      premium += Math.max(0, i.investedInr - i.shares * fv);
    } else if (CONVERTIBLE_KINDS.has(i.kind)) {
      convertiblePrincipalInr += i.investedInr;
      convertibleInterestInr += (i.investedInr * (i.interestPct || 0) * (i.accruedYears || 0)) / 100;
    }
  }
  const paidUpCapitalInr = issuedShares * fv;
  const securitiesPremiumInr = premium;
  const headroomShares = Math.max(0, startup.authorisedShares - issuedShares);
  return {
    authorisedCapitalInr: startup.authorisedShares * fv,
    issuedShares,
    paidUpCapitalInr,
    securitiesPremiumInr: round2(securitiesPremiumInr),
    headroomShares,
    headroomPct: startup.authorisedShares > 0 ? round2((headroomShares / startup.authorisedShares) * 100) : 0,
    convertiblePrincipalInr,
    convertibleInterestInr: round2(convertibleInterestInr),
    totalRaisedInr: consideration + convertiblePrincipalInr,
  };
}

export interface FundingRound {
  series: string;
  kinds: string[];
  firstDate: string | null;
  investors: string[];
  raisedInr: number;
  receivedInr: number;
  pendingInr: number;
}

/** Groups investor money (not founder sweat, not ESOPs) by round. */
export function fundingRounds(instruments: CapInstrument[], entries: CapitalEntry[]): FundingRound[] {
  const map = new Map<string, FundingRound>();
  for (const i of instruments) {
    const money = SHARE_KINDS.has(i.kind) || CONVERTIBLE_KINDS.has(i.kind);
    if (!money || i.investedInr <= 0) continue;
    const r = map.get(i.series) ?? { series: i.series, kinds: [], firstDate: null, investors: [], raisedInr: 0, receivedInr: 0, pendingInr: 0 };
    if (!r.kinds.includes(i.kind)) r.kinds.push(i.kind);
    if (!r.investors.includes(i.holder)) r.investors.push(i.holder);
    r.raisedInr += i.investedInr;
    if (i.issueDate && (!r.firstDate || i.issueDate < r.firstDate)) r.firstDate = i.issueDate;
    map.set(i.series, r);
  }
  for (const e of entries) {
    if (e.kind !== "receipt") continue;
    const r = map.get(e.data.series);
    if (r) r.receivedInr += e.data.amountInr;
  }
  for (const r of map.values()) r.pendingInr = Math.max(0, r.raisedInr - r.receivedInr);
  return [...map.values()].sort((a, b) => (a.firstDate ?? "9999").localeCompare(b.firstDate ?? "9999"));
}

export type CheckTone = "ok" | "due" | "late" | "info";

export interface Issuance {
  eventId: string;
  date: string;
  holder: string;
  series: string;
  kind: string;
  quantity: number;
  pricePerUnit: number;
  considerationInr: number;
  stampDutyInr: number;
  nonResident: boolean;
  receivedInr: number;
  receivedOn: string | null;
  pas3Due: string;
  fcgprDue: string | null;
  checks: { label: string; tone: CheckTone }[];
}

/** Every share issue on the ledger, with its stamp duty, money received and the forms it triggers. */
export function issuances(events: CapEvent[], entries: CapitalEntry[], residency: Residency[], today: string): Issuance[] {
  const nonResident = new Set(residency.filter((r) => r.residentStatus === "non_resident").map((r) => norm(r.name)));
  const receipts = entries.filter((e): e is Extract<CapitalEntry, { kind: "receipt" }> => e.kind === "receipt");
  const out: Issuance[] = [];
  for (const ev of events) {
    if (!ISSUE_EVENTS.has(ev.eventType) || !SHARE_KINDS.has(ev.kind) || ev.quantity <= 0) continue;
    const considerationInr = ev.amountInr > 0 ? ev.amountInr : ev.quantity * ev.pricePerUnit;
    const mine = receipts.filter(
      (r) => r.data.eventId === ev.id || (!r.data.eventId && norm(r.data.holder) === norm(ev.holder) && r.data.series === ev.series),
    );
    const receivedInr = mine.reduce((s, r) => s + r.data.amountInr, 0);
    const receivedOn = mine.map((r) => r.entryDate).sort()[0] ?? null;
    // Opening balances with no recorded price (founders at par, sweat) add nothing to read here.
    if (ev.eventType === "opening_balance" && considerationInr <= 0) continue;
    const nr = nonResident.has(norm(ev.holder));
    // Share issues for money are treated as private placements (s.42), the stricter 15-day deadline.
    const pas3Due = addDays(ev.eventDate, PAS3_PRIVATE_PLACEMENT_WITHIN_DAYS);
    const fcgprDue = nr ? addDays(ev.eventDate, FCGPR_WITHIN_DAYS) : null;
    const checks: Issuance["checks"] = [];
    const opening = ev.eventType === "opening_balance";
    if (considerationInr > 0) {
      if (receivedOn) {
        const gap = daysBetween(receivedOn, ev.eventDate);
        if (gap > ALLOT_WITHIN_DAYS) checks.push({ label: `Allotted ${gap} days after money came in (limit ${ALLOT_WITHIN_DAYS})`, tone: "late" });
        else checks.push({ label: "Allotted within 60 days of receipt", tone: "ok" });
      } else if (!opening) {
        checks.push({ label: "Record when the money came in", tone: "info" });
      }
      if (receivedInr > 0 && receivedInr + 1 < considerationInr) {
        checks.push({ label: `₹${Math.round(considerationInr - receivedInr).toLocaleString("en-IN")} not yet received`, tone: "due" });
      }
    }
    if (!opening && considerationInr <= 0) {
      // Shares can't be issued at a discount (s.53), so an allotment with no price means the price wasn't recorded.
      checks.push({ label: "Add the issue price (at least face value, s.53)", tone: "info" });
    }
    if (!opening) {
      const pasLeft = daysBetween(today, pas3Due);
      if (pasLeft >= 0 && pasLeft <= PAS3_PRIVATE_PLACEMENT_WITHIN_DAYS) checks.push({ label: `PAS-3 due ${fmtDay(pas3Due)}`, tone: "due" });
      if (fcgprDue) {
        const left = daysBetween(today, fcgprDue);
        if (left >= 0 && left <= FCGPR_WITHIN_DAYS) checks.push({ label: `FC-GPR due ${fmtDay(fcgprDue)}`, tone: "due" });
      }
    }
    out.push({
      eventId: ev.id,
      date: ev.eventDate,
      holder: ev.holder,
      series: ev.series,
      kind: ev.kind,
      quantity: ev.quantity,
      pricePerUnit: ev.pricePerUnit || (ev.quantity > 0 ? considerationInr / ev.quantity : 0),
      considerationInr,
      stampDutyInr: Math.ceil(considerationInr * STAMP_DUTY_ISSUE_RATE),
      nonResident: nr,
      receivedInr,
      receivedOn,
      pas3Due,
      fcgprDue,
      checks,
    });
  }
  return out.sort((a, b) => b.date.localeCompare(a.date));
}

export interface TransferRecord {
  date: string;
  from: string;
  to: string;
  series: string;
  quantity: number;
  pricePerUnit: number;
  considerationInr: number;
  stampDutyInr: number;
}

export function transfers(events: CapEvent[]): TransferRecord[] {
  return events
    .filter((e) => e.eventType === "transfer_in")
    .map((e) => {
      const considerationInr = e.amountInr > 0 ? e.amountInr : e.quantity * e.pricePerUnit;
      return {
        date: e.eventDate,
        from: e.counterparty ?? "—",
        to: e.holder,
        series: e.series,
        quantity: e.quantity,
        pricePerUnit: e.pricePerUnit,
        considerationInr,
        stampDutyInr: Math.ceil(considerationInr * STAMP_DUTY_TRANSFER_RATE),
      };
    })
    .sort((a, b) => b.date.localeCompare(a.date));
}

export interface ValuationStatus {
  latest: Extract<CapitalEntry, { kind: "valuation" }> | null;
  ageDays: number | null;
  validForIssueUntil: string | null;
  validForEsopUntil: string | null;
  issueBelowFmv: { holder: string; series: string; date: string; price: number }[];
}

/** Is there a fresh enough FMV report for the next issue / exercise, and did any foreign issue go below FMV? */
export function valuationStatus(entries: CapitalEntry[], issues: Issuance[], today: string): ValuationStatus {
  const vals = entries
    .filter((e): e is Extract<CapitalEntry, { kind: "valuation" }> => e.kind === "valuation")
    .sort((a, b) => b.entryDate.localeCompare(a.entryDate));
  const latest = vals[0] ?? null;
  const issueBelowFmv: ValuationStatus["issueBelowFmv"] = [];
  for (const iss of issues) {
    if (!iss.nonResident || iss.pricePerUnit <= 0) continue;
    // The report in force on the issue date: the newest one dated on or before it.
    const v = vals.find((x) => x.entryDate <= iss.date);
    if (v && iss.pricePerUnit + 0.005 < v.data.fmvPerShareInr) {
      issueBelowFmv.push({ holder: iss.holder, series: iss.series, date: iss.date, price: iss.pricePerUnit });
    }
  }
  return {
    latest,
    ageDays: latest ? daysBetween(latest.entryDate, today) : null,
    validForIssueUntil: latest ? addDays(latest.entryDate, VALUATION_ISSUE_WINDOW_DAYS) : null,
    validForEsopUntil: latest ? addDays(latest.entryDate, VALUATION_ESOP_WINDOW_DAYS) : null,
    issueBelowFmv,
  };
}

export interface ExerciseRow {
  id: string;
  date: string;
  holder: string;
  series: string;
  options: number;
  strikeInr: number;
  fmvInr: number;
  exercisePriceTotalInr: number;
  paidInr: number;
  perquisiteInr: number;
  stampDutyInr: number;
  pas3Due: string;
}

/** ESOP exercises: what the employee pays, the taxable perquisite (FMV minus strike) and the allotment paperwork. */
export function exercises(entries: CapitalEntry[]): ExerciseRow[] {
  return entries
    .filter((e): e is Extract<CapitalEntry, { kind: "exercise" }> => e.kind === "exercise")
    .map((e) => {
      const total = e.data.options * e.data.strikeInr;
      return {
        id: e.id,
        date: e.entryDate,
        holder: e.data.holder,
        series: e.data.series,
        options: e.data.options,
        strikeInr: e.data.strikeInr,
        fmvInr: e.data.fmvInr,
        exercisePriceTotalInr: total,
        paidInr: e.data.paidInr,
        perquisiteInr: Math.max(0, (e.data.fmvInr - e.data.strikeInr) * e.data.options),
        stampDutyInr: Math.ceil(total * STAMP_DUTY_ISSUE_RATE),
        pas3Due: addDays(e.entryDate, PAS3_WITHIN_DAYS),
      };
    })
    .sort((a, b) => b.date.localeCompare(a.date));
}

export interface DividendRow {
  id: string;
  declaredOn: string;
  kind: "interim" | "final";
  series: string;
  perShareInr: number;
  sharesEligible: number;
  totalInr: number;
  payBy: string;
  unpaidAccountBy: string;
  paidOn: string | null;
  tone: CheckTone;
}

export function dividends(entries: CapitalEntry[], today: string): DividendRow[] {
  return entries
    .filter((e): e is Extract<CapitalEntry, { kind: "dividend" }> => e.kind === "dividend")
    .map((e) => {
      const payBy = addDays(e.entryDate, DIVIDEND_PAY_DAYS);
      const paidOn = e.data.paidOn ?? null;
      const tone: CheckTone = paidOn ? (paidOn <= payBy ? "ok" : "late") : today > payBy ? "late" : "due";
      return {
        id: e.id,
        declaredOn: e.entryDate,
        kind: e.data.kind,
        series: e.data.series,
        perShareInr: e.data.perShareInr,
        sharesEligible: e.data.sharesEligible,
        totalInr: round2(e.data.perShareInr * e.data.sharesEligible),
        payBy,
        unpaidAccountBy: addDays(e.entryDate, UNPAID_DIVIDEND_TRANSFER_DAYS),
        paidOn,
        tone,
      };
    })
    .sort((a, b) => b.declaredOn.localeCompare(a.declaredOn));
}

export interface CapitalOverview {
  capital: ShareCapital;
  rounds: FundingRound[];
  issues: Issuance[];
  transfers: TransferRecord[];
  valuation: ValuationStatus;
  exercises: ExerciseRow[];
  dividends: DividendRow[];
  stampDutyTotalInr: number;
  attention: { label: string; tone: CheckTone }[];
}

export function buildCapitalOverview(input: {
  startup: CapStartup;
  instruments: CapInstrument[];
  events: CapEvent[];
  entries: CapitalEntry[];
  residency: Residency[];
  today: string;
}): CapitalOverview {
  const { startup, instruments, events, entries, residency, today } = input;
  const capital = shareCapital(startup, instruments);
  const rounds = fundingRounds(instruments, entries);
  const issues = issuances(events, entries, residency, today);
  const tr = transfers(events);
  const valuation = valuationStatus(entries, issues, today);
  const ex = exercises(entries);
  const dv = dividends(entries, today);
  const stampDutyTotalInr =
    issues.reduce((s, i) => s + i.stampDutyInr, 0) + tr.reduce((s, t) => s + t.stampDutyInr, 0) + ex.reduce((s, x) => s + x.stampDutyInr, 0);

  const attention: CapitalOverview["attention"] = [];
  for (const iss of issues) for (const c of iss.checks) if (c.tone === "late" || c.tone === "due") attention.push({ label: `${iss.holder} · ${c.label}`, tone: c.tone });
  for (const b of valuation.issueBelowFmv) attention.push({ label: `${b.holder} was issued ${b.series} below FMV on ${fmtDay(b.date)} (FEMA pricing floor)`, tone: "late" });
  if (!valuation.latest) attention.push({ label: "No valuation report on file. Add one before the next issue or ESOP exercise.", tone: "info" });
  else if (valuation.ageDays !== null && valuation.ageDays > VALUATION_ISSUE_WINDOW_DAYS)
    attention.push({ label: `Valuation is ${valuation.ageDays} days old: a foreign issue needs a report under 90 days old`, tone: "info" });
  if (capital.headroomPct < 10 && startup.authorisedShares > 0)
    attention.push({ label: `Only ${capital.headroomPct}% authorised capital left: increase it (SH-7) before the next round`, tone: "due" });
  for (const d of dv) if (!d.paidOn) attention.push({ label: `Pay the ${d.kind} dividend by ${fmtDay(d.payBy)}`, tone: d.tone });
  return { capital, rounds, issues, transfers: tr, valuation, exercises: ex, dividends: dv, stampDutyTotalInr, attention };
}
