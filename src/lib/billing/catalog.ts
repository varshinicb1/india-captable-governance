import { GST_REGISTERED } from "@/lib/legal/company";

/**
 * Plan catalogue. Pure data and pure functions only, so it can be imported from
 * client components, server routes and tests alike.
 *
 * All money is integer paise (₹1 = 100 paise). Prices are exclusive of GST;
 * 18% GST is added on top at checkout and shown on every tax invoice.
 *
 * Three families, each with the same three levels:
 *  - company:  one company (founders and their finance team)
 *  - group:    several companies under one owner (holding groups, serial founders)
 *  - practice: CA and CS firms managing client companies, priced per client
 *
 * Every new workspace gets TRIAL_DAYS of full access with no card. After that,
 * without a plan, the workspace is read-only: everything stays visible and
 * exportable, but nothing new can be added or changed until a plan is chosen.
 */

export type PlanCode =
  | "free"
  | "trial"
  | "starter"
  | "growth"
  | "scale"
  | "group_starter"
  | "group_growth"
  | "group_scale"
  | "practice"
  | "practice_pro"
  | "practice_scale";

export type PlanFamily = "none" | "company" | "group" | "practice";
export type PlanLevel = 0 | 1 | 2 | 3;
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
  | "auditExport"
  | "bulkActions"
  | "prioritySupport"
  /** Send investors (or anyone) a read-only cap table link. */
  | "capTableLink"
  /** Shareholders added to the cap table see it in their investor view without a link or request. */
  | "investorAutoAccess";

export type LimitKey = "companies" | "stakeholdersPerCompany" | "roundModels" | "dataRoomLinksPerCompany" | "teamMembers";

/** A limit of `null` means unlimited. */
export type Limits = Record<LimitKey, number | null>;

export interface PlanDefinition {
  code: PlanCode;
  family: PlanFamily;
  level: PlanLevel;
  name: string;
  /** Short name inside its family section ("Starter", "Growth", "Scale"). */
  short: string;
  buyer: string;
  tagline: string;
  period: BillingPeriod;
  /** Price per billing period in paise, before GST. For practice plans: the base, covering `includedCompanies`. */
  basePricePaise: number;
  /** Practice plans: client companies covered by the base price. */
  includedCompanies: number;
  /** Practice plans: price per client company above `includedCompanies`, per month, before GST. */
  extraCompanyPaise: number;
  perCompany: boolean;
  /** Shown on the pricing page; false for internal states (free, trial). */
  listed: boolean;
  highlights: string[];
  features: FeatureKey[];
  limits: Limits;
}

/** Every new workspace gets this many days of full access, once, no card needed. */
export const TRIAL_DAYS = 3;
/** Workspaces created before launch get their trial counted from launch day, not from sign-up. */
export const TRIAL_EPOCH = new Date("2026-12-04T00:00:00+05:30");
/** Full-access limits during the trial. */
export const TRIAL_COMPANIES = 10;
export const PRACTICE_MAX_COMPANIES = 2_000;
export const GST_PERCENT = 18;

const MAIN: FeatureKey[] = ["csvExport", "esopAdmin", "statutoryRegisters", "complianceCalendar", "filingPacks", "dataRoom", "capTableLink"];
const GROWTH: FeatureKey[] = [...MAIN, "waterfall", "femaWorkflows", "investorReporting", "auditExport", "investorAutoAccess"];
const SCALE: FeatureKey[] = [...GROWTH, "clientPortal", "bulkActions", "prioritySupport"];
const ALL_FEATURES: FeatureKey[] = SCALE;

const NONE: Limits = { companies: 0, stakeholdersPerCompany: 0, roundModels: 0, dataRoomLinksPerCompany: 0, teamMembers: 0 };
const UNLIMITED = { stakeholdersPerCompany: null, roundModels: null, dataRoomLinksPerCompany: null } as const;

const base = { period: "monthly" as const, includedCompanies: 0, extraCompanyPaise: 0, perCompany: false, listed: true };

export const PLANS: Record<PlanCode, PlanDefinition> = {
  free: {
    ...base,
    code: "free",
    family: "none",
    level: 0,
    name: "Read-only",
    short: "Read-only",
    buyer: "Trial ended",
    tagline: "Your data stays visible and exportable. Choose a plan to keep working.",
    basePricePaise: 0,
    listed: false,
    highlights: ["View and export everything", "No new changes"],
    features: ["csvExport"],
    limits: NONE,
  },
  trial: {
    ...base,
    code: "trial",
    family: "none",
    level: 3,
    name: "Free trial",
    short: "Trial",
    buyer: "Every new workspace",
    tagline: `${TRIAL_DAYS} days of everything, no card needed.`,
    basePricePaise: 0,
    listed: false,
    highlights: ["Every feature", `Up to ${TRIAL_COMPANIES} companies`],
    features: ALL_FEATURES,
    limits: { companies: TRIAL_COMPANIES, ...UNLIMITED, teamMembers: 10 },
  },

  // One company -------------------------------------------------------------
  starter: {
    ...base,
    code: "starter",
    family: "company",
    level: 1,
    name: "Starter",
    short: "Starter",
    buyer: "One company, early stage",
    tagline: "Everything a young company needs to stay clean and compliant.",
    basePricePaise: 399_00,
    highlights: [
      "Cap table, ESOP pool and grants",
      "Statutory registers kept up to date",
      "Compliance calendar with fine alerts",
      "Ready-to-file MCA packs",
      "Board meetings, minutes and templates",
      "Cap table share link for investors",
      "Up to 100 stakeholders, 3 team members",
    ],
    features: MAIN,
    limits: { companies: 1, stakeholdersPerCompany: 100, roundModels: 3, dataRoomLinksPerCompany: 5, teamMembers: 3 },
  },
  growth: {
    ...base,
    code: "growth",
    family: "company",
    level: 2,
    name: "Growth",
    short: "Growth",
    buyer: "One company, raising money",
    tagline: "For companies with investors, a board and foreign money coming in.",
    basePricePaise: 999_00,
    highlights: [
      "Everything in Starter",
      "Round modelling and exit waterfall",
      "FEMA filings (FC-GPR, FLA)",
      "Investor updates and data room",
      "Shareholders see the cap table without a link",
      "Audit-ready exports",
      "Unlimited stakeholders, 10 team members",
    ],
    features: GROWTH,
    limits: { companies: 1, ...UNLIMITED, teamMembers: 10 },
  },
  scale: {
    ...base,
    code: "scale",
    family: "company",
    level: 3,
    name: "Scale",
    short: "Scale",
    buyer: "One company, Series A and later",
    tagline: "Every feature, unlimited team, and a portal for investors and employees.",
    basePricePaise: 2_499_00,
    highlights: [
      "Everything in Growth",
      "Investor and employee portal",
      "Bulk actions across the cap table",
      "Unlimited team members",
      "Priority support, same-day replies",
    ],
    features: SCALE,
    limits: { companies: 1, ...UNLIMITED, teamMembers: null },
  },

  // Several companies --------------------------------------------------------
  group_starter: {
    ...base,
    code: "group_starter",
    family: "group",
    level: 1,
    name: "Group Starter",
    short: "Starter",
    buyer: "Up to 3 companies",
    tagline: "Starter for a founder or family office with a few companies.",
    basePricePaise: 999_00,
    highlights: ["Everything in Starter", "Up to 3 companies", "One login across all of them", "5 team members"],
    features: MAIN,
    limits: { companies: 3, stakeholdersPerCompany: 100, roundModels: 3, dataRoomLinksPerCompany: 5, teamMembers: 5 },
  },
  group_growth: {
    ...base,
    code: "group_growth",
    family: "group",
    level: 2,
    name: "Group Growth",
    short: "Growth",
    buyer: "Up to 5 companies",
    tagline: "Growth for holding groups with subsidiaries and investors.",
    basePricePaise: 2_499_00,
    highlights: ["Everything in Growth", "Up to 5 companies", "Group-wide compliance calendar", "15 team members"],
    features: GROWTH,
    limits: { companies: 5, ...UNLIMITED, teamMembers: 15 },
  },
  group_scale: {
    ...base,
    code: "group_scale",
    family: "group",
    level: 3,
    name: "Group Scale",
    short: "Scale",
    buyer: "Up to 10 companies",
    tagline: "Every feature across up to 10 companies, with priority support.",
    basePricePaise: 4_999_00,
    highlights: ["Everything in Scale", "Up to 10 companies", "Unlimited team members", "Priority support"],
    features: SCALE,
    limits: { companies: 10, ...UNLIMITED, teamMembers: null },
  },

  // CA and CS firms ----------------------------------------------------------
  practice: {
    ...base,
    code: "practice",
    family: "practice",
    level: 1,
    name: "Practice",
    short: "Practice",
    buyer: "Sole and small practices",
    tagline: "Registers, calendar and filing packs for every client, in one queue.",
    basePricePaise: 1_499_00,
    includedCompanies: 5,
    extraCompanyPaise: 199_00,
    perCompany: true,
    highlights: [
      "5 client companies included",
      "₹199 a month for each extra client",
      "One filing queue across all clients",
      "Registers, MCA packs, ESOPs",
      "5 team members with roles",
    ],
    features: MAIN,
    limits: { companies: 5, ...UNLIMITED, teamMembers: 5 },
  },
  practice_pro: {
    ...base,
    code: "practice_pro",
    family: "practice",
    level: 2,
    name: "Practice Pro",
    short: "Pro",
    buyer: "Growing firms",
    tagline: "For advisory work: FEMA filings, exit waterfalls, investor reporting and a client portal.",
    basePricePaise: 4_999_00,
    includedCompanies: 25,
    extraCompanyPaise: 149_00,
    perCompany: true,
    highlights: [
      "25 client companies included",
      "₹149 a month for each extra client",
      "Everything in Practice, plus FEMA and waterfalls",
      "Your-brand client portal",
      "Bulk filing across clients",
      "15 team members",
    ],
    features: ALL_FEATURES.filter((f) => f !== "prioritySupport"),
    limits: { companies: 25, ...UNLIMITED, teamMembers: 15 },
  },
  practice_scale: {
    ...base,
    code: "practice_scale",
    family: "practice",
    level: 3,
    name: "Practice Scale",
    short: "Scale",
    buyer: "Large firms and networks",
    tagline: "For firms running 75 or more companies, with unlimited staff.",
    basePricePaise: 9_999_00,
    includedCompanies: 75,
    extraCompanyPaise: 99_00,
    perCompany: true,
    highlights: [
      "75 client companies included",
      "₹99 a month for each extra client",
      "Everything in Pro",
      "Unlimited team members",
      "Priority support and onboarding help",
    ],
    features: ALL_FEATURES,
    limits: { companies: 75, ...UNLIMITED, teamMembers: null },
  },
};

export const PLAN_ORDER: PlanCode[] = [
  "free",
  "starter",
  "growth",
  "scale",
  "group_starter",
  "group_growth",
  "group_scale",
  "practice",
  "practice_pro",
  "practice_scale",
  "trial",
];
export const PAID_PLANS = [
  "starter",
  "growth",
  "scale",
  "group_starter",
  "group_growth",
  "group_scale",
  "practice",
  "practice_pro",
  "practice_scale",
] as const satisfies readonly PlanCode[];
export type PaidPlanCode = (typeof PAID_PLANS)[number];

export const FAMILIES: Array<{ family: Exclude<PlanFamily, "none">; label: string; mobileLabel: string; blurb: string; plans: PaidPlanCode[] }> = [
  { family: "company", label: "One company", mobileLabel: "One company", blurb: "For a founder running one company.", plans: ["starter", "growth", "scale"] },
  { family: "group", label: "Several companies", mobileLabel: "Groups", blurb: "For groups, holding companies and serial founders.", plans: ["group_starter", "group_growth", "group_scale"] },
  { family: "practice", label: "CA / CS firms", mobileLabel: "CA / CS", blurb: "For practices managing client companies.", plans: ["practice", "practice_pro", "practice_scale"] },
];

/** Plan codes used before December 2026, still found on old rows. */
const LEGACY: Record<string, PlanCode> = { startup: "starter", firm: "practice" };

export function isPlanCode(value: unknown): value is PlanCode {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(PLANS, value);
}

export function isPaidPlan(value: unknown): value is PaidPlanCode {
  return typeof value === "string" && (PAID_PLANS as readonly string[]).includes(value);
}

/** Maps a stored plan code (including legacy ones) to the current catalogue. */
export function canonicalPlanCode(value: unknown): PlanCode {
  if (isPlanCode(value)) return value;
  if (typeof value === "string" && LEGACY[value]) return LEGACY[value]!;
  return "free";
}

export function getPlan(code: PlanCode): PlanDefinition {
  return PLANS[canonicalPlanCode(code)];
}

/** Clamp a requested company count to what the plan accepts. Practice plans never go below what's included. */
export function normalizeCompanyCount(code: PlanCode, companies: number | undefined): number {
  const plan = getPlan(code);
  if (!plan.perCompany) return plan.limits.companies ?? 1;
  const n = Math.floor(Number(companies ?? plan.includedCompanies));
  if (!Number.isFinite(n) || n < plan.includedCompanies) return plan.includedCompanies;
  return Math.min(n, PRACTICE_MAX_COMPANIES);
}

/** Price for one billing period, before GST, in paise. */
export function periodPricePaise(code: PlanCode, companies?: number): number {
  const plan = getPlan(code);
  if (!plan.perCompany) return plan.basePricePaise;
  const n = normalizeCompanyCount(code, companies);
  return plan.basePricePaise + Math.max(0, n - plan.includedCompanies) * plan.extraCompanyPaise;
}

/** GST on a pre-tax price; zero while the company is not registered under GST. */
export function gstPaise(paise: number): number {
  if (!GST_REGISTERED) return 0;
  return Math.round((paise * GST_PERCENT) / 100);
}

/**
 * Razorpay subscriptions bill `plan amount × quantity`. Each price point gets its own
 * Razorpay plan (created on first checkout) with quantity 1, so the customer's
 * statement shows one clean line.
 */
export function gatewayPricing(code: PlanCode, companies?: number): { unitPaise: number; quantity: number } {
  return { unitPaise: periodPricePaise(code, companies), quantity: 1 };
}

/** Annualised value, used to decide whether a change is an upgrade or a downgrade. */
export function annualValuePaise(code: PlanCode, companies?: number): number {
  const price = periodPricePaise(code, companies);
  return getPlan(code).period === "monthly" ? price * 12 : price;
}

export function limitsFor(code: PlanCode, companies?: number): Limits {
  const plan = getPlan(code);
  if (plan.perCompany) return { ...plan.limits, companies: normalizeCompanyCount(code, companies) };
  return { ...plan.limits };
}

export function hasFeature(code: PlanCode, feature: FeatureKey): boolean {
  return getPlan(code).features.includes(feature);
}

/** When the free trial of a workspace created at `createdAt` ends. */
export function trialEndsAt(createdAt: Date): Date {
  const start = createdAt > TRIAL_EPOCH ? createdAt : TRIAL_EPOCH;
  return new Date(start.getTime() + TRIAL_DAYS * 86_400_000);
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
  bulkActions: "Bulk actions",
  prioritySupport: "Priority support",
  capTableLink: "Cap table share link",
  investorAutoAccess: "Automatic investor access",
};

export const LIMIT_LABELS: Record<LimitKey, string> = {
  companies: "Companies",
  stakeholdersPerCompany: "Stakeholders per company",
  roundModels: "Round models",
  dataRoomLinksPerCompany: "Data room links per company",
  teamMembers: "Team members",
};

/** The cheapest plan in a family (or any family) that includes a feature, for upgrade prompts. */
export function cheapestPlanWith(feature: FeatureKey, family?: PlanFamily): PaidPlanCode {
  const pool = PAID_PLANS.filter((c) => !family || family === "none" || PLANS[c].family === family);
  return [...pool].sort((a, b) => PLANS[a].basePricePaise - PLANS[b].basePricePaise).find((c) => hasFeature(c, feature)) ?? "practice_scale";
}

/** The next plan up that lifts a limit, preferring the same family. */
export function nextPlanFor(code: PlanCode, key: LimitKey, needed: number): PaidPlanCode {
  const fam = getPlan(code).family;
  const fits = (c: PaidPlanCode) => {
    const l = limitsFor(c, PLANS[c].perCompany ? Math.max(needed, PLANS[c].includedCompanies) : undefined)[key];
    return l === null || l >= needed;
  };
  const sorted = [...PAID_PLANS].sort((a, b) => PLANS[a].basePricePaise - PLANS[b].basePricePaise);
  const sameFamily = sorted.find((c) => (fam === "none" || PLANS[c].family === fam) && PLANS[c].level > getPlan(code).level && fits(c));
  if (sameFamily) return sameFamily;
  // Out of room in this family: groups for a handful of companies, practices beyond that.
  if (key === "companies") return needed <= 10 ? (sorted.find((c) => PLANS[c].family === "group" && fits(c)) ?? "practice") : "practice";
  return sorted.find(fits) ?? "practice_scale";
}

/** Rupees with Indian digit grouping, no paise: 249900 → "₹2,499". */
export function rupees(paise: number): string {
  return `₹${Math.round(paise / 100).toLocaleString("en-IN")}`;
}
