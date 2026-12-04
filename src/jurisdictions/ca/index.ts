import type { JurisdictionPack } from "../types";
import { S } from "./sources";
import { POSTAL_CODE_PATTERN, checkBn, checkCbcaNumber, checkGstHst, checkQst, checkSin } from "./ids";
import { ontario45106F1LateFee, recurring } from "./deadlines";
import { exerciseTax } from "./tax";

/**
 * Canada pack, federal corporations (CBCA). Tier "beta": built from primary sources on 2026-12-03, not yet signed
 * off by a Canadian lawyer or CPA. Open items are in review.ts and every legal output carries a verify note.
 *
 * Provincial company law (OBCA, BCBCA, ABCA, Quebec) is kept as data in provinces.ts for the later `ca-on`,
 * `ca-bc`, `ca-ab`, `ca-qc` packs. The company's `region` already drives Quebec-only deadlines here.
 */

const FY_START = { month: 1, day: 1 };

const REGIONS: Record<string, string> = {
  AB: "Alberta",
  BC: "British Columbia",
  MB: "Manitoba",
  NB: "New Brunswick",
  NL: "Newfoundland and Labrador",
  NS: "Nova Scotia",
  NT: "Northwest Territories",
  NU: "Nunavut",
  ON: "Ontario",
  PE: "Prince Edward Island",
  QC: "Quebec",
  SK: "Saskatchewan",
  YT: "Yukon",
};

const pack: JurisdictionPack = {
  code: "ca",
  country: "CA",
  name: "Canada: federal (CBCA)",
  tier: "beta",
  version: "0.2.0",
  reviewedOn: "2026-12-04",
  reviewDueBy: "2027-03-31",
  reviewer: null,

  locale: {
    currency: "CAD",
    numberLocale: "en-CA",
    compact: "western",
    dateOrder: "ymd",
    timeZone: "America/Toronto",
    languages: ["en", "fr"],
    fiscalYearStart: FY_START,
  },

  address: {
    regionLabel: "Province or territory",
    regions: REGIONS,
    postalCodeLabel: "Postal code",
    postalCodePattern: POSTAL_CODE_PATTERN,
  },

  entityTypes: [
    { id: "cbca-corporation", label: "Federal business corporation (CBCA)", suffix: "Inc. / Ltd. / Corp.", hasShareCapital: true, default: true },
  ],

  identifiers: [
    { id: "corporation-number", label: "Corporation number (Corporations Canada)", appliesTo: "company", required: true, example: "1234567-8", onLetterhead: false, validate: checkCbcaNumber },
    { id: "bn", label: "Business Number (BN)", appliesTo: "company", required: false, example: "123456782", onLetterhead: false, validate: checkBn },
    { id: "gst-hst", label: "GST/HST registration number", appliesTo: "company", required: false, example: "123456782 RT0001", onLetterhead: true, validate: checkGstHst },
    { id: "qst", label: "QST registration number (Quebec)", appliesTo: "company", required: false, example: "1234567890 TQ 0001", validate: checkQst },
    { id: "sin", label: "Social Insurance Number (SIN)", appliesTo: "person", required: false, example: "130 692 544", sensitive: true, validate: checkSin },
  ],

  shareClasses: [
    { kind: "equity", label: "Common shares", description: "No par value (CBCA s.24). Voting unless the articles say otherwise." },
    { kind: "ccps", label: "Preferred shares", description: "A class with preferences set in the articles, often issued in series (Series Seed, Series A)." },
    { kind: "ccd", label: "Convertible note", description: "Debt that converts into shares at a later financing." },
    { kind: "isafe", label: "SAFE", description: "Simple agreement for future equity. A security: needs a prospectus exemption." },
    { kind: "esop_pool", label: "Option pool", description: "Shares reserved under the stock option plan." },
    { kind: "esop_grant", label: "Stock options", description: "Options granted under the plan (NI 45-106 s.2.24 exemption for employees, officers, directors and consultants)." },
    { kind: "warrant", label: "Warrants" },
    { kind: "phantom", label: "Phantom units", description: "Cash-settled. RSU-style plans must usually pay out within three years (salary deferral arrangement rules)." },
    { kind: "sar", label: "Stock appreciation rights" },
  ],

  registers: [
    { id: "securities", label: "Securities register", basis: "CBCA s.50(1): holders, number and class of shares, issue and transfer details", view: "members", source: S.cbcaS50 },
    { id: "allotments", label: "Issuances (part of the securities register)", basis: "CBCA s.50(1)(b)", view: "allotments", source: S.cbcaS50 },
    { id: "transfers", label: "Transfers (part of the securities register)", basis: "CBCA s.50(1)(c)", view: "transfers", source: S.cbcaS50 },
    { id: "other-securities", label: "Register of other securities (notes, SAFEs, warrants)", basis: "CBCA s.50", view: "other-securities", source: S.cbcaS50 },
    { id: "options", label: "Option ledger", basis: "Stock option plan records", view: "esop" },
    { id: "directors", label: "Register of directors", basis: "CBCA s.20(1)(d)", view: "directors", source: S.cbca },
    { id: "isc", label: "Register of individuals with significant control", basis: "CBCA s.21.1; filed with Corporations Canada", view: "custom", source: S.cbcaS21_1 },
  ],

  filings: {
    registry: "Corporations Canada",
    registryUrl: "https://ised-isde.canada.ca/site/corporations-canada/en",
    recurring: (from, to, c) => recurring(from, to, c, FY_START),
    eventForms: [
      { form: "Form 45-106F1", trigger: "Shares, SAFEs or notes sold under the accredited investor, family/friends, offering memorandum or minimum amount exemption (not private issuer or s.2.24). File in each province where a buyer lives. Fee: Ontario $350, BC greater of $200 or 0.03% of BC proceeds; others check the regulator.", dueWithinDays: 10, source: S.f45106F1Tips },
      { form: "ISC register update", trigger: "Learning of a new, changed or former individual with significant control", dueWithinDays: 15, source: S.cbcaS21_1 },
      { form: "ISC filing", trigger: "Any change in the ISC register: send updated information to Corporations Canada", dueWithinDays: 15, source: S.ccIsc },
      { form: "Form 6", trigger: "Change of directors or a director's address", dueWithinDays: 15, source: S.cbcaS113 },
      { form: "Form 3", trigger: "Change of registered office address", dueWithinDays: 15, source: S.cbcaS19 },
      { form: "Non-qualified option notice", trigger: "Employer that is a specified person designates options as non-qualified: tell the employee in writing (CRA notice on T2 Schedule 59 by the filing-due date)", dueWithinDays: 30, source: S.itaS110 },
      { form: "Record of Employment", trigger: "Employee stops working or has an interruption of earnings", dueWithinDays: 5, source: S.eiRegs19 },
    ],
    lateFee: (i) => {
      const daysLate = Math.max(0, Math.round((Date.parse(i.on) - Date.parse(i.dueDate)) / 86_400_000));
      if (i.form === "Form 45-106F1") {
        return {
          form: i.form,
          daysLate,
          amount: ontario45106F1LateFee(daysLate),
          certainty: "estimate",
          basis: "OSC Rule 13-502: $100 a day late, at most $5,000 a year for all of the filer's late reports (Ontario).",
          note: "Ontario only. Other provinces set their own late fees; the $5,000 cap is shared across the year's late reports.",
        };
      }
      return {
        form: i.form,
        daysLate,
        amount: null,
        certainty: "verify",
        basis: "No fixed late-filing fee encoded for this form.",
        note: i.form === "T2" ? "CRA late-filing penalty is 5% of unpaid tax plus 1% a month up to 12 months (ITA s.162(1)); it depends on the tax owing." : undefined,
      };
    },
  },

  equityPlan: {
    planName: "Stock option plan",
    optionTypes: [
      { id: "option-ccpc", label: "Stock options (CCPC)", description: "Taxed when the shares are sold (ITA s.7(1.1))." },
      { id: "option", label: "Stock options (non-CCPC)", description: "Taxed at exercise; employer withholds." },
      { id: "rsu", label: "Restricted share units", description: "Usually settled within three years to stay outside the salary deferral arrangement rules." },
    ],
    exerciseTax,
    notes: [
      "50% deduction needs an exercise price at or above share value at grant (ITA s.110(1)(d)), or CCPC shares held two years (s.110(1)(d.1)).",
      "Non-CCPC employers with revenue over $500M: only $200,000 of options vesting each year (value at grant) qualify; designate the rest and notify the CRA on T2 Schedule 59.",
      "Capital gains: one-half taxable. Lifetime capital gains exemption for QSBC shares: $1,250,000 (2024-06-25 to 2025), $1,275,000 for 2026, $1,308,150 for 2027. The proposed Canada Growth Incentive (Budget 2026) is not law.",
      "Beta: estimates only until reviewed by a Canadian CPA.",
    ],
    sources: [S.itaS7, S.itaS110, S.itaS38, S.itaS110_6, S.craLcge, S.craIndexation, S.craSecurityOptions, S.pmCapitalGains],
  },

  valuation: {
    methods: [
      { id: "board-fmv", label: "Board determination of fair market value (documented)" },
      { id: "independent-valuation", label: "Independent valuation (e.g. a Chartered Business Valuator)" },
    ],
    notes: ["Canada has no 409A-style safe harbour. Price options at or above FMV at grant to keep the 50% deduction; keep the evidence."],
  },

  esign: {
    laws: [S.pipeda, S.onEca, S.bcEta, S.cbca],
    acceptedMethods: ["typed", "drawn", "otp"],
    exceptions: [
      "Share certificates: CBCA s.49(4) allows one director or officer's signature, or a printed or mechanically reproduced one. The electronic-documents Part does not apply to certificates (CBCR s.6), so keep a signed PDF and confirm a purely electronic certificate with a lawyer.",
      "E-signatures do not replace statutory declarations or affidavits (CBCA s.252.7), and the by-laws or articles can exclude electronic documents (s.252.4).",
      "Ontario's Electronic Commerce Act excludes wills, powers of attorney, land transfers and negotiable instruments.",
    ],
    notes: ["Quebec: Act to establish a legal framework for information technology (CQLR c. C-1.1); keep document integrity evidence (hash, audit trail)."],
  },

  privacy: {
    law: "Personal Information Protection and Electronic Documents Act (PIPEDA); Quebec Law 25; Alberta and BC PIPA",
    regulator: "Office of the Privacy Commissioner of Canada",
    url: S.opcPipeda.url,
    notes: [
      "Breaches with a real risk of significant harm: report to the OPC and notify people as soon as feasible; keep a breach record for 24 months.",
      "Quebec Law 25 (P-39.1): the highest authority is the privacy officer unless delegated, with title and contact on the website; a privacy impact assessment and written agreement before personal information leaves Quebec (s.17); incident register, and notice to the Commission and affected people when there is a risk of serious injury.",
      "Bill C-36 (tabled 2026-06-15) would replace Part 1 of PIPEDA; not in force.",
    ],
  },

  templates: { set: null, governingLaw: "Canada Business Corporations Act" },

  letterhead: {
    footerLines: (c) => {
      const lines: string[] = [];
      if (c.registeredAddress.trim()) lines.push(`Registered office: ${c.registeredAddress.trim()}`);
      const ids = [c.ids["corporation-number"]?.trim() ? `Corporation no. ${c.ids["corporation-number"].trim()}` : "", c.ids["gst-hst"]?.trim() ? `GST/HST ${c.ids["gst-hst"].trim()}` : ""].filter(Boolean).join(" · ");
      if (ids) lines.push(ids);
      const contact = [c.phone, c.email, c.website].map((x) => x?.trim()).filter(Boolean).join(" · ");
      if (contact) lines.push(contact);
      return lines;
    },
    requiredItems: (c) => [
      { label: "Corporate name, legibly, on contracts, invoices and orders (CBCA s.10(5))", done: Boolean(c.name.trim()) },
      { label: "GST/HST number on invoices once registered", done: Boolean(c.ids["gst-hst"]?.trim()) },
    ],
    source: S.cbcaS10,
  },

  payments: { provider: "none", taxLabel: "GST/HST", billingCurrency: "CAD" },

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
    companyIdLabel: "Corporation number",
    financialYear: "fiscal year",
    registrar: "Corporations Canada",
    equityPlanShort: "options",
    disclaimer: "Beta: deadlines and estimates from your records, built from Canadian statutes and regulator pages checked on 2026-12-04, not yet reviewed by a Canadian lawyer or CPA. Not legal or tax advice, and not a filing service; confirm on the Corporations Canada, CRA and securities regulator sites before filing.",
  },

  sources: [S.qcCharter, S.qcPrivacy, S.onCiaReg, S.osc13502, S.bcSecReg, S.cbca, S.cbcr, S.ccAnnualReturn, S.ccIsc, S.ita, S.ni45106Osc, S.ni45106Bcsc, S.ni45110, S.pipeda, S.opcPipeda, S.cai, S.obca, S.bcbca, S.abca, S.qcReq],
};

export default pack;
