import type { ExerciseTaxResult, IdCheck, JurisdictionPack } from "../types";
import { valueAt } from "../rules";
import { daysBetween } from "./dates";
import { isoExerciseWindowEnds, valuation409aStatus } from "./calc";
import { usRecurring } from "./deadlines";
import { DELAWARE_CORP } from "./rules";
import { S } from "./sources";

/**
 * United States: Delaware pack (tier "beta").
 *
 * Built from primary sources on 2026-12-03 (see sources.ts) but not yet signed off by US counsel or a CPA, so
 * every legal output carries the disclaimer and items listed in NEEDS_COUNSEL are shown as "check with your
 * counsel", never as settled. Research spec: project folder jurisdictions/us/us-pack-spec.md.
 */

/** Rules that must stay flagged until a US attorney or CPA signs them off. The app shows these as "verify". */
export const NEEDS_COUNSEL = [
  "Document templates (equity, consents, employment) and legends: no US template set yet.",
  "SAFE and convertible note conversion maths against the YC post-money SAFE definitions.",
  "Delaware franchise tax Assumed Par Value Capital figures against the Division's calculator.",
  "83(b) online filing eligibility without an SSN/ITIN, and whether non-resident founders should file.",
  "ISO $100,000 ordering, post-termination windows, Form 3921 dates, 409A material-event triggers.",
  "QSBS tiers, indexing, AMT treatment and SAFE holding periods.",
  "Form D 'first sale' date for SAFEs; state notice fees (from NASAA's 1 Oct 2026 schedule) for Indiana, Montana and West Virginia, and each state's own deadline rules.",
  "California 25102(o) notice timing and plan requirements; Rule 701(e) disclosure calculation.",
  "DGCL 144 (2025 amendments) safe harbours and DGCL 204/205 ratification of defective issuances.",
  "State non-compete table (Washington from 30 Jun 2027, Wyoming, Tennessee, Virginia, Florida) and invention-assignment carve-outs.",
  "1099-NEC threshold change to $2,000 and its indexing.",
  "CCPA thresholds and the 2026 risk-assessment, audit and ADMT regulation phase-in dates.",
  "Foreign qualification triggers; California Statement of Information filing window, Wyoming annual report date and Nevada annual list fee (calendar uses the incorporation month).",
  "FEMA overseas-investment touchpoints for Indian resident founders of a Delaware parent.",
] as const;

/** Valid EIN prefixes (first two digits). Unknown prefixes warn instead of failing until the list is re-verified. */
const EIN_PREFIXES = new Set(
  "01 02 03 04 05 06 10 11 12 13 14 15 16 20 21 22 23 24 25 26 27 30 31 32 33 34 35 36 37 38 39 40 41 42 43 44 45 46 47 48 50 51 52 53 54 55 56 57 58 59 60 61 62 63 64 65 66 67 68 71 72 73 74 75 76 77 80 81 82 83 84 85 86 87 88 90 91 92 93 94 95 98 99".split(" "),
);

export function checkEin(raw: string): IdCheck {
  const v = raw.trim();
  if (!v) return { status: "empty" };
  if (!/^\d{2}-?\d{7}$/.test(v)) return { status: "error", note: "An EIN is 9 digits, written NN-NNNNNNN." };
  if (!EIN_PREFIXES.has(v.slice(0, 2))) return { status: "warn", note: "This prefix is not on the IRS list we hold. Check the number on your IRS notice (CP 575)." };
  return { status: "ok" };
}

export function checkSsn(raw: string): IdCheck {
  const v = raw.trim();
  if (!v) return { status: "empty" };
  if (/^9\d{2}-?\d{2}-?\d{4}$/.test(v)) return { status: "error", note: "Numbers starting with 9 are ITINs, not SSNs." };
  if (!/^\d{3}-?\d{2}-?\d{4}$/.test(v)) return { status: "error", note: "An SSN is 9 digits, written NNN-NN-NNNN." };
  const d = v.replace(/-/g, "");
  if (d.startsWith("000") || d.startsWith("666") || d.slice(3, 5) === "00" || d.slice(5) === "0000") return { status: "error", note: "This is not a number the SSA issues." };
  return { status: "ok" };
}

export function checkItin(raw: string): IdCheck {
  const v = raw.trim();
  if (!v) return { status: "empty" };
  const m = /^9\d{2}-?(\d{2})-?\d{4}$/.exec(v);
  if (!m) return { status: "error", note: "An ITIN is 9 digits starting with 9, written 9NN-NN-NNNN." };
  const g = Number(m[1]);
  const ok = (g >= 50 && g <= 65) || (g >= 70 && g <= 88) || (g >= 90 && g <= 92) || (g >= 94 && g <= 99);
  return ok ? { status: "ok" } : { status: "error", note: "The middle two digits of an ITIN are 50-65, 70-88, 90-92 or 94-99." };
}

export function checkDelawareFileNumber(raw: string): IdCheck {
  const v = raw.trim();
  if (!v) return { status: "empty" };
  if (!/^\d+$/.test(v)) return { status: "error", note: "A Delaware file number has digits only." };
  if (v.length < 6 || v.length > 8) return { status: "warn", note: "Delaware file numbers are usually 7 digits. Check your certificate of incorporation." };
  return { status: "ok" };
}

const US_REGIONS: Record<string, string> = {
  AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado", CT: "Connecticut", DE: "Delaware",
  DC: "District of Columbia", FL: "Florida", GA: "Georgia", HI: "Hawaii", ID: "Idaho", IL: "Illinois", IN: "Indiana", IA: "Iowa",
  KS: "Kansas", KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland", MA: "Massachusetts", MI: "Michigan", MN: "Minnesota",
  MS: "Mississippi", MO: "Missouri", MT: "Montana", NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey",
  NM: "New Mexico", NY: "New York", NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma", OR: "Oregon",
  PA: "Pennsylvania", RI: "Rhode Island", SC: "South Carolina", SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah",
  VT: "Vermont", VA: "Virginia", WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming",
  PR: "Puerto Rico", GU: "Guam", VI: "U.S. Virgin Islands", AS: "American Samoa", MP: "Northern Mariana Islands",
};

function usExerciseTax(i: Parameters<NonNullable<JurisdictionPack["equityPlan"]["exerciseTax"]>>[0]): ExerciseTaxResult {
  const spread = Math.max(0, (i.fmv - i.strike) * i.options);
  const cost = i.strike * i.options;
  const iso = i.flags?.iso === true || i.flags?.type === "iso";
  const employee = i.flags?.employee !== false;
  const checks: { label: string; ok: boolean }[] = [];
  if (i.valuationDate !== undefined) {
    const v = valuation409aStatus(i.valuationDate ?? null, i.exerciseDate);
    checks.push({ label: "Fair market value from a 409A valuation less than 12 months old", ok: v.status === "ok" });
  }
  if (iso) {
    if (i.leavingDate) {
      const end = isoExerciseWindowEnds(i.leavingDate, i.flags?.disability === true);
      checks.push({ label: `Exercised by ${end} (ISO post-termination window)`, ok: i.exerciseDate <= end });
    }
    return {
      taxable: 0,
      tax: 0,
      withheldNow: 0,
      deferred: true,
      taxDueBy: null,
      netCashToExercise: cost,
      checks,
      notes: [
        `No regular income tax at exercise for an ISO, but the $${spread.toLocaleString("en-US", { maximumFractionDigits: 2 })} spread counts for the alternative minimum tax (IRC 56(b)(3)).`,
        "Hold the shares 2 years from grant and 1 year from exercise for capital-gains treatment; an earlier sale makes the spread ordinary income.",
        "The company files Form 3921 for each ISO exercise.",
        "Estimate only. Confirm AMT and state tax with a tax adviser.",
      ],
    };
  }
  const tax = spread * (i.marginalRatePct / 100);
  const withheld = employee ? tax : 0;
  return {
    taxable: spread,
    tax,
    withheldNow: withheld,
    deferred: false,
    taxDueBy: null,
    netCashToExercise: cost + withheld,
    checks,
    notes: [
      "NSO: the spread at exercise is ordinary income (IRC 83).",
      employee
        ? "For employees it is wages: the company withholds income tax and FICA and reports it on Form W-2. Withholding here uses your marginal rate; payroll may use the supplemental rate instead."
        : "For contractors it is reported on Form 1099-NEC with no withholding; pay through estimated tax.",
      "Federal only; add state income tax. Estimate, confirm with a tax adviser.",
    ],
  };
}

const pack: JurisdictionPack = {
  code: "us-de",
  country: "US",
  name: "United States: Delaware",
  tier: "beta",
  version: "0.1.0",
  reviewedOn: "2026-12-03",
  reviewDueBy: "2027-06-30",
  reviewer: null,

  locale: {
    currency: "USD",
    numberLocale: "en-US",
    compact: "western",
    dateOrder: "mdy",
    timeZone: "America/New_York",
    languages: ["en"],
    fiscalYearStart: { month: 1, day: 1 },
  },

  address: { regionLabel: "State", regions: US_REGIONS, postalCodeLabel: "ZIP code", postalCodePattern: "^\\d{5}(-\\d{4})?$" },

  entityTypes: [
    { id: "c-corp", label: "C corporation", suffix: "Inc.", hasShareCapital: true, default: true },
    { id: "pbc", label: "Public benefit corporation", suffix: "PBC", hasShareCapital: true },
    { id: "llc", label: "Limited liability company (units, not shares)", suffix: "LLC", hasShareCapital: false },
  ],

  identifiers: [
    { id: "ein", label: "Employer Identification Number (EIN)", appliesTo: "company", required: true, example: "12-3456789", validate: checkEin },
    { id: "de-file-number", label: "Delaware file number", appliesTo: "company", required: false, example: "1234567", validate: checkDelawareFileNumber },
    { id: "ssn", label: "Social Security number (SSN)", appliesTo: "person", required: false, sensitive: true, example: "123-45-6789", validate: checkSsn },
    { id: "itin", label: "Individual Taxpayer Identification Number (ITIN)", appliesTo: "person", required: false, sensitive: true, example: "912-70-1234", validate: checkItin },
  ],

  shareClasses: [
    { kind: "equity", label: "Common stock" },
    { kind: "ccps", label: "Preferred stock", description: "Series preferred (Seed, Series A, ...), convertible into common." },
    { kind: "isafe", label: "SAFE", description: "Simple agreement for future equity (post-money or pre-money)." },
    { kind: "ccd", label: "Convertible note" },
    { kind: "esop_pool", label: "Option pool (unallocated)" },
    { kind: "esop_grant", label: "Stock option (ISO / NSO) or RSU" },
    { kind: "warrant", label: "Warrant" },
    { kind: "phantom", label: "Phantom units" },
    { kind: "sar", label: "Stock appreciation rights (cash-settled)" },
  ],

  registers: [
    { id: "stock-ledger", label: "Stock ledger", basis: "DGCL 219 and 224", view: "members", source: S.dgclMeetings },
    { id: "allotments", label: "Stock issuances", basis: "DGCL 152, 153, 157 (board approval and consideration)", view: "allotments", source: S.dgclStock },
    { id: "transfers", label: "Stock transfers", basis: "DGCL 202 (transfer restrictions), 219", view: "transfers", source: S.dgclStock },
    { id: "other-securities", label: "SAFEs, notes and warrants", view: "other-securities" },
    { id: "esop", label: "Equity award ledger (options, RSUs)", basis: "Equity incentive plan; DGCL 157", view: "esop", source: S.dgclStock },
  ],

  filings: {
    registry: "Delaware Division of Corporations",
    registryUrl: "https://corp.delaware.gov/",
    recurring: usRecurring,
    eventForms: [
      { form: "Form D", trigger: "First sale in a Rule 506(b) or 506(c) offering (SAFEs, notes, preferred); 15 calendar days, next business day if a weekend or holiday", dueWithinDays: 15, source: S.rule503 },
      { form: "State notice filings", trigger: "First sale to an investor in a state under Rule 506; usually within 15 days through NASAA EFD; per-state fees in blue-sky.ts from the NASAA schedule of 1 Oct 2026, plus a $160 EFD system fee; Florida needs none", dueWithinDays: 15, source: S.nasaaFeeMatrix },
      { form: "83(b) election (Form 15620)", trigger: "Restricted stock issued or options early-exercised; filed by the holder within 30 days of the transfer, copy to the company", dueWithinDays: 30, source: S.form15620 },
      { form: "California 25102(o) notice", trigger: "First option grant or issuance under the plan to a California resident (verify)", dueWithinDays: 30, source: S.calCorp25102 },
      { form: "Certificate of amendment", trigger: "Increasing authorized shares or creating a preferred series (board and stockholder approval first)", dueWithinDays: null, source: S.dgclAmend },
      { form: "DGCL 228(e) notice", trigger: "Stockholders acted by written consent without all holders signing; notify the others promptly", dueWithinDays: null, source: S.dgclMeetings },
      { form: "Form 3921", trigger: "ISO exercised; to the employee by 31 January and the IRS by 28 February (paper) or 31 March (e-file) of the next year", dueWithinDays: null, source: S.i3921 },
      { form: "Form 5472", trigger: "Each tax year the corporation is 25% or more foreign-owned; filed with Form 1120", dueWithinDays: null, source: S.i5472 },
      { form: "Form I-9", trigger: "New employee starts; employer completes Section 2 within 3 business days", dueWithinDays: null, source: S.i9 },
      { form: "New hire report", trigger: "New employee hired; report to the state directory", dueWithinDays: 20, source: S.newHire },
      { form: "BOI report", trigger: "Only for companies formed outside the US and registered to do business in a US state; US-formed companies are exempt", dueWithinDays: 30, source: S.fincenBoi },
    ],
    lateFee: (i) => {
      const daysLate = Math.max(0, daysBetween(i.dueDate, i.on));
      const f = i.form.toLowerCase();
      if (daysLate === 0) return { form: i.form, daysLate, amount: 0, certainty: "rule", basis: "Not late." };
      if (f.includes("delaware") || f.includes("franchise")) {
        const a = valueAt(DELAWARE_CORP, i.dueDate, DELAWARE_CORP[0]!.value);
        const months = Math.ceil(daysLate / 30);
        const interest = i.amount ? (i.amount * a.interestPctPerMonth * months) / 100 : 0;
        return {
          form: i.form,
          daysLate,
          amount: a.latePenalty + interest,
          certainty: "estimate",
          basis: `$${a.latePenalty} penalty plus ${a.interestPctPerMonth}% a month on unpaid tax (Delaware Division of Corporations).`,
          note: i.amount ? `Interest counted for ${months} month(s) on $${i.amount.toLocaleString("en-US")}; Delaware computes the exact figure.` : "Pass the unpaid tax as amount to include interest.",
        };
      }
      if (f.includes("5472"))
        return { form: i.form, daysLate, amount: 25_000, certainty: "rule", basis: "IRC 6038A(d): $25,000 for each annual accounting period; more if not filed within 90 days of an IRS notice." };
      if (f.includes("form d"))
        return { form: i.form, daysLate, amount: null, certainty: "verify", basis: "No SEC late fee, but a late Form D can affect state notice filings and future Rule 506 use. File it now and ask counsel." };
      return { form: i.form, daysLate, amount: null, certainty: "verify", basis: "No late-fee rule in this pack for this form. Check with your CPA." };
    },
  },

  equityPlan: {
    planName: "Equity incentive plan",
    optionTypes: [
      { id: "iso", label: "Incentive stock option (ISO)", description: "Employees only; IRC 422 limits apply." },
      { id: "nso", label: "Non-qualified stock option (NSO)", description: "Employees, advisors and contractors." },
      { id: "rsa", label: "Restricted stock award (RSA)", description: "Shares now, subject to vesting; 83(b) election available." },
      { id: "rsu", label: "Restricted stock unit (RSU)", description: "Shares on settlement; private companies usually use double-trigger." },
    ],
    exerciseTax: usExerciseTax,
    notes: [
      "Options must be priced at or above fair market value on the grant date, normally from a 409A valuation under 12 months old.",
      "ISOs: plan approved by stockholders within 12 months of adoption; $100,000 a year first-exercisable limit; 10-year term (5 years and 110% price for 10% holders); 3 months to exercise after leaving.",
      "83(b) elections must be filed within 30 days of the share transfer. There is no extension.",
      "Market practice (not law): 4-year vesting, 1-year cliff, monthly after; double-trigger acceleration for founders.",
      "Verify with US counsel or a CPA before relying on any of this.",
    ],
    sources: [S.irc83, S.reg1_83_2, S.form15620, S.irc409A, S.reg409A, S.irc422, S.reg1_422_4, S.irc56, S.irc1202, S.rule701],
  },

  valuation: {
    methods: [
      { id: "409a-independent", label: "409A independent appraisal (safe harbour)", validForDays: 365, source: S.reg409A },
      { id: "409a-illiquid-startup", label: "409A illiquid start-up valuation by a qualified person (safe harbour)", validForDays: 365, source: S.reg409A },
      { id: "board", label: "Board determination without a safe harbour (no presumption)", source: S.reg409A },
    ],
    notes: [
      "Refresh the valuation after any material event, such as a priced round or an acquisition offer, even inside 12 months.",
      "The illiquid start-up method needs a company under 10 years old with no change of control expected within 90 days or IPO within 180 days.",
      "Stakethread tracks valuation dates; it does not perform 409A valuations.",
    ],
  },

  esign: {
    laws: [S.esign, S.ueta, S.dgcl],
    acceptedMethods: ["typed", "drawn", "otp"],
    exceptions: [
      "ESIGN does not cover wills and testamentary trusts, family-law matters, most UCC articles, court documents, utility and foreclosure notices, insurance cancellations and product recalls (15 U.S.C. 7003).",
      "Filings with the Delaware Division of Corporations and the SEC go through their own systems, not in-app e-sign.",
      "Paper stock certificates, if the company issues them, follow the signing rules in DGCL 158.",
    ],
    notes: [
      "DGCL 116 allows electronic signatures and delivery for consents and other documents under the DGCL.",
      "Where a law requires written disclosures to a consumer, ESIGN 7001(c) consumer consent applies first.",
      "New York uses its own Electronic Signatures and Records Act instead of UETA.",
    ],
  },

  privacy: {
    law: "California Consumer Privacy Act (as amended by the CPRA) and other state privacy laws",
    regulator: "California Privacy Protection Agency",
    url: S.ccpa.url,
    notes: [
      "CCPA applies above $26,625,000 annual revenue (2025 CPI adjustment, verify), 100,000 consumers or households, or 50% of revenue from selling or sharing personal information.",
      "About 19 states have comprehensive privacy laws; Indiana, Kentucky and Rhode Island took effect 1 January 2026.",
      "Every state has a data breach notification law with its own timing; there is no single federal deadline.",
      "BOI reporting to FinCEN does not apply to US-formed companies (final rule effective 14 August 2026).",
    ],
  },

  templates: { set: null, governingLaw: "Delaware General Corporation Law (DGCL)" },

  letterhead: {
    footerLines: (c) => {
      const lines: string[] = [];
      if (c.registeredAddress.trim()) lines.push(c.registeredAddress.trim());
      const contact = [c.phone, c.email, c.website].map((x) => x?.trim()).filter(Boolean).join(" · ");
      if (contact) lines.push(contact);
      return lines;
    },
    requiredItems: (c) => [
      { label: "Company name with its corporate ending (Inc., Corp., PBC)", done: /\b(inc|incorporated|corp|corporation|company|co|limited|ltd|pbc|llc)\.?$/i.test(c.name.trim()) },
      { label: "Business address", done: c.registeredAddress.trim().length > 8 },
    ],
  },

  payments: { provider: "none", taxLabel: "Sales tax", billingCurrency: "USD" },

  features: {
    filings: true,
    foreignInvestment: false,
    secretarialDesk: false,
    registers: true,
    certificates: true,
    stampDuty: false,
    payroll: false,
  },

  copy: {
    companyIdLabel: "EIN",
    financialYear: "fiscal year",
    registrar: "Delaware Division of Corporations",
    equityPlanShort: "options",
    disclaimer: "Beta: built from US primary sources but not yet reviewed by US counsel or a CPA. Not legal or tax advice; check with your advisers before filing or granting.",
  },

  sources: [
    S.dgcl, S.dgclStock, S.dgclMeetings, S.dgclDirectors, S.dgclAmend, S.deFranchiseLaw, S.deFranchise, S.deFranchiseCalc,
    S.irc83, S.form15620, S.irc409A, S.reg409A, S.irc422, S.irc1202, S.obbba, S.irc6038A, S.irc6072, S.irc7503, S.holidays,
    S.rule501, S.rule503, S.rule506, S.rule701, S.regCf, S.nasaaEfd, S.calCorp25102, S.fincenBoi, S.i9, S.newHire,
    S.esign, S.ueta, S.ccpa, S.ccpaThresholds, S.txFranchise, S.nasaaFeeMatrix, S.caSosSi, S.caFtb1060, S.nyBiennial, S.wyFees, S.wyStatutes, S.nvBusinessLicense, S.nvAnnualList, S.ftcNoncompete, S.mnNoncompete, S.waNoncompete,
  ],
};

export default pack;
