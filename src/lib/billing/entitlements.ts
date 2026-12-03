import { NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import {
  cheapestPlanWith,
  FEATURE_LABELS,
  getPlan,
  hasFeature,
  LIMIT_LABELS,
  limitsFor,
  PLAN_ORDER,
  type FeatureKey,
  type LimitKey,
  type Limits,
  type PlanCode,
} from "./catalog";
import { deriveState, loadState, type BillingState } from "./service";
import { ensureBillingSchema, getOrg } from "./store";

export type PlanSource = "free" | "trial" | "subscription" | "comp" | "demo";

export interface Entitlements {
  orgId: string;
  plan: PlanCode;
  companies: number;
  source: PlanSource;
  limits: Limits;
  features: FeatureKey[];
  /** Payment failed and Razorpay is retrying. Access continues meanwhile. */
  pastDue: boolean;
  /** Payment retries ran out; the org fell back to Free until it pays. */
  halted: boolean;
  trialEndsAt: string | null;
  periodEnd: string | null;
}

/** Pure: entitlements from billing state. */
export function entitlementsFromState(state: BillingState, demo: boolean, now = new Date()): Entitlements {
  const org = state.org;
  const base = { orgId: org.orgId, pastDue: false, halted: Boolean(state.halted), trialEndsAt: null, periodEnd: null };
  const make = (plan: PlanCode, companies: number, source: PlanSource, extra: Partial<Entitlements> = {}): Entitlements => ({
    ...base,
    plan,
    companies,
    source,
    limits: limitsFor(plan, companies),
    features: [...getPlan(plan).features],
    ...extra,
  });

  const candidates: Entitlements[] = [];
  if (org.compPlan && (!org.compUntil || org.compUntil > now)) {
    candidates.push(make(org.compPlan, org.compCompanies ?? 1, "comp", { periodEnd: org.compUntil?.toISOString() ?? null }));
  }
  const cur = state.current;
  if (cur?.status === "trialing") {
    candidates.push(make(cur.planCode, cur.companies, "trial", { trialEndsAt: cur.trialEndsAt?.toISOString() ?? null }));
  } else if (cur) {
    candidates.push(
      make(cur.planCode, cur.companies, "subscription", {
        pastDue: cur.status === "past_due",
        periodEnd: cur.currentEnd?.toISOString() ?? null,
      }),
    );
  }
  if (demo) candidates.push(make("firm", 25, "demo"));
  if (candidates.length === 0) return make("free", 1, "free");
  // When several apply (e.g. a design-partner comp and a paid plan), the richer one wins.
  const rank = (e: Entitlements) => PLAN_ORDER.indexOf(e.plan) * 10_000 + e.companies;
  return candidates.sort((a, b) => rank(b) - rank(a))[0]!;
}

/**
 * The seeded synthetic demo firm gets the Firm plan so the demo stays usable. Off in
 * production unless BILLING_DEMO_COMP=on, so real organisations can never get it.
 */
async function isDemoOrg(orgId: string): Promise<boolean> {
  const flag = process.env.BILLING_DEMO_COMP?.trim().toLowerCase();
  const enabled = flag ? flag === "on" : process.env.NODE_ENV !== "production";
  if (!enabled) return false;
  const db = await getDb();
  const [firm] = await db.select().from(schema.firms).where(eq(schema.firms.id, orgId)).limit(1);
  if (!firm || !/\((Synthetic Demo|Sample)\)$/.test(firm.name)) return false;
  const [oldest] = await db.select({ id: schema.firms.id }).from(schema.firms).orderBy(asc(schema.firms.name)).limit(1);
  return oldest?.id === orgId;
}

export async function getEntitlements(orgId: string, state?: BillingState): Promise<Entitlements> {
  const db = await getDb();
  await ensureBillingSchema(db);
  const s = state ?? (await loadState(orgId, db));
  return entitlementsFromState(s, await isDemoOrg(orgId));
}

/** Cheap read used on hot paths: no row is created for orgs that never touched billing. */
export async function getEntitlementsReadOnly(orgId: string): Promise<Entitlements> {
  const db = await getDb();
  await ensureBillingSchema(db);
  const org = await getOrg(db, orgId);
  if (!org) return entitlementsFromState(deriveState(emptyOrg(orgId), []), await isDemoOrg(orgId));
  return getEntitlements(orgId);
}

function emptyOrg(orgId: string) {
  return {
    orgId,
    legalName: "",
    billingEmail: "",
    gstin: null,
    stateCode: null,
    address: "",
    trialUsed: false,
    compPlan: null,
    compCompanies: null,
    compUntil: null,
    compReason: null,
  };
}

export interface PlanBlock {
  error: string;
  code: "plan_limit" | "plan_feature";
  plan: PlanCode;
  upgradeTo: PlanCode;
  limit?: number;
}

/** 402 response a route returns when the plan doesn't allow an action. */
export function planBlockedResponse(block: PlanBlock) {
  return NextResponse.json(block, { status: 402, headers: { "cache-control": "no-store" } });
}

/** Returns a block when creating one more `key` would exceed the plan; null when allowed. */
export function checkLimit(ent: Entitlements, key: LimitKey, currentCount: number): PlanBlock | null {
  const limit = ent.limits[key];
  if (limit === null || currentCount < limit) return null;
  const upgradeTo =
    key === "companies" && ent.plan === "firm"
      ? "firm"
      : (PLAN_ORDER.find((p) => PLAN_ORDER.indexOf(p) > PLAN_ORDER.indexOf(ent.plan) && (limitsFor(p, limit + 1)[key] ?? Infinity) > limit) ?? "firm");
  const label = LIMIT_LABELS[key].toLowerCase();
  return {
    error:
      ent.halted
        ? `Your plan is paused because payment failed, so you're limited to ${limit} ${label}. Update your payment method on the billing page.`
        : key === "companies" && ent.plan === "firm"
          ? `Your Firm plan covers ${limit} client ${limit === 1 ? "company" : "companies"}. Add more on the billing page.`
          : `The ${getPlan(ent.plan).name} plan allows ${limit} ${label}. Upgrade to ${getPlan(upgradeTo).name} for more.`,
    code: "plan_limit",
    plan: ent.plan,
    upgradeTo,
    limit,
  };
}

export function checkFeature(ent: Entitlements, feature: FeatureKey): PlanBlock | null {
  if (hasFeature(ent.plan, feature)) return null;
  const upgradeTo = cheapestPlanWith(feature);
  return {
    error: `${FEATURE_LABELS[feature]} is part of the ${getPlan(upgradeTo).name} plan. Upgrade on the billing page to use it.`,
    code: "plan_feature",
    plan: ent.plan,
    upgradeTo,
  };
}
