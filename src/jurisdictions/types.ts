/**
 * The jurisdiction pack interface.
 *
 * A pack is everything that changes when a company is registered in a different country (or state/province):
 * company types, registration numbers, share classes, statutory registers, filings and deadlines, late fees,
 * equity-plan rules and tax, valuation rules, e-signature validity, privacy law, money/date/address formats,
 * languages, document templates, letterhead legal lines and the billing route.
 *
 * The shared engine (ledger, cap table maths, vesting, dilution, waterfall, data room, board, e-sign, approvals)
 * never hard-codes any of that. It asks the company's pack.
 *
 * Rules that change over time carry `effectiveFrom` / `effectiveTo` and a primary `source` link, so an old
 * financial year is still computed with the rule that applied then. See docs/DEVELOPING-A-PACK.md.
 *
 * Everything in a pack must be pure and deterministic (no database, no network, no `Date.now()` unless passed
 * in), so it runs the same on the server, in the browser and in tests.
 */

/** Pack code: lower-case ISO 3166-1 alpha-2, optionally with a sub-jurisdiction ("in", "gb", "us-de", "ca-on"). */
export type PackCode = string;

/** How complete and reviewed a pack is. Only "full" packs may say a deadline or fee is the law. */
export type PackTier =
  /** Filings, deadlines, templates, signed off by a local lawyer or company secretary. */
  | "full"
  /** Built from primary sources but not yet signed off: every legal output carries a "verify" note. */
  | "beta"
  /** Any other country: formats, entity types and generic cap table/ESOP tracking. No statutory filings. */
  | "basic";

/** A link to the law, regulation or regulator page a rule comes from. Required for every legal rule. */
export interface Source {
  label: string;
  url: string;
  /** ISO date the source was last read by whoever wrote or reviewed the rule. */
  checkedOn?: string;
}

/** A value that applies from one date to another. Use `ruleAt` (rules.ts) to pick the one for a date. */
export interface Rule<T> {
  value: T;
  /** First day the rule applies (ISO date). */
  effectiveFrom: string;
  /** Last day the rule applies (ISO date), or undefined while it is current. */
  effectiveTo?: string;
  source: Source;
  note?: string;
}

/** Outcome of checking an identifier. Same shape the India letterhead checks already use. */
export type IdCheck =
  | { status: "empty" }
  | { status: "ok"; note?: string }
  | { status: "warn"; note: string }
  | { status: "error"; note: string };

/* ------------------------------------------------------------------------------------------------ */
/* Locale: money, numbers, dates, addresses, languages                                               */
/* ------------------------------------------------------------------------------------------------ */

export interface LocaleSpec {
  /** ISO 4217 code of the company's reporting currency by default ("INR", "USD", "GBP", "CAD"). */
  currency: string;
  /** BCP 47 locale for Intl number and date formatting ("en-IN", "en-US", "en-GB", "en-CA"). */
  numberLocale: string;
  /**
   * Short-form large numbers. "indian" = lakh / crore (₹1.25 Cr). "western" = thousand / million / billion
   * ($1.25M).
   */
  compact: "indian" | "western";
  /** Order of day, month and year in numeric dates. Informational; formatting uses `numberLocale`. */
  dateOrder: "dmy" | "mdy" | "ymd";
  /** IANA time zone deadlines are counted in ("Asia/Kolkata", "America/New_York"). */
  timeZone: string;
  /** UI languages a company here can switch to; the first is the default. ("en", "hi", "fr"). */
  languages: string[];
  /** First month (1-12) and day of the default financial year. India 4/1, US 1/1, UK company default varies. */
  fiscalYearStart: { month: number; day: number };
}

export interface AddressSpec {
  /** Label for the state / county / province field, or null when the country has none. */
  regionLabel: string | null;
  /** Regions to pick from (code -> name). Empty means free text. */
  regions: Record<string, string>;
  /** "PIN code", "ZIP code", "Postcode", "Postal code". */
  postalCodeLabel: string;
  /** Pattern for the postal code, as a regex source string, or null to accept anything. */
  postalCodePattern: string | null;
}

/* ------------------------------------------------------------------------------------------------ */
/* Company law                                                                                        */
/* ------------------------------------------------------------------------------------------------ */

export interface EntityType {
  /** Stable id used in the database ("private", "opc", "llp", "c-corp", "ltd"). */
  id: string;
  label: string;
  /** Name ending the law requires or customers expect ("Private Limited", "Inc.", "Ltd"). */
  suffix?: string;
  /** Has share capital, so a cap table applies. LLPs and LLCs track partner/member interests instead. */
  hasShareCapital: boolean;
  /** Most common type for a funded start-up here. Exactly one should be true. */
  default?: boolean;
}

export interface IdentifierSpec {
  /** Stable id ("cin", "pan", "gstin", "din", "ein", "crn", "bn"). */
  id: string;
  label: string;
  /** Who carries it. */
  appliesTo: "company" | "person" | "director";
  /** Needed before the company can use filings and registers. */
  required: boolean;
  example?: string;
  /** Printed on the letterhead footer when present. */
  onLetterhead?: boolean;
  /** Masked in exports and agent calls unless the user has the PII scope (tax ids, national ids). */
  sensitive?: boolean;
  validate(value: string): IdCheck;
}

export interface ShareClassSpec {
  /** Engine instrument kind this maps to (see src/lib/domain/types.ts InstrumentKind). */
  kind: string;
  /** Local name ("CCPS", "Preferred stock", "Ordinary shares"). */
  label: string;
  description?: string;
}

export interface RegisterSpec {
  /** Stable id ("members", "allotments", "transfers", "esop", "stock-ledger"). */
  id: string;
  label: string;
  /** Legal basis, e.g. "Companies Act 2013 s.88, Form MGT-1". */
  basis?: string;
  /** Which engine view fills it. The engine builds the rows from the securities ledger. */
  view: "members" | "allotments" | "transfers" | "other-securities" | "esop" | "directors" | "charges" | "custom";
  source?: Source;
}

/* ------------------------------------------------------------------------------------------------ */
/* Filings, deadlines and late fees                                                                  */
/* ------------------------------------------------------------------------------------------------ */

/** What a pack needs to know about a company to list its recurring deadlines. */
export interface CompanyProfile {
  entityType: string;
  /** Registered for indirect tax (GST / VAT / HST / sales tax). */
  indirectTax: boolean;
  /** Has employees on payroll. */
  payroll: boolean;
  /** Small-company status where the law has one (India MGT-7A, UK small companies regime). */
  small?: boolean;
  /** Month and day the company's financial year starts, if different from the country default. */
  fiscalYearStart?: { month: number; day: number };
  /** State, province or region code where it matters (US state filings, Canadian provinces). */
  region?: string;
  /** Incorporation date (ISO), for first-year and anniversary-based deadlines (UK confirmation statement). */
  incorporatedOn?: string;
}

export interface Deadline {
  /** Stable key: same deadline, same key, so re-generating never duplicates. */
  key: string;
  title: string;
  authority: string;
  frequency: string;
  /** ISO date. */
  dueDate: string;
  penaltyRisk: string;
  /** Form or return id this deadline is for, if any ("MGT-7", "CS01", "Form 1120"). */
  form?: string;
  source?: Source;
}

export interface LateFeeInput {
  form: string;
  dueDate: string;
  /** Date filed, or today for an open item. */
  on: string;
  /** Authorised / nominal capital, in the company's currency. */
  nominalCapital: number;
  repeatDefault?: boolean;
  /** Amount involved, for foreign-investment forms. */
  amount?: number;
}

export interface LateFeeResult {
  form: string;
  daysLate: number;
  /** Amount in the pack's currency, or null when it cannot be computed. */
  amount: number | null;
  certainty: "rule" | "estimate" | "verify";
  basis: string;
  note?: string;
}

export interface FilingsSpec {
  /** Name of the companies registry, used in copy ("MCA", "Companies House", "Delaware Division of Corporations"). */
  registry: string;
  registryUrl?: string;
  /** Recurring deadlines whose due date falls between `from` and `to` (inclusive ISO dates). */
  recurring(from: string, to: string, company: CompanyProfile): Deadline[];
  /** Forms raised by ledger events (allotment, transfer, ...). Informational list for help and agents. */
  eventForms: { form: string; trigger: string; dueWithinDays: number | null; source?: Source }[];
  /** Late fee estimate for one filing, or undefined when the pack has no late-fee rules. */
  lateFee?(input: LateFeeInput): LateFeeResult;
}

/* ------------------------------------------------------------------------------------------------ */
/* Equity plans, valuation, e-sign, privacy                                                          */
/* ------------------------------------------------------------------------------------------------ */

export interface ExerciseTaxInput {
  options: number;
  strike: number;
  fmv: number;
  exerciseDate: string;
  /** Employee's marginal rate, percent. */
  marginalRatePct: number;
  /** Country-specific flags (India: eligibleStartup; US: iso / nso; UK: emi). */
  flags?: Record<string, boolean | string | null | undefined>;
  valuationDate?: string | null;
  saleDate?: string | null;
  leavingDate?: string | null;
}

export interface ExerciseTaxResult {
  /** Taxable amount on exercise (perquisite / spread). */
  taxable: number;
  tax: number;
  /** Tax withheld by the employer now. */
  withheldNow: number;
  deferred: boolean;
  taxDueBy: string | null;
  netCashToExercise: number;
  checks: { label: string; ok: boolean }[];
  /** Plain-language notes, e.g. "estimate; confirm with a tax adviser". */
  notes: string[];
}

export interface EquityPlanSpec {
  /** Local name of an employee equity plan ("ESOP", "Stock option plan", "EMI scheme"). */
  planName: string;
  /** Plan / option types available ("ESOP", "ISO", "NSO", "EMI", "CSOP"). */
  optionTypes: { id: string; label: string; description?: string }[];
  /** Minimum vesting period before the first options can vest, in months, if the law sets one. */
  minimumVestingMonths?: number;
  /** Tax on exercise, when the pack can estimate it. */
  exerciseTax?(input: ExerciseTaxInput): ExerciseTaxResult;
  notes: string[];
  sources: Source[];
}

export interface ValuationSpec {
  /** Accepted valuation bases for share issues and option pricing ("Rule 11UA", "409A", "HMRC agreed value"). */
  methods: { id: string; label: string; validForDays?: number; source?: Source }[];
  notes: string[];
}

export interface ESignSpec {
  /** Laws that make e-signatures valid here. */
  laws: Source[];
  /** Methods accepted in-app ("typed", "drawn", "otp", "aadhaar-esign", "dsc"). */
  acceptedMethods: string[];
  /** Documents that still need wet ink, a notary, a stamp or a qualified certificate. */
  exceptions: string[];
  notes: string[];
}

export interface PrivacySpec {
  law: string;
  regulator: string;
  url: string;
  /** Data breach notice window in hours, if the law sets one. */
  breachNoticeHours?: number;
  notes: string[];
}

/* ------------------------------------------------------------------------------------------------ */
/* Templates, letterhead, billing, features, copy                                                    */
/* ------------------------------------------------------------------------------------------------ */

export interface TemplateSetSpec {
  /**
   * Template set id. The template library is built per set: "in" is the current library under templates/src.
   * Null means the pack has no legal templates yet: the app shows a notice instead of Indian-law documents.
   */
  set: string | null;
  /** Statute the board/shareholder templates cite, for copy ("Companies Act, 2013", "DGCL"). */
  governingLaw: string;
}

export interface LetterheadCompany {
  name: string;
  registeredAddress: string;
  /** Identifier values by IdentifierSpec id. */
  ids: Record<string, string>;
  phone?: string;
  email?: string;
  website?: string;
}

export interface LetterheadSpec {
  /** Legal lines the law requires on business letters, in print order. */
  footerLines(company: LetterheadCompany): string[];
  /** Checklist of what must appear on letters, to warn before printing. */
  requiredItems(company: LetterheadCompany): { label: string; done: boolean }[];
  source?: Source;
}

export interface PaymentsSpec {
  /** How a company here pays Stakethread. "razorpay" today for India; others wait for Paddle/Stripe. */
  provider: "razorpay" | "paddle" | "stripe" | "none";
  /** Sales tax shown on our invoice ("GST", "VAT", "Sales tax", "HST/GST"). */
  taxLabel: string;
  /** Currency we bill in. */
  billingCurrency: string;
}

/** Product areas a pack turns on. Navigation and pages read these instead of assuming India. */
export interface PackFeatures {
  /** Statutory filing calendar and filing packs. */
  filings: boolean;
  /** Foreign investment reporting (India FEMA). */
  foreignInvestment: boolean;
  /** Secretarial desk (India G2: MGT-7, AOC-4, DIR-12, ...). */
  secretarialDesk: boolean;
  /** Statutory registers drawn from the ledger. */
  registers: boolean;
  /** Share certificates. */
  certificates: boolean;
  /** Stamp duty on issues and transfers. */
  stampDuty: boolean;
  /** Payroll-linked documents (India payslips, Form 16). */
  payroll: boolean;
}

/** Words the UI shows that depend on the country. Keep it short: most copy is country-neutral. */
export interface PackCopy {
  /** "Company Identification Number (CIN)", "Company number", "EIN". */
  companyIdLabel: string;
  /** "financial year" / "fiscal year". */
  financialYear: string;
  /** "Registrar of Companies", "Companies House". */
  registrar: string;
  /** "ESOP", "options". */
  equityPlanShort: string;
  /** Disclaimer under every legal output. */
  disclaimer: string;
}

export interface JurisdictionPack {
  code: PackCode;
  /** ISO 3166-1 alpha-2, upper case. */
  country: string;
  /** "India", "United States: Delaware", "United Kingdom", "Canada: federal (CBCA)". */
  name: string;
  tier: PackTier;
  /** Semantic version of the pack's rules. Bump on every legal change. */
  version: string;
  /** Date the pack's rules were last reviewed; past `reviewDueBy` the app shows a "rules may be out of date" note. */
  reviewedOn: string;
  reviewDueBy: string;
  /** Who signed it off (firm or person), or null while unreviewed. */
  reviewer: string | null;

  locale: LocaleSpec;
  address: AddressSpec;
  entityTypes: EntityType[];
  identifiers: IdentifierSpec[];
  shareClasses: ShareClassSpec[];
  registers: RegisterSpec[];
  filings: FilingsSpec;
  equityPlan: EquityPlanSpec;
  valuation: ValuationSpec;
  esign: ESignSpec;
  privacy: PrivacySpec;
  templates: TemplateSetSpec;
  letterhead: LetterheadSpec;
  payments: PaymentsSpec;
  features: PackFeatures;
  copy: PackCopy;
  /** Primary sources for the pack as a whole. */
  sources: Source[];
}

/**
 * The small, synchronous part of a pack: enough to format money and dates and label things without loading the
 * pack's rules. Kept in registry.ts so every page can use it without a dynamic import.
 */
export type PackSummary = Pick<JurisdictionPack, "code" | "country" | "name" | "tier" | "version" | "locale" | "features"> & {
  /** Pack to load for the full rules. */
  load: () => Promise<JurisdictionPack>;
};
