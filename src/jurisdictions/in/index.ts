import type { JurisdictionPack, Source } from "../types";
import { statutoryDeadlines } from "@/lib/filings/statutory-calendar";
import { lateFee } from "@/lib/filings/late-fees";
import { exerciseTax } from "@/lib/domain/esop-tax";
import { checkCin, checkGstin, checkLlpin, checkPan, checkTan, checkUdyam, section12Checklist } from "@/lib/letterhead/india-ids";
import { GST_STATES } from "@/lib/billing/gst";
import { KIND_LABEL } from "@/lib/format";

/**
 * India pack: the first jurisdiction pack, and the worked example for docs/DEVELOPING-A-PACK.md.
 *
 * It does not re-implement anything. It points the pack interface at the India code that already runs the
 * product (statutory calendar, late fees, ESOP tax, ID checks, GST states), so moving India onto the engine
 * changes no output. india-snapshot.test.ts pins those outputs.
 */

const S = {
  companiesAct: { label: "Companies Act, 2013", url: "https://www.indiacode.nic.in/handle/123456789/2114" },
  feesRules: { label: "Companies (Registration Offices and Fees) Rules, 2014", url: "https://www.mca.gov.in/content/mca/global/en/acts-rules/ebooks/rules.html" },
  shareCapitalRules: { label: "Companies (Share Capital and Debentures) Rules, 2014", url: "https://www.mca.gov.in/content/mca/global/en/acts-rules/ebooks/rules.html" },
  femaNdi: { label: "FEMA (Non-debt Instruments) Rules, 2019 and RBI Master Direction on Foreign Investment", url: "https://www.rbi.org.in/Scripts/BS_ViewMasterDirections.aspx?id=11200" },
  itAct: { label: "Income-tax Act, 2025", url: "https://incometaxindia.gov.in/" },
  itAct2000: { label: "Information Technology Act, 2000, s.3A, s.5 and First Schedule", url: "https://www.indiacode.nic.in/handle/123456789/1999" },
  dpdp: { label: "Digital Personal Data Protection Act, 2023 and DPDP Rules, 2025", url: "https://www.meity.gov.in/data-protection-framework" },
  stamp: { label: "Indian Stamp Act, 1899 (as amended by Finance Act, 2019)", url: "https://www.indiacode.nic.in/handle/123456789/2280" },
  llpAct: { label: "Limited Liability Partnership Act, 2008", url: "https://www.indiacode.nic.in/handle/123456789/2071" },
} satisfies Record<string, Source>;

const din = (raw: string) => {
  const v = raw.trim();
  if (!v) return { status: "empty" as const };
  return /^\d{8}$/.test(v) ? { status: "ok" as const } : { status: "error" as const, note: "DIN is 8 digits." };
};

const pack: JurisdictionPack = {
  code: "in",
  country: "IN",
  name: "India",
  tier: "full",
  version: "1.0.0",
  reviewedOn: "2026-12-03",
  reviewDueBy: "2027-06-30",
  reviewer: null,

  locale: {
    currency: "INR",
    numberLocale: "en-IN",
    compact: "indian",
    dateOrder: "dmy",
    timeZone: "Asia/Kolkata",
    languages: ["en", "hi"],
    fiscalYearStart: { month: 4, day: 1 },
  },

  address: {
    regionLabel: "State",
    regions: GST_STATES,
    postalCodeLabel: "PIN code",
    postalCodePattern: "^[1-9][0-9]{5}$",
  },

  entityTypes: [
    { id: "private", label: "Private limited company", suffix: "Private Limited", hasShareCapital: true, default: true },
    { id: "opc", label: "One Person Company", suffix: "(OPC) Private Limited", hasShareCapital: true },
    { id: "public", label: "Public limited company (unlisted)", suffix: "Limited", hasShareCapital: true },
    { id: "section8", label: "Section 8 company", hasShareCapital: true },
    { id: "llp", label: "Limited liability partnership", suffix: "LLP", hasShareCapital: false },
  ],

  identifiers: [
    { id: "cin", label: "Corporate Identity Number (CIN)", appliesTo: "company", required: true, example: "U62013KA2026PTC198421", onLetterhead: true, validate: checkCin },
    { id: "llpin", label: "LLP Identification Number (LLPIN)", appliesTo: "company", required: false, example: "AAB-1234", onLetterhead: true, validate: checkLlpin },
    { id: "pan", label: "PAN", appliesTo: "company", required: false, example: "AABCM1234F", sensitive: false, validate: checkPan },
    { id: "tan", label: "TAN", appliesTo: "company", required: false, example: "BLRM12345F", validate: checkTan },
    { id: "gstin", label: "GSTIN", appliesTo: "company", required: false, example: "29AABCM1234F1Z5", onLetterhead: true, validate: checkGstin },
    { id: "udyam", label: "Udyam registration", appliesTo: "company", required: false, example: "UDYAM-KA-03-0012345", validate: checkUdyam },
    { id: "person-pan", label: "PAN", appliesTo: "person", required: false, example: "ABCPR1234K", sensitive: true, validate: checkPan },
    { id: "din", label: "Director Identification Number (DIN)", appliesTo: "director", required: true, example: "01234567", validate: din },
  ],

  shareClasses: [
    { kind: "equity", label: KIND_LABEL.equity! },
    { kind: "ccps", label: "CCPS", description: "Compulsorily convertible preference shares" },
    { kind: "ccd", label: "CCD", description: "Compulsorily convertible debentures" },
    { kind: "isafe", label: KIND_LABEL.isafe! },
    { kind: "esop_pool", label: KIND_LABEL.esop_pool! },
    { kind: "esop_grant", label: KIND_LABEL.esop_grant! },
    { kind: "phantom", label: KIND_LABEL.phantom! },
    { kind: "warrant", label: KIND_LABEL.warrant! },
    { kind: "sar", label: KIND_LABEL.sar! },
    { kind: "rev_share", label: KIND_LABEL.rev_share! },
  ],

  registers: [
    { id: "members", label: "Register of members (MGT-1)", basis: "Companies Act 2013 s.88(1)(a), rule 3 of the Management and Administration Rules", view: "members", source: S.companiesAct },
    { id: "allotments", label: "Register of allotments", basis: "Secretarial Standard / rule 12 of the Share Capital Rules", view: "allotments", source: S.shareCapitalRules },
    { id: "transfers", label: "Register of share transfers (SH-4 log)", basis: "Companies Act 2013 s.56", view: "transfers", source: S.companiesAct },
    { id: "other-securities", label: "Register of other securities (debentures, notes)", basis: "Companies Act 2013 s.88(1)(b)-(c)", view: "other-securities", source: S.companiesAct },
    { id: "esop", label: "Register of employee stock options (SH-6)", basis: "Share Capital Rules, rule 12(10)", view: "esop", source: S.shareCapitalRules },
  ],

  filings: {
    registry: "Ministry of Corporate Affairs (MCA)",
    registryUrl: "https://www.mca.gov.in/",
    recurring: (from, to, c) =>
      statutoryDeadlines(from, to, {
        gst: c.indirectTax,
        payroll: c.payroll,
        entity: c.entityType === "opc" ? "opc" : c.entityType === "llp" ? "llp" : "private",
        small: c.small,
      }).map((d) => ({ ...d })),
    eventForms: [
      { form: "PAS-3", trigger: "Allotment of shares or convertibles (15 days for a private placement, 30 days otherwise)", dueWithinDays: 15, source: S.companiesAct },
      { form: "MGT-14", trigger: "Special resolution, e.g. approving a private placement", dueWithinDays: 30, source: S.companiesAct },
      { form: "FC-GPR", trigger: "Shares issued to a non-resident", dueWithinDays: 30, source: S.femaNdi },
      { form: "FC-TRS", trigger: "Transfer between a resident and a non-resident", dueWithinDays: 60, source: S.femaNdi },
      { form: "SH-7", trigger: "Increase in authorised capital", dueWithinDays: 30, source: S.companiesAct },
      { form: "FLA", trigger: "Annual return of foreign liabilities and assets (by 15 July)", dueWithinDays: null, source: S.femaNdi },
    ],
    lateFee: (i) => {
      const r = lateFee({ form: i.form, dueDate: i.dueDate, on: i.on, nominalCapitalInr: i.nominalCapital, repeatDefault: i.repeatDefault, amountInr: i.amount });
      return { form: r.form, daysLate: r.daysLate, amount: r.amountInr, certainty: r.certainty, basis: r.basis, note: r.note };
    },
  },

  equityPlan: {
    planName: "ESOP",
    optionTypes: [
      { id: "esop", label: "ESOP", description: "Employee stock options under s.62(1)(b)" },
      { id: "sweat", label: "Sweat equity", description: "Shares for know-how or value additions under s.54" },
      { id: "phantom", label: "Phantom units / SARs", description: "Cash-settled, no shares issued" },
    ],
    minimumVestingMonths: 12,
    exerciseTax: (i) => {
      const r = exerciseTax({
        options: i.options,
        strikeInr: i.strike,
        fmvInr: i.fmv,
        exerciseDate: i.exerciseDate,
        marginalRatePct: i.marginalRatePct,
        eligibleStartup: Boolean(i.flags?.eligibleStartup),
        valuationDate: i.valuationDate,
        saleDate: i.saleDate,
        leavingDate: i.leavingDate,
      });
      return {
        taxable: r.perquisiteInr,
        tax: r.taxInr,
        withheldNow: r.tdsNowInr,
        deferred: r.deferred,
        taxDueBy: r.taxDueBy,
        netCashToExercise: r.netCashToExerciseInr,
        checks: r.checks,
        notes: ["Perquisite taxed as salary at exercise; eligible start-ups can defer under the start-up deferral rules."],
      };
    },
    notes: [
      "Minimum one year between grant and vesting (Share Capital Rules, rule 12(6)).",
      "Promoters and directors holding over 10% cannot get ESOPs, except in a start-up for 10 years from incorporation.",
    ],
    sources: [S.companiesAct, S.shareCapitalRules, S.itAct],
  },

  valuation: {
    methods: [
      { id: "rule-11ua", label: "Rule 11UA (income-tax) by a merchant banker or CA", validForDays: 90, source: S.itAct },
      { id: "registered-valuer", label: "Registered valuer report under s.62(1)(c) / s.42", source: S.companiesAct },
      { id: "fema-pricing", label: "FEMA pricing guidelines (fair value for issues to non-residents)", source: S.femaNdi },
    ],
    notes: ["ESOP perquisite FMV: merchant banker valuation dated not more than 180 days before exercise."],
  },

  esign: {
    laws: [S.itAct2000],
    acceptedMethods: ["typed", "drawn", "otp", "aadhaar-esign", "dsc"],
    exceptions: [
      "MCA e-forms need a Class 3 Digital Signature Certificate (DSC).",
      "Share certificates are signed by two directors (or a director and the CS) and stamped.",
      "Negotiable instruments, powers of attorney, trusts, wills and contracts for sale of immovable property are outside the IT Act (First Schedule).",
    ],
    notes: ["Instruments of transfer (SH-4) carry stamp duty under the Indian Stamp Act."],
  },

  privacy: {
    law: "Digital Personal Data Protection Act, 2023",
    regulator: "Data Protection Board of India",
    url: S.dpdp.url,
    breachNoticeHours: 72,
    notes: ["Notify the Board and each affected person of a personal data breach (DPDP Rules, 2025, rule 7)."],
  },

  templates: { set: "in", governingLaw: "Companies Act, 2013" },

  letterhead: {
    footerLines: (c) => {
      const lines: string[] = [];
      const cin = c.ids.cin?.trim();
      const llpin = c.ids.llpin?.trim();
      const gstin = c.ids.gstin?.trim();
      const idLine = [cin ? `CIN: ${cin}` : llpin ? `LLPIN: ${llpin}` : "", gstin ? `GSTIN: ${gstin}` : ""].filter(Boolean).join(" · ");
      if (idLine) lines.push(idLine);
      if (c.registeredAddress.trim()) lines.push(`Registered office: ${c.registeredAddress.trim()}`);
      const contact = [c.phone, c.email, c.website].map((x) => x?.trim()).filter(Boolean).join(" · ");
      if (contact) lines.push(contact);
      return lines;
    },
    requiredItems: (c) =>
      section12Checklist({
        companyName: c.name,
        registeredAddress: c.registeredAddress,
        cin: c.ids.cin ?? "",
        llpin: c.ids.llpin,
        phone: c.phone ?? "",
        email: c.email ?? "",
        website: c.website ?? "",
        isLlp: Boolean(c.ids.llpin && !c.ids.cin),
      }),
    source: { label: "Companies Act, 2013 s.12(3)(c)", url: S.companiesAct.url },
  },

  payments: { provider: "razorpay", taxLabel: "GST", billingCurrency: "INR" },

  features: {
    filings: true,
    foreignInvestment: true,
    secretarialDesk: true,
    registers: true,
    certificates: true,
    stampDuty: true,
    payroll: true,
  },

  copy: {
    companyIdLabel: "Corporate Identity Number (CIN)",
    financialYear: "financial year",
    registrar: "Registrar of Companies (ROC)",
    equityPlanShort: "ESOP",
    disclaimer: "Prepared from your records for review by your CA/CS. Not legal advice; check the MCA and RBI portals before filing.",
  },

  sources: [S.companiesAct, S.feesRules, S.shareCapitalRules, S.femaNdi, S.itAct, S.itAct2000, S.dpdp, S.stamp, S.llpAct],
};

export default pack;
