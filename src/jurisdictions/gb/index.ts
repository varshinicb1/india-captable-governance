import type { CompanyProfile, Deadline, ExerciseTaxInput, ExerciseTaxResult, IdCheck, JurisdictionPack, LateFeeInput, LateFeeResult } from "../types";
import { S } from "./sources";
import { addDays, addMonths, daysBetween, iso, isLastDayOfMonth, lastDayOfMonth, parse, taxYearStart } from "./dates";
import { accountsDue, accountsLatePenalty, confirmationStatements, ct600Due, ct600LatePenalty, ctAccountingPeriods, ctPaymentDue, defaultFirstArd, emiDisqualifyingEventDeadline, ersReturnDue } from "./calc";
import { REVIEW_ITEMS } from "./review";

/**
 * United Kingdom pack (England & Wales, Scotland, Northern Ireland: one Companies Act 2006, differences as rules).
 *
 * Tier "beta": built from legislation.gov.uk and GOV.UK (Companies House, HMRC) read on 2026-12-03, not yet signed
 * off by a UK solicitor or accountant. Open questions are in review.ts (REVIEW_ITEMS) and must stay flagged in the UI.
 *
 * Copy rule: Stakethread prepares filing-ready forms; it does not file at Companies House or HMRC for customers.
 * Research spec: project folder jurisdictions/uk/uk-pack-spec.md.
 */

const VERIFY = "Beta rule from GOV.UK sources; confirm with your accountant.";

/* ------------------------------------------- Identifier checks ----------------------------------------------------- */

const empty = (v: string): IdCheck | null => (v.trim() ? null : { status: "empty" });

/** Companies House company number: 8 characters. England & Wales digits; Scotland SC; Northern Ireland NI (older R0). */
export function checkCompanyNumber(raw: string): IdCheck {
  const e = empty(raw);
  if (e) return e;
  const v = raw.trim().toUpperCase().replace(/\s+/g, "");
  if (/^\d{1,8}$/.test(v)) return v.length === 8 ? { status: "ok" } : { status: "warn", note: `Company numbers have 8 characters; did you mean ${v.padStart(8, "0")}?` };
  if (/^(SC|NI|R0)\d{6}$/.test(v)) return { status: "ok" };
  if (/^(OC|SO|NC)\d{6}$/.test(v)) return { status: "warn", note: "This looks like an LLP number, not a company limited by shares." };
  if (/^[A-Z]{2}\d{6}$/.test(v)) return { status: "warn", note: "Unusual prefix for a private limited company; check it on Companies House." };
  return { status: "error", note: "A company number is 8 digits, or SC / NI followed by 6 digits." };
}

/** Which part of the UK a company is registered in, from its number (for the trading-disclosure line). */
export function partOfUk(companyNumber: string): "England and Wales" | "Scotland" | "Northern Ireland" {
  const v = companyNumber.trim().toUpperCase();
  if (v.startsWith("SC") || v.startsWith("SO")) return "Scotland";
  if (v.startsWith("NI") || v.startsWith("R0") || v.startsWith("NC")) return "Northern Ireland";
  return "England and Wales";
}

function checkUtr(raw: string): IdCheck {
  const e = empty(raw);
  if (e) return e;
  const v = raw.replace(/\s+/g, "");
  return /^\d{10}$/.test(v) ? { status: "ok" } : { status: "error", note: "A Unique Taxpayer Reference is 10 digits." };
}

function checkVat(raw: string): IdCheck {
  const e = empty(raw);
  if (e) return e;
  const v = raw.toUpperCase().replace(/\s+/g, "");
  if (/^(GB|XI)(\d{9}|\d{12}|GD\d{3}|HA\d{3})$/.test(v)) return { status: "ok", note: "Format only; check it on HMRC's VAT number checker." };
  if (/^\d{9}$/.test(v)) return { status: "warn", note: "Add the GB prefix." };
  return { status: "error", note: "A UK VAT number is GB followed by 9 digits (12 for a branch)." };
}

function checkPayeRef(raw: string): IdCheck {
  const e = empty(raw);
  if (e) return e;
  return /^\d{3}\s?\/\s?[A-Z0-9]{1,10}$/i.test(raw.trim()) ? { status: "ok" } : { status: "error", note: "An employer PAYE reference looks like 123/AB45678." };
}

function checkNino(raw: string): IdCheck {
  const e = empty(raw);
  if (e) return e;
  const v = raw.toUpperCase().replace(/\s+/g, "");
  if (!/^[A-CEGHJ-PR-TW-Z][A-CEGHJ-NPR-TW-Z]\d{6}[A-D]$/.test(v) || /^(BG|GB|NK|KN|TN|NT|ZZ)/.test(v)) return { status: "error", note: "A National Insurance number looks like AB 12 34 56 C." };
  return { status: "ok" };
}

function checkPersonalCode(raw: string): IdCheck {
  const e = empty(raw);
  if (e) return e;
  return raw.trim().length >= 8 ? { status: "ok", note: "Format not checked; Companies House validates it when you file." } : { status: "warn", note: "This looks too short for a Companies House personal code." };
}

/* ------------------------------------------- Recurring deadlines -------------------------------------------------- */

function ardBefore(start: { month: number; day: number }, year: number): string {
  // Last day of the financial year that starts on `start` in `year`: the day before the next start.
  return addDays(iso(year + 1, start.month, start.day), -1);
}

function nextArd(ard: string): string {
  if (isLastDayOfMonth(ard)) {
    const { y, m } = parse(ard);
    return iso(y + 1, m, lastDayOfMonth(y + 1, m));
  }
  return addMonths(ard, 12);
}

function periodsOfAccount(from: string, to: string, c: CompanyProfile, fallbackStart: { month: number; day: number }): { start: string; end: string; first: boolean }[] {
  const out: { start: string; end: string; first: boolean }[] = [];
  const stopAfter = to;
  if (c.incorporatedOn) {
    let end: string;
    if (c.fiscalYearStart) {
      const { y } = parse(c.incorporatedOn);
      end = ardBefore(c.fiscalYearStart, y - 1);
      while (end <= c.incorporatedOn) end = ardBefore(c.fiscalYearStart, parse(end).y);
    } else {
      end = defaultFirstArd(c.incorporatedOn);
    }
    let start = c.incorporatedOn;
    let first = true;
    while (start <= stopAfter) {
      out.push({ start, end, first });
      start = addDays(end, 1);
      end = nextArd(end);
      first = false;
    }
    return out;
  }
  const fy = c.fiscalYearStart ?? fallbackStart;
  for (let y = parse(from).y - 3; y <= parse(to).y; y++) {
    const end = ardBefore(fy, y);
    out.push({ start: addDays(ardBefore(fy, y - 1), 1), end, first: false });
  }
  return out;
}

function recurring(from: string, to: string, c: CompanyProfile): Deadline[] {
  const out: Deadline[] = [];
  const add = (d: Deadline) => {
    if (d.dueDate >= from && d.dueDate <= to && !out.some((x) => x.key === d.key)) out.push(d);
  };

  for (const p of periodsOfAccount(from, to, c, pack.locale.fiscalYearStart)) {
    add({
      key: `gb-accounts-${p.end}`,
      title: `Annual accounts to Companies House (year ending ${p.end})`,
      authority: "Companies House",
      frequency: "Yearly",
      dueDate: accountsDue(p.end, { firstPeriod: p.first, incorporatedOn: c.incorporatedOn }),
      penaltyRisk: "Automatic penalty from £150 (up to 1 month late) to £1,500 (over 6 months); doubled if late two years running.",
      form: "AA",
      source: S.ca2006s442,
    });
    for (const ap of ctAccountingPeriods(p.start, p.end)) {
      add({
        key: `gb-ct-payment-${ap.end}`,
        title: `Corporation Tax payment (accounting period ending ${ap.end})`,
        authority: "HMRC",
        frequency: "Yearly",
        dueDate: ctPaymentDue(ap.end),
        penaltyRisk: "Interest on late payment. Profits over £1.5m pay by quarterly instalments instead. " + VERIFY,
        source: S.hmrcCtPay,
      });
      add({
        key: `gb-ct600-${ap.end}`,
        title: `Company Tax Return CT600 (accounting period ending ${ap.end})`,
        authority: "HMRC",
        frequency: "Yearly",
        dueDate: ct600Due(ap.end),
        penaltyRisk: "£200 after 1 day, another £200 at 3 months, then 10% of unpaid tax at 6 and 12 months.",
        form: "CT600",
        source: S.hmrcCt600,
      });
    }
  }

  if (c.incorporatedOn) {
    for (const cs of confirmationStatements(c.incorporatedOn, Math.max(1, parse(to).y - parse(c.incorporatedOn).y + 1))) {
      add({
        key: `gb-cs01-${cs.reviewEnd}`,
        title: `Confirmation statement (review period ending ${cs.reviewEnd}), with every director's identity verification code`,
        authority: "Companies House",
        frequency: "Yearly",
        dueDate: cs.due,
        penaltyRisk: "Not filing is an offence and can lead to the company being struck off. £50 fee online.",
        form: "CS01",
        source: S.ca2006s853A,
      });
    }
  }

  for (let y = parse(from).y - 1; y <= parse(to).y; y++) {
    add({
      key: `gb-ers-${y}`,
      title: `Employment related securities return for ${y}-${String((y + 1) % 100).padStart(2, "0")} (if you have a registered share scheme or gave employees shares or options; nil return if nothing happened)`,
      authority: "HMRC",
      frequency: "Yearly",
      dueDate: ersReturnDue(y),
      penaltyRisk: "Late filing penalties; for EMI, late or missing reports can put tax relief at risk. " + VERIFY,
      form: "ERS",
      source: S.hmrcErs,
    });
  }

  if (c.payroll) {
    for (let y = parse(from).y - 1; y <= parse(to).y + 1; y++) {
      for (let m = 1; m <= 12; m++) {
        const due = iso(y, m, 22);
        add({
          key: `gb-paye-${due.slice(0, 7)}`,
          title: "PAYE and National Insurance payment (tax month ending the 5th)",
          authority: "HMRC",
          frequency: "Monthly",
          dueDate: due,
          penaltyRisk: "Late payment penalties and interest. Quarterly payers pay on the 22nd after each quarter instead.",
          source: S.hmrcPaye,
        });
      }
      add({
        key: `gb-p60-${y}`,
        title: "Give P60s to employees",
        authority: "HMRC",
        frequency: "Yearly",
        dueDate: `${y}-05-31`,
        penaltyRisk: VERIFY,
        form: "P60",
        source: S.hmrcP60,
      });
      add({
        key: `gb-p11d-${y}`,
        title: y >= 2027 ? "P11D(b) and P11D for benefits not payrolled (most benefits must be payrolled from 6 April 2027)" : "P11D and P11D(b) for expenses and benefits",
        authority: "HMRC",
        frequency: "Yearly",
        dueDate: `${y}-07-06`,
        penaltyRisk: VERIFY,
        form: "P11D",
        source: S.hmrcP11d,
      });
    }
  }

  return out.sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.key.localeCompare(b.key));
}

/* ------------------------------------------- Late fees ---------------------------------------------------------- */

function lateFee(i: LateFeeInput): LateFeeResult {
  const daysLate = Math.max(0, daysBetween(i.dueDate, i.on));
  const form = i.form.toUpperCase();
  if (form === "AA" || form === "ACCOUNTS") {
    return {
      form,
      daysLate,
      amount: accountsLatePenalty(i.dueDate, i.on, Boolean(i.repeatDefault)),
      certainty: "rule",
      basis: "Companies House late filing penalties for private companies: £150 / £375 / £750 / £1,500 by lateness, doubled if late two years in a row.",
    };
  }
  if (form === "CT600") {
    const r = ct600LatePenalty(i.dueDate, i.on, Boolean(i.repeatDefault));
    return {
      form,
      daysLate,
      amount: r.fixed,
      certainty: r.taxGeared ? "estimate" : "rule",
      basis: "HMRC: £200 after 1 day, another £200 at 3 months (£1,000 each if late 3 times in a row).",
      note: r.taxGeared ? "Over 6 months late: HMRC also adds 10% of unpaid tax (and another 10% at 12 months), not included here." : undefined,
    };
  }
  return { form, daysLate, amount: null, certainty: "verify", basis: "No fixed late fee in the pack for this form.", note: "Late Companies House event filings are offences rather than fixed fees; ask your accountant." };
}

/* ------------------------------------------- Exercise tax ------------------------------------------------------- */

function exerciseTax(i: ExerciseTaxInput): ExerciseTaxResult {
  const kind = String(i.flags?.scheme ?? (i.flags?.emi ? "emi" : "unapproved"));
  const spreadPerShare = Math.max(0, i.fmv - i.strike);
  const notes: string[] = ["Estimate only: income tax at your marginal rate; National Insurance not included. Confirm with a tax adviser."];
  const checks: { label: string; ok: boolean }[] = [];
  let taxable = spreadPerShare * i.options;

  if (kind === "emi") {
    const grantMv = Number(i.flags?.marketValueAtGrant ?? i.strike);
    const spreadAtGrant = Math.max(0, Math.min(i.fmv, grantMv) - i.strike);
    checks.push({ label: "Exercise price at least the market value at grant", ok: i.strike >= grantMv });
    let disqualified = false;
    if (i.leavingDate) {
      const window = emiDisqualifyingEventDeadline(i.leavingDate);
      const ok = i.exerciseDate <= window;
      checks.push({ label: `Exercised within 90 days of leaving (by ${window})`, ok });
      disqualified = !ok;
    }
    taxable = disqualified ? spreadPerShare * i.options : spreadAtGrant * i.options;
    notes.push(disqualified ? "Exercised more than 90 days after a disqualifying event: growth after the event is taxed (simplified here as the whole spread)." : "Qualifying EMI exercise: no income tax on growth since grant.");
  } else if (kind === "csop") {
    const grantDate = typeof i.flags?.grantDate === "string" ? i.flags.grantDate : null;
    const ok = Boolean(grantDate && i.exerciseDate >= addMonths(grantDate, 36) && i.exerciseDate <= addMonths(grantDate, 120));
    checks.push({ label: "Exercised between 3 and 10 years after grant", ok });
    if (ok) taxable = 0;
  }

  const tax = Math.round(taxable * (i.marginalRatePct / 100));
  const readilyConvertible = Boolean(i.flags?.readilyConvertible);
  if (taxable > 0) notes.push(readilyConvertible ? "Shares are readily convertible assets: the employer must run PAYE and National Insurance now." : "Not readily convertible: the employee reports income tax through Self Assessment.");
  return {
    taxable,
    tax,
    withheldNow: readilyConvertible ? tax : 0,
    deferred: false,
    taxDueBy: taxable > 0 && !readilyConvertible ? `${taxYearStart(i.exerciseDate) + 2}-01-31` : null,
    netCashToExercise: i.strike * i.options + (readilyConvertible ? tax : 0),
    checks,
    notes,
  };
}

/* ------------------------------------------- The pack ----------------------------------------------------------- */

const pack: JurisdictionPack = {
  code: "gb",
  country: "GB",
  name: "United Kingdom",
  tier: "beta",
  version: "0.1.0",
  reviewedOn: "2026-12-03",
  reviewDueBy: "2027-04-05",
  reviewer: null,

  locale: {
    currency: "GBP",
    numberLocale: "en-GB",
    compact: "western",
    dateOrder: "dmy",
    timeZone: "Europe/London",
    languages: ["en"],
    fiscalYearStart: { month: 4, day: 1 },
  },

  address: {
    regionLabel: "County (optional)",
    regions: {},
    postalCodeLabel: "Postcode",
    postalCodePattern: "^([A-Za-z]{1,2}\\d[A-Za-z\\d]? ?\\d[A-Za-z]{2}|GIR ?0AA)$",
  },

  entityTypes: [
    { id: "ltd", label: "Private company limited by shares", suffix: "Ltd", hasShareCapital: true, default: true },
    { id: "plc", label: "Public limited company", suffix: "plc", hasShareCapital: true },
    { id: "llp", label: "Limited liability partnership", suffix: "LLP", hasShareCapital: false },
  ],

  identifiers: [
    { id: "company-number", label: "Company number", appliesTo: "company", required: true, example: "12345678", onLetterhead: true, validate: checkCompanyNumber },
    { id: "utr", label: "Corporation Tax UTR", appliesTo: "company", required: false, example: "1234567890", sensitive: true, validate: checkUtr },
    { id: "vat", label: "VAT registration number", appliesTo: "company", required: false, example: "GB123456789", onLetterhead: true, validate: checkVat },
    { id: "paye-ref", label: "Employer PAYE reference", appliesTo: "company", required: false, example: "123/AB45678", sensitive: true, validate: checkPayeRef },
    { id: "nino", label: "National Insurance number", appliesTo: "person", required: false, example: "AB123456C", sensitive: true, validate: checkNino },
    { id: "ch-personal-code", label: "Companies House personal code (identity verified)", appliesTo: "director", required: true, sensitive: true, validate: checkPersonalCode },
  ],

  shareClasses: [
    { kind: "equity", label: "Ordinary shares", description: "Include A/B ordinary classes; SEIS/EIS shares must be ordinary shares without preferential asset rights." },
    { kind: "ccps", label: "Preferred shares", description: "Investor class with rights set in the articles (liquidation preference breaks SEIS/EIS)." },
    { kind: "ccd", label: "Convertible loan note" },
    { kind: "isafe", label: "Advance subscription agreement (ASA)", description: "No refund, interest or variation; longstop usually within 6 months for SEIS/EIS." },
    { kind: "esop_pool", label: "Option pool (unallocated)" },
    { kind: "esop_grant", label: "Option grant (EMI, CSOP or unapproved)" },
    { kind: "phantom", label: "Phantom shares" },
    { kind: "warrant", label: "Warrant" },
    { kind: "sar", label: "Share appreciation rights (cash-settled)" },
  ],

  registers: [
    { id: "members", label: "Register of members", basis: "Companies Act 2006 s.113", view: "members", source: S.ca2006s113 },
    { id: "allotments", label: "Share issues (allotments)", basis: "Your record behind SH01 returns; not a separate statutory register", view: "allotments", source: S.ca2006s555 },
    { id: "transfers", label: "Share transfers", basis: "Your record of stock transfer forms; the register of members is the legal record", view: "transfers", source: S.hmrcStamp },
    { id: "esop", label: "Option ledger (EMI, CSOP, unapproved)", basis: "Supports HMRC notifications and the annual ERS return", view: "esop", source: S.hmrcErs },
    {
      id: "directors",
      label: "Directors and PSCs (your records; Companies House holds the official register)",
      basis: "Company registers of directors, secretaries and PSCs abolished from 18 November 2025",
      view: "directors",
      source: S.ca2006s162,
    },
  ],

  filings: {
    registry: "Companies House",
    registryUrl: "https://www.gov.uk/government/organisations/companies-house",
    recurring,
    eventForms: [
      { form: "SH01", trigger: "Allotment of shares: return of allotment with statement of capital within one month", dueWithinDays: null, source: S.ca2006s555 },
      { form: "RES", trigger: "Special resolution (and other resolutions under s.29) within 15 days", dueWithinDays: 15, source: S.ca2006s30 },
      { form: "SH02", trigger: "Sub-division or consolidation of shares, within one month", dueWithinDays: null, source: S.chEvents },
      { form: "SH10", trigger: "Variation of class rights, within one month", dueWithinDays: null, source: S.chEvents },
      { form: "SH03", trigger: "Company buys back its own shares, within 28 days (stamp duty may be due on the SH03)", dueWithinDays: 28, source: S.chEvents },
      { form: "SH19", trigger: "Reduction of capital by solvency statement, within 15 days of the resolution", dueWithinDays: 15, source: S.chEvents },
      { form: "PSC01-PSC09", trigger: "Change in people with significant control, within 14 days of confirming it", dueWithinDays: 14, source: S.chPsc },
      { form: "AP01/CH01/TM01", trigger: "Director appointed, details changed or left (new directors must be identity verified). 14 days: verify", dueWithinDays: 14, source: S.chEvents },
      { form: "MR01", trigger: "Charge (security) created; 21 days: verify", dueWithinDays: 21, source: S.ca2006s859A },
      { form: "Stock transfer form", trigger: "Transfer for over £1,000: email to HMRC and pay 0.5% Stamp Duty within 30 days of signing", dueWithinDays: 30, source: S.hmrcStamp },
      { form: "EMI notification", trigger: "EMI option granted: tell HMRC by 6 July after the tax year of grant (grants from 6 April 2024)", dueWithinDays: null, source: S.hmrcEmiNotify },
      { form: "SEIS1/EIS1", trigger: "After SEIS/EIS shares are issued and 4 months of trading (SEIS: or 70% spent)", dueWithinDays: null, source: S.hmrcEis },
    ],
    lateFee,
  },

  equityPlan: {
    planName: "Share option scheme",
    optionTypes: [
      { id: "emi", label: "EMI options", description: "Tax-advantaged options for qualifying companies; HMRC notification by 6 July after the tax year of grant." },
      { id: "csop", label: "CSOP options", description: "Tax-advantaged, up to £60,000 per employee; exercise 3 to 10 years after grant." },
      { id: "unapproved", label: "Unapproved options", description: "No tax advantage: income tax on the spread at exercise." },
      { id: "growth", label: "Growth shares", description: "Shares that share only in value above a hurdle; usually with a s.431 election." },
      { id: "phantom", label: "Phantom shares / SARs", description: "Cash bonus linked to share value; taxed as pay." },
    ],
    exerciseTax,
    notes: [
      "EMI limits from 6 April 2026: gross assets up to £120m, fewer than 500 employees, £6m of unexercised options, exercise within 15 years (old limits for NI companies trading in goods or electricity).",
      "EMI per-employee limit: £250,000 of unexercised options. Employees must work at least 25 hours a week or 75% of their working time.",
      "Register each scheme with HMRC and file an employment related securities return by 6 July every year, including nil returns.",
      "A VAL231 valuation agreed with HMRC lasts 90 days.",
      "Stakethread prepares filing-ready forms and reminders; you or your accountant file with HMRC and Companies House.",
    ],
    sources: [S.hmrcEmiNotify, S.hmrcEmiLimits, S.hmrcErs, S.hmrcErsRegister, S.hmrcVal231, S.itepa431],
  },

  valuation: {
    methods: [
      { id: "hmrc-val231", label: "Market value agreed with HMRC for EMI (form VAL231)", validForDays: 90, source: S.hmrcVal231 },
      { id: "hmrc-sav", label: "Value agreed with HMRC Shares and Assets Valuation for CSOP/SAYE", source: S.hmrcVal231 },
      { id: "independent", label: "Independent valuation (growth shares, SEIS/EIS rounds, transfers)" },
    ],
    notes: ["An agreed EMI value ends early in practice if a significant event happens (new funding, sale talks, new accounts); ask HMRC again."],
  },

  esign: {
    laws: [S.eca2000, S.ca2006s44],
    acceptedMethods: ["typed", "drawn", "otp"],
    exceptions: [
      "Deeds signed with a witness: the witness must be physically present. Video witnessing is not offered.",
      "Scottish companies: formal documents need an advanced or qualified electronic signature.",
      "Stock transfer forms over £1,000 must be sent to HMRC for Stamp Duty within 30 days.",
    ],
    notes: ["Board and written resolutions, option agreements and shareholders' agreements are normally signed electronically. Check your articles for any signing rules."],
  },

  privacy: {
    law: "UK GDPR and Data Protection Act 2018 (as amended by the Data (Use and Access) Act 2025)",
    regulator: "Information Commissioner's Office (ICO)",
    url: S.ukGdpr.url,
    breachNoticeHours: 72,
    notes: [
      "Report a notifiable personal data breach to the ICO within 72 hours of becoming aware of it.",
      "Personal data leaving the UK needs a transfer tool such as the IDTA or the UK Addendum. Under legal review.",
    ],
  },

  templates: { set: null, governingLaw: "Companies Act 2006" },

  letterhead: {
    footerLines: (c) => {
      const lines: string[] = [];
      const num = c.ids["company-number"]?.trim();
      if (num) lines.push(`${c.name.trim()} is registered in ${partOfUk(num)}. Company number ${num.toUpperCase()}.`);
      if (c.registeredAddress.trim()) lines.push(`Registered office: ${c.registeredAddress.trim()}`);
      const vat = c.ids.vat?.trim();
      if (vat) lines.push(`VAT number: ${vat.toUpperCase()}`);
      const contact = [c.phone, c.email, c.website].map((x) => x?.trim()).filter(Boolean).join(" · ");
      if (contact) lines.push(contact);
      return lines;
    },
    requiredItems: (c) => [
      { label: "Registered company name", done: c.name.trim().length > 1 },
      { label: "Part of the UK the company is registered in", done: Boolean(c.ids["company-number"]?.trim()) },
      { label: "Company number", done: checkCompanyNumber(c.ids["company-number"] ?? "").status === "ok" },
      { label: "Registered office address", done: c.registeredAddress.trim().length > 8 },
    ],
    source: S.disclosures,
  },

  payments: { provider: "none", taxLabel: "VAT", billingCurrency: "GBP" },

  features: {
    filings: true,
    foreignInvestment: false,
    secretarialDesk: false,
    registers: true,
    certificates: true,
    stampDuty: true,
    payroll: false,
  },

  copy: {
    companyIdLabel: "Company number",
    financialYear: "financial year",
    registrar: "Companies House",
    equityPlanShort: "options",
    disclaimer:
      "Filing-ready forms prepared from your records for you or your accountant to check and file. Stakethread does not file at Companies House or HMRC for you. UK rules are in beta: built from GOV.UK and legislation.gov.uk, not yet reviewed by a UK solicitor or accountant. Not legal or tax advice.",
  },

  sources: [S.ca2006, S.ca2006s162, S.chEvents, S.chEccta, S.chFees, S.chAccounts2028, S.hmrcCtPay, S.hmrcCt600, S.hmrcEmiNotify, S.hmrcEmiLimits, S.hmrcEisVct2026, S.hmrcStamp, S.disclosures, S.eca2000, S.ukGdpr],
};

/** Open legal/tax questions for this pack (see review.ts). The UI should show these as "under review". */
export const openReviewItems = REVIEW_ITEMS;

export default pack;
