/**
 * SutraLedger plan catalogue. Pure data and pure functions only, so it can be
 * imported from client components, server routes and tests alike.
 *
 * All money is integer paise (₹1 = 100 paise). Prices are exclusive of GST;
 * GST is added on top at checkout and shown on every tax invoice.
 */

export type PlanCode = "free" | "startup" | "growth" | "firm";
export type BillingPeriod = "monthly" | "yearly";

export type FeatureKey =
  | "csvExport"
  | "esopAdmin"
  | "waterfall"
  | "dataRoom"
  | "femaWorkflows"
  | "investorReporting"
  | "statutoryRegisters"
  | "complianceCalendar"
  | "filingPacks"
  | "clientPortal"
  | "auditExport";

export type LimitKey = "companies" | "stakeholdersPerCompany" | "roundModels" | "dataRoomLinksPerCompany" | "teamMembers";

/** A limit of `null` means unlimited. */
export type Limits = Record<LimitKey, number | null>;

export interface PlanDefinition {
  code: PlanCode;
  name: string;
  buyer: string;
  tagline: string;
  period: BillingPeriod;
  /**
   * Price per billing period in paise, before GST. For the Firm plan this is the
   * price per client company for the first FIRM_TIER_THRESHOLD companies.
   */
  basePricePaise: number;
  perCompany: boolean;
  trialDays: number;
  highlights: string[];
  features: FeatureKey[];
  limits: Limits;
}

export const TRIAL_DAYS = 14;

/** Firm plan: ₹500 per client company a month, ₹250 for every company above 50. */
export const FIRM_UNIT_PAISE = 500_00;
export const FIRM_VOLUME_UNIT_PAISE = 250_00;
export const FIRM_TIER_THRESHOLD = 50;
export const FIRM_MAX_COMPANIES = 2_000;

const ALL_FEATURES: FeatureKey[] = [
  "csvExport",
  "esopAdmin",
  "waterfall",
  "dataRoom",
  "femaWorkflows",
  "investorReporting",
  "statutoryRegisters",
  "complianceCalendar",
  "filingPacks",
  "clientPortal",
  "auditExport",
];

export const PLANS: Record<PlanCode, PlanDefinition> = {
  free: {
    code: "free",
    name: "Free",
    buyer: "Founders getting started",
    tagline: "Keep one company's cap table clean, free for as long as you like.",
    period: "yearly",
    basePricePaise: 0,
    perCompany: false,
    trialDays: 0,
    highlights: ["1 company", "Up to 25 stakeholders", "One round model", "CSV export"],
    features: ["csvExport"],
    limits: { companies: 1, stakeholdersPerCompany: 25, roundModels: 1, dataRoomLinksPerCompany: 1, teamMembers: 2 },
  },
  startup: {
    code: "startup",
    name: "Startup",
    buyer: "Funded startups",
    tagline: "Everything a funded company needs to run its ESOPs and investor data room.",
    period: "yearly",
    basePricePaise: 40_000_00,
    perCompany: false,
    trialDays: TRIAL_DAYS,
    highlights: [
      "Unlimited stakeholders",
      "ESOP administration and employee portal",
      "Exit waterfall",
      "Watermarked data room",
      "Statutory registers",
    ],
    features: ["csvExport", "esopAdmin", "waterfall", "dataRoom", "statutoryRegisters"],
    limits: { companies: 1, stakeholdersPerCompany: null, roundModels: null, dataRoomLinksPerCompany: null, teamMembers: 10 },
  },
  growth: {
    code: "growth",
    name: "Growth",
    buyer: "Series A and later",
    tagline: "For companies with foreign investors, a board and a reporting cadence.",
    period: "yearly",
    basePricePaise: 1_50_000_00,
    perCompany: false,
    trialDays: TRIAL_DAYS,
    highlights: [
      "Everything in Startup",
      "FEMA workflows (FC-GPR, FLA)",
      "Investor reporting",
      "Compliance calendar and filing packs",
      "Up to 3 group companies",
    ],
    features: [
      "csvExport",
      "esopAdmin",
      "waterfall",
      "dataRoom",
      "statutoryRegisters",
      "femaWorkflows",
      "investorReporting",
      "complianceCalendar",
      "filingPacks",
      "auditExport",
    ],
    limits: { companies: 3, stakeholdersPerCompany: null, roundModels: null, dataRoomLinksPerCompany: null, teamMembers: 25 },
  },
  firm: {
    code: "firm",
    name: "Firm",
    buyer: "CA and CS practices",
    tagline: "Run every client's cap table, registers and filings from one workspace.",
    period: "monthly",
    basePricePaise: FIRM_UNIT_PAISE,
    perCompany: true,
    trialDays: TRIAL_DAYS,
    highlights: [
      "₹500 per client company a month",
      "₹250 for each company above 50",
      "Multi-client workspace and team roles",
      "Registers, compliance calendar and filing packs",
      "White-label client portal",
    ],
    features: ALL_FEATURES,
    // `companies` is replaced by the purchased quantity at runtime.
    limits: { companies: null, stakeholdersPerCompany: null, roundModels: null, dataRoomLinksPerCompany: null, teamMembers: null },
  },
};

export const PLAN_ORDER: PlanCode[] = ["free", "startup", "growth", "firm"];
export const PAID_PLANS: PlanCode[] = ["startup", "growth", "firm"];

export function isPlanCode(value: unknown): value is PlanCode {
  return typeof value === "string" && (PLAN_ORDER as string[]).includes(value);
}

export function getPlan(code: PlanCode): PlanDefinition {
  return PLANS[code];
}

/** Clamp a requested company count to what the Firm plan accepts. */
export function normalizeCompanyCount(code: PlanCode, companies: number | undefined): number {
  if (code !== "firm") return 1;
  const n = Math.floor(Number(companies ?? 1));
  if (!Number.isFinite(n) || n < 1) return 1;
  return Math.min(n, FIRM_MAX_COMPANIES);
}

/**
 * Razorpay subscriptions bill `plan amount × quantity`. The Firm plan is a single
 * Razorpay plan of ₹250 per unit; a client company costs 2 units (₹500) up to 50
 * companies and 1 unit (₹250) above that, which gives graduated pricing without a
 * second plan: units = 2n for n ≤ 50, else n + 50.
 */
export function firmBillingUnits(companies: number): number {
  const n = Math.max(1, Math.floor(companies));
  return n <= FIRM_TIER_THRESHOLD ? 2 * n : n + FIRM_TIER_THRESHOLD;
}

/** Price for one billing period, before GST, in paise. */
export function periodPricePaise(code: PlanCode, companies = 1): number {
  const plan = PLANS[code];
  if (!plan.perCompany) return plan.basePricePaise;
  return firmBillingUnits(normalizeCompanyCount(code, companies)) * FIRM_VOLUME_UNIT_PAISE;
}

/** Price per Razorpay unit and the quantity to bill, so unit × quantity = periodPricePaise. */
export function gatewayPricing(code: PlanCode, companies = 1): { unitPaise: number; quantity: number } {
  if (code === "firm") {
    return { unitPaise: FIRM_VOLUME_UNIT_PAISE, quantity: firmBillingUnits(normalizeCompanyCount(code, companies)) };
  }
  return { unitPaise: PLANS[code].basePricePaise, quantity: 1 };
}

/** Annualised value, used to decide whether a change is an upgrade or a downgrade. */
export function annualValuePaise(code: PlanCode, companies = 1): number {
  const price = periodPricePaise(code, companies);
  return PLANS[code].period === "monthly" ? price * 12 : price;
}

export function limitsFor(code: PlanCode, companies = 1): Limits {
  const base = PLANS[code].limits;
  if (code === "firm") return { ...base, companies: normalizeCompanyCount(code, companies) };
  return { ...base };
}

export function hasFeature(code: PlanCode, feature: FeatureKey): boolean {
  return PLANS[code].features.includes(feature);
}

export const FEATURE_LABELS: Record<FeatureKey, string> = {
  csvExport: "CSV export",
  esopAdmin: "ESOP administration",
  waterfall: "Exit waterfall",
  dataRoom: "Data room",
  femaWorkflows: "FEMA workflows",
  investorReporting: "Investor reporting",
  statutoryRegisters: "Statutory registers",
  complianceCalendar: "Compliance calendar",
  filingPacks: "Filing packs",
  clientPortal: "Client portal",
  auditExport: "Audit export",
};

export const LIMIT_LABELS: Record<LimitKey, string> = {
  companies: "Companies",
  stakeholdersPerCompany: "Stakeholders per company",
  roundModels: "Round models",
  dataRoomLinksPerCompany: "Data room links per company",
  teamMembers: "Team members",
};

/** The cheapest plan that includes a feature, for upgrade prompts. */
export function cheapestPlanWith(feature: FeatureKey): PlanCode {
  return PLAN_ORDER.find((code) => hasFeature(code, feature)) ?? "firm";
}
