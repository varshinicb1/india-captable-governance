import { NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getRazorpayCredentials } from "./razorpay";
import {
  annualValuePaise,
  cheapestPlanWith,
  FEATURE_LABELS,
  getPlan,
  hasFeature,
  LIMIT_LABELS,
  limitsFor,
  nextPlanFor,
  TRIAL_COMPANIES,
  type FeatureKey,
  type LimitKey,
  type Limits,
  type PlanCode,
} from "./catalog";
import { deriveState, loadState, orgCreatedAt, type BillingState } from "./service";
import { ensureBillingSchema, getOrg } from "./store";
import { COMP_ALLOWLIST_COMPANIES, COMP_ALLOWLIST_PLAN, isCompAllowlistedOrg } from "./comp-allowlist";

export type PlanSource = "free" | "trial" | "subscription" | "comp" | "demo";

/** Write permissions that need a live plan (or trial). Reading and exporting never do. */
export const PLAN_WRITE_PERMISSIONS = new Set([
  "company:create",
  "company:update",
  "captable:write",
  "drafts:write",
  "documents:write",
  "links:manage",
  "filings:write",
  "ops:write",
  "hr:write",
  "finance:write",
  "legal:write",
  "secretarial:write",
]);

export interface Entitlements {
  orgId: string;
  plan: PlanCode;
  companies: number;
  source: PlanSource;
  limits: Limits;
  features: FeatureKey[];
  /** Payment failed and Razorpay is retrying. Access continues meanwhile. */
  pastDue: boolean;
  /** The automatic trial is over and there is no plan: the workspace is read-only. */
  readOnly: boolean;
  /** Payment retries ran out; the org fell back to Free until it pays. */
  halted: boolean;
  trialEndsAt: string | null;
  periodEnd: string | null;
}

/** Pure: entitlements from billing state. */
export function entitlementsFromState(state: BillingState, demo: boolean, now = new Date(), allowlisted = false, paymentsOpen = true): Entitlements {
  const org = state.org;
  const base = { orgId: org.orgId, pastDue: false, readOnly: false, halted: Boolean(state.halted), trialEndsAt: null, periodEnd: null };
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
  if (allowlisted) candidates.push(make(COMP_ALLOWLIST_PLAN, COMP_ALLOWLIST_COMPANIES, "comp"));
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
  if (demo) candidates.push(make("practice_scale", 75, "demo"));
  if (candidates.length === 0) {
    // Automatic trial: full access for the first days of every workspace, no card.
    // Once a workspace has paid, cancelling doesn't bring the trial back.
    const everPaid = state.subs.some((x) => x.currentStart !== null);
    if (state.trialEndsAt && state.trialEndsAt > now && !state.halted && !everPaid) {
      return make("trial", TRIAL_COMPANIES, "trial", { trialEndsAt: state.trialEndsAt.toISOString() });
    }
    // Nobody can pay while the Razorpay keys are missing, so an ended trial keeps full access until
    // payments are switched on (owner's choice, 2026-12-05). Adding the keys turns the paywall on.
    if (!paymentsOpen && !state.halted && !everPaid) {
      return make("trial", TRIAL_COMPANIES, "trial", { trialEndsAt: null });
    }
    return make("free", 0, "free", { readOnly: true, trialEndsAt: state.trialEndsAt?.toISOString() ?? null });
  }
  // When several apply (e.g. a design-partner comp and a paid plan), the richer one wins.
  const rank = (e: Entitlements) => annualValuePaise(e.plan, e.companies) + getPlan(e.plan).level;
  return candidates.sort((a, b) => rank(b) - rank(a))[0]!;
}

/** True once Razorpay keys are set, i.e. customers can actually buy a plan. */
function paymentsOpen(): boolean {
  return Boolean(getRazorpayCredentials());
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
  return entitlementsFromState(s, await isDemoOrg(orgId), new Date(), await isCompAllowlistedOrg(orgId), paymentsOpen());
}

/** Cheap read used on hot paths: no row is created for orgs that never touched billing. */
export async function getEntitlementsReadOnly(orgId: string): Promise<Entitlements> {
  const db = await getDb();
  await ensureBillingSchema(db);
  const org = await getOrg(db, orgId);
  if (!org) return entitlementsFromState(deriveState(emptyOrg(orgId), [], new Date(), await orgCreatedAt(orgId)), await isDemoOrg(orgId), new Date(), await isCompAllowlistedOrg(orgId), paymentsOpen());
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
  code: "plan_limit" | "plan_feature" | "plan_required";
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
  if (ent.readOnly) return readOnlyBlock(ent);
  const limit = ent.limits[key];
  if (limit === null || currentCount < limit) return null;
  const plan = getPlan(ent.plan);
  const upgradeTo = plan.perCompany && key === "companies" ? ent.plan : nextPlanFor(ent.plan, key, limit + 1);
  const label = LIMIT_LABELS[key].toLowerCase();
  return {
    error: ent.halted
      ? `Your plan is paused because payment failed, so you're limited to ${limit} ${label}. Update your payment method on the billing page.`
      : ent.source === "trial"
        ? `The free trial covers ${limit} ${label}. Choose a plan to add more.`
        : plan.perCompany && key === "companies"
          ? `Your ${plan.name} plan covers ${limit} client ${limit === 1 ? "company" : "companies"}. Add more on the billing page.`
          : `The ${plan.name} plan allows ${limit} ${label}. ${getPlan(upgradeTo).name} gives you more.`,
    code: "plan_limit",
    plan: ent.plan,
    upgradeTo,
    limit,
  };
}

function readOnlyBlock(ent: Entitlements): PlanBlock {
  return {
    error: ent.halted
      ? "Your plan is paused because payment failed, so this workspace is read-only. Update your payment method on the billing page to keep working."
      : "This workspace is read-only because there's no active plan. Everything is still here. Choose a plan on the billing page to keep working.",
    code: "plan_required",
    plan: ent.plan,
    upgradeTo: "starter",
  };
}

/** Blocks any change while the workspace is read-only (trial over, no plan). */
export function checkWritable(ent: Entitlements): PlanBlock | null {
  return ent.readOnly ? readOnlyBlock(ent) : null;
}

export function checkFeature(ent: Entitlements, feature: FeatureKey): PlanBlock | null {
  if (hasFeature(ent.plan, feature)) return null;
  if (ent.readOnly) return readOnlyBlock(ent);
  const upgradeTo = cheapestPlanWith(feature, getPlan(ent.plan).family);
  return {
    error: `${FEATURE_LABELS[feature]} is part of the ${getPlan(upgradeTo).name} plan. Upgrade on the billing page to use it.`,
    code: "plan_feature",
    plan: ent.plan,
    upgradeTo,
  };
}
