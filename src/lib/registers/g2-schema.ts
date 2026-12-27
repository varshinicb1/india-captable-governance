import { realDate } from "@/lib/input";
import { z } from "zod";

/**
 * Secretarial records that the securities ledger can't hold: directors and KMP, charges, loans and investments,
 * related-party contracts, sweat equity, buybacks, auditors, deposits, MSME dues, downstream investments and the
 * company's compliance profile. One shape per kind; the UI renders its form from FIELDS so adding a kind is data.
 *
 * Shared by the browser and the server, so it imports nothing server-only.
 */

const isoDate = realDate();
const optDate = z.union([isoDate, z.literal("")]).optional().transform((v) => (v ? v : null));
const text = (max = 160) => z.string().trim().min(1, "Required").max(max);
const optText = (max = 160) => z.string().trim().max(max).optional().transform((v) => (v ? v : null));
const money = z.coerce.number().min(0).max(1e14);
const optMoney = z.union([z.coerce.number().min(0).max(1e14), z.literal("")]).optional().transform((v) => (v === "" || v === undefined ? null : Number(v)));
const bool = z.union([z.boolean(), z.literal("true"), z.literal("false"), z.literal("on"), z.literal("")]).optional().transform((v) => v === true || v === "true" || v === "on");

export const DESIGNATIONS = {
  director: "Director",
  managing_director: "Managing director",
  whole_time: "Whole-time director",
  independent: "Independent director",
  nominee: "Nominee director",
  additional: "Additional director",
  ceo: "CEO (KMP)",
  cfo: "CFO (KMP)",
  cs: "Company secretary (KMP)",
} as const;

export const KIND_SCHEMAS = {
  director: z.object({
    name: text(),
    din: z.string().trim().regex(/^(\d{8})?$/, "DIN is 8 digits").optional().transform((v) => (v ? v : null)),
    designation: z.enum(Object.keys(DESIGNATIONS) as [keyof typeof DESIGNATIONS, ...(keyof typeof DESIGNATIONS)[]]).default("director"),
    email: z.union([z.string().trim().email(), z.literal("")]).optional().transform((v) => (v ? v : null)),
    appointedOn: isoDate,
    ceasedOn: optDate,
    dir12FiledOn: optDate,
    kycFiledOn: optDate,
    dscExpiry: optDate,
    mbp1On: optDate,
    dir8On: optDate,
    /** Date of the MCA data that listed this person (from "Fetch from MCA"). Seen there = appointment registered. */
    onMcaAsOf: optDate,
  }),
  charge: z.object({
    holder: text(),
    amountInr: money,
    createdOn: isoDate,
    assets: optText(300),
    chg1FiledOn: optDate,
    satisfiedOn: optDate,
    chg4FiledOn: optDate,
    mcaChargeId: optText(20),
    /** MCA itself shows the charge as satisfied (so CHG-4 is on record), set only by Fetch from MCA. */
    mcaSatisfied: bool,
    /** Date of the MCA data that listed this charge. On MCA = CHG-1 registered (and CHG-4, once shown satisfied). */
    onMcaAsOf: optDate,
  }),
  loan_investment: z.object({
    type: z.enum(["loan", "guarantee", "security", "investment"]).default("loan"),
    party: text(),
    amountInr: money,
    date: isoDate,
    purpose: optText(300),
    boardResolutionOn: optDate,
    specialResolutionOn: optDate,
  }),
  rpt: z.object({
    party: text(),
    relation: text(),
    nature: z.enum(["sale_goods", "purchase_goods", "property", "services", "agency", "lease", "appointment", "underwriting", "other"]).default("services"),
    valueInr: money,
    contractDate: isoDate,
    armsLength: bool,
    ordinaryCourse: bool,
    boardApprovalOn: optDate,
    membersApprovalOn: optDate,
  }),
  sweat_equity: z.object({
    allottee: text(),
    shares: money.refine(Number.isInteger, "Shares must be a whole number."),
    pricePerShareInr: money,
    specialResolutionOn: isoDate,
    allottedOn: optDate,
    valuationRef: optText(),
  }),
  buyback: z.object({
    resolutionType: z.enum(["board", "special"]).default("special"),
    resolutionOn: isoDate,
    shares: money.refine(Number.isInteger, "Shares must be a whole number."),
    pricePerShareInr: money,
    offerClosedOn: optDate,
    extinguishedOn: optDate,
    sh11FiledOn: optDate,
    /** Holdings cancelled on the cap table when the buyback was recorded (set by the server). */
    lines: z
      .array(z.object({ holder: z.string().max(160), series: z.string().max(160), kind: z.string().max(20), quantity: z.number().min(0) }))
      .max(500)
      .optional(),
  }),
  auditor: z.object({
    firm: text(),
    frn: optText(20),
    appointedOn: isoDate,
    termYears: z.coerce.number().int().min(1).max(5).default(5),
    adt1FiledOn: optDate,
  }),
  deposit: z.object({
    yearEnd: isoDate,
    lender: text(),
    amountInr: money,
    exemptCategory: z.enum(["director", "shareholder_private", "bank", "inter_corporate", "convertible", "other_exempt", "deposit"]).default("director"),
    dpt3FiledOn: optDate,
  }),
  msme_due: z.object({
    supplier: text(),
    udyam: optText(40),
    amountInr: money,
    invoiceDate: isoDate,
    paidOn: optDate,
    msme1FiledOn: optDate,
  }),
  downstream: z.object({
    investee: text(),
    amountInr: money,
    allottedOn: isoDate,
    diFiledOn: optDate,
  }),
  profile: z.object({
    entity: z.enum(["private", "opc", "llp"]).default("private"),
    paidUpInr: optMoney,
    turnoverInr: optMoney,
    netWorthInr: optMoney,
    netProfitInr: optMoney,
    avgNetProfitThreeYearsInr: optMoney,
    sector: optText(),
    sectoralCapPct: optMoney,
    governmentRoute: bool,
    focc: bool,
    /** s.2(85) proviso: a holding or subsidiary company, a s.8 company or a company under a special Act is never "small". */
    notSmallByType: bool,
    isin: optText(12),
    rta: optText(),
    lastPasSixFiledOn: optDate,
    lastAgmOn: optDate,
    dpiitNumber: optText(40),
    dpiitDate: optDate,
    incorporatedOn: optDate,
    iac80Certified: bool,
    deepTech: bool,
  }),
} as const;

export type G2Kind = keyof typeof KIND_SCHEMAS;
export const G2_KINDS = Object.keys(KIND_SCHEMAS) as G2Kind[];
export type G2Data<K extends G2Kind> = z.output<(typeof KIND_SCHEMAS)[K]>;

export interface G2Record<K extends G2Kind = G2Kind> {
  id: string;
  kind: K;
  data: G2Data<K>;
  createdAt: string;
}

export type FieldType = "text" | "date" | "money" | "number" | "bool" | "select" | "email";
export interface FieldSpec {
  key: string;
  label: string;
  type: FieldType;
  required?: boolean;
  options?: Record<string, string>;
  hint?: string;
}

export interface KindSpec {
  title: string;
  register: string;
  summary: string;
  fields: FieldSpec[];
}

export const KIND_SPECS: Record<Exclude<G2Kind, "profile">, KindSpec> = {
  director: {
    title: "Directors and KMP",
    register: "Register of directors and KMP (s.170, Rule 17)",
    summary: "DIN, DIR-3 KYC, DSC expiry, MBP-1 and DIR-8 per director. Appointments and exits raise DIR-12.",
    fields: [
      { key: "name", label: "Name", type: "text", required: true },
      { key: "din", label: "DIN (8 digits)", type: "text" },
      { key: "designation", label: "Designation", type: "select", options: DESIGNATIONS },
      { key: "email", label: "Email", type: "email" },
      { key: "appointedOn", label: "Appointed on", type: "date", required: true },
      { key: "ceasedOn", label: "Ceased on", type: "date" },
      { key: "dir12FiledOn", label: "DIR-12 filed on", type: "date" },
      { key: "kycFiledOn", label: "Last DIR-3 KYC filed on", type: "date" },
      { key: "dscExpiry", label: "DSC expires on", type: "date" },
      { key: "mbp1On", label: "Latest MBP-1 received", type: "date", hint: "Disclosure of interest, s.184(1)" },
      { key: "dir8On", label: "Latest DIR-8 received", type: "date", hint: "Not disqualified, s.164 / Rule 14" },
      { key: "onMcaAsOf", label: "Listed on MCA as of", type: "date", hint: "Filled by Fetch from MCA" },
    ],
  },
  charge: {
    title: "Charges",
    register: "Register of charges (s.85, CHG-7)",
    summary: "Loans secured on company assets. CHG-1 within 30 days of creation; CHG-4 within 30 days of satisfaction.",
    fields: [
      { key: "holder", label: "Charge holder (lender)", type: "text", required: true },
      { key: "amountInr", label: "Amount secured (₹)", type: "money", required: true },
      { key: "createdOn", label: "Created on", type: "date", required: true },
      { key: "assets", label: "Assets charged", type: "text" },
      { key: "chg1FiledOn", label: "CHG-1 filed on", type: "date" },
      { key: "satisfiedOn", label: "Satisfied on", type: "date" },
      { key: "chg4FiledOn", label: "CHG-4 filed on", type: "date" },
      { key: "mcaChargeId", label: "MCA charge ID", type: "text" },
      { key: "onMcaAsOf", label: "Listed on MCA as of", type: "date", hint: "Filled by Fetch from MCA" },
    ],
  },
  loan_investment: {
    title: "Loans, guarantees and investments",
    register: "Register MBP-2 (s.186(9), Rule 12)",
    summary: "Loans given, guarantees, security and investments in other bodies corporate.",
    fields: [
      { key: "type", label: "Type", type: "select", options: { loan: "Loan given", guarantee: "Guarantee", security: "Security", investment: "Investment" } },
      { key: "party", label: "To / in", type: "text", required: true },
      { key: "amountInr", label: "Amount (₹)", type: "money", required: true },
      { key: "date", label: "Date", type: "date", required: true },
      { key: "purpose", label: "Purpose", type: "text" },
      { key: "boardResolutionOn", label: "Board resolution on", type: "date" },
      { key: "specialResolutionOn", label: "Special resolution on", type: "date", hint: "Needed above the s.186(2) limit" },
    ],
  },
  rpt: {
    title: "Related-party contracts",
    register: "Register MBP-4 (s.189) and s.188 approvals",
    summary: "Contracts with directors, relatives and their entities, with board and members' approval dates.",
    fields: [
      { key: "party", label: "Related party", type: "text", required: true },
      { key: "relation", label: "Relationship", type: "text", required: true },
      {
        key: "nature",
        label: "Nature",
        type: "select",
        options: { sale_goods: "Sale of goods", purchase_goods: "Purchase of goods", property: "Sale/purchase of property", services: "Services", agency: "Agency", lease: "Lease", appointment: "Office or place of profit", underwriting: "Underwriting", other: "Other" },
      },
      { key: "valueInr", label: "Value (₹)", type: "money", required: true },
      { key: "contractDate", label: "Contract date", type: "date", required: true },
      { key: "armsLength", label: "At arm's length", type: "bool" },
      { key: "ordinaryCourse", label: "In the ordinary course of business", type: "bool" },
      { key: "boardApprovalOn", label: "Board approval on", type: "date" },
      { key: "membersApprovalOn", label: "Members' approval on", type: "date" },
    ],
  },
  sweat_equity: {
    title: "Sweat equity",
    register: "Register SH-3 (Rule 8(14), Share Capital Rules)",
    summary: "Shares issued for know-how or value additions (s.54). Locked in for 3 years.",
    fields: [
      { key: "allottee", label: "Allottee", type: "text", required: true },
      { key: "shares", label: "Shares", type: "number", required: true },
      { key: "pricePerShareInr", label: "Price per share (₹)", type: "money", required: true },
      { key: "specialResolutionOn", label: "Special resolution on", type: "date", required: true },
      { key: "allottedOn", label: "Allotted on", type: "date" },
      { key: "valuationRef", label: "Registered valuer report", type: "text" },
    ],
  },
  buyback: {
    title: "Buybacks",
    register: "Register SH-10 (s.68(9))",
    summary: "Buyback timeline: SH-8, SH-9, extinguish within 7 days, SH-11 within 30 days of completion.",
    fields: [
      { key: "resolutionType", label: "Approved by", type: "select", options: { board: "Board (up to 10%)", special: "Special resolution (up to 25%)" } },
      { key: "resolutionOn", label: "Resolution on", type: "date", required: true },
      { key: "shares", label: "Shares bought back", type: "number", required: true },
      { key: "pricePerShareInr", label: "Price per share (₹)", type: "money", required: true },
      { key: "offerClosedOn", label: "Payment completed on", type: "date" },
      { key: "extinguishedOn", label: "Shares extinguished on", type: "date" },
      { key: "sh11FiledOn", label: "SH-11 filed on", type: "date" },
    ],
  },
  auditor: {
    title: "Statutory auditor",
    register: "Auditor appointment (s.139)",
    summary: "Five-year term from the AGM that appoints them. ADT-1 within 15 days of the meeting.",
    fields: [
      { key: "firm", label: "Audit firm", type: "text", required: true },
      { key: "frn", label: "Firm registration no.", type: "text" },
      { key: "appointedOn", label: "Appointed at meeting on", type: "date", required: true },
      { key: "termYears", label: "Term (years)", type: "number" },
      { key: "adt1FiledOn", label: "ADT-1 filed on", type: "date" },
    ],
  },
  deposit: {
    title: "Loans received (DPT-3)",
    register: "DPT-3 data (Rule 16 and 16A, Acceptance of Deposits Rules)",
    summary: "Money received that is not a deposit, outstanding at the year end. DPT-3 by 30 June.",
    fields: [
      { key: "yearEnd", label: "As at year end", type: "date", required: true },
      { key: "lender", label: "From", type: "text", required: true },
      { key: "amountInr", label: "Outstanding (₹)", type: "money", required: true },
      {
        key: "exemptCategory",
        label: "Category",
        type: "select",
        options: { director: "From a director (Rule 2(1)(c)(viii))", shareholder_private: "From a member (private company)", bank: "Bank / NBFC", inter_corporate: "Another company", convertible: "Convertible note / security", other_exempt: "Other exempt", deposit: "Deposit (not exempt)" },
      },
      { key: "dpt3FiledOn", label: "DPT-3 filed on", type: "date" },
    ],
  },
  msme_due: {
    title: "MSME dues",
    register: "MSME-1 data (s.405 order of 22 Jan 2019)",
    summary: "Bills from micro and small suppliers unpaid for more than 45 days. MSME-1 half-yearly.",
    fields: [
      { key: "supplier", label: "Supplier", type: "text", required: true },
      { key: "udyam", label: "Udyam number", type: "text" },
      { key: "amountInr", label: "Amount (₹)", type: "money", required: true },
      { key: "invoiceDate", label: "Invoice accepted on", type: "date", required: true },
      { key: "paidOn", label: "Paid on", type: "date" },
      { key: "msme1FiledOn", label: "Reported in MSME-1 on", type: "date" },
    ],
  },
  downstream: {
    title: "Downstream investments",
    register: "Form DI (Reg. 4(6), FEMA Mode of Payment and Reporting Regulations, 2019)",
    summary: "Investments by a foreign-owned or controlled company into another Indian entity. Form DI within 30 days.",
    fields: [
      { key: "investee", label: "Investee company", type: "text", required: true },
      { key: "amountInr", label: "Amount (₹)", type: "money", required: true },
      { key: "allottedOn", label: "Allotted on", type: "date", required: true },
      { key: "diFiledOn", label: "Form DI filed on", type: "date" },
    ],
  },
};

export const PROFILE_FIELDS: FieldSpec[] = [
  { key: "entity", label: "Entity type", type: "select", options: { private: "Private limited company", opc: "One person company", llp: "LLP" } },
  { key: "incorporatedOn", label: "Incorporated on", type: "date" },
  { key: "paidUpInr", label: "Paid-up capital (₹)", type: "money" },
  { key: "turnoverInr", label: "Turnover last year (₹)", type: "money" },
  { key: "netWorthInr", label: "Net worth last year (₹)", type: "money" },
  { key: "netProfitInr", label: "Net profit last year (₹)", type: "money", hint: "Profit as per s.198, for CSR" },
  { key: "avgNetProfitThreeYearsInr", label: "Average net profit, last 3 years (₹)", type: "money" },
  { key: "lastAgmOn", label: "Last AGM held on", type: "date" },
  { key: "sector", label: "Business sector", type: "text" },
  { key: "sectoralCapPct", label: "FDI sectoral cap (%)", type: "number", hint: "100 for most sectors under the automatic route" },
  { key: "governmentRoute", label: "Sector needs government approval for FDI", type: "bool" },
  { key: "focc", label: "Foreign-owned or controlled (FOCC)", type: "bool" },
  { key: "notSmallByType", label: "Holding or subsidiary of another company, or a section 8 company", type: "bool", hint: "Such a company is never a small company, whatever its size (s.2(85))" },
  { key: "isin", label: "ISIN", type: "text" },
  { key: "rta", label: "Registrar and transfer agent", type: "text" },
  { key: "lastPasSixFiledOn", label: "Last PAS-6 filed on", type: "date" },
  { key: "dpiitNumber", label: "DPIIT recognition no.", type: "text" },
  { key: "dpiitDate", label: "DPIIT recognised on", type: "date" },
  { key: "deepTech", label: "Recognised as a deep tech startup", type: "bool", hint: "20 years and ₹300 crore limits (DPIIT, Feb 2026)" },
  { key: "iac80Certified", label: "Has the 80-IAC tax exemption certificate", type: "bool" },
];
