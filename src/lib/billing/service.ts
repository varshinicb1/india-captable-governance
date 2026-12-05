import crypto from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { getDb, schema, type Db } from "@/db";
import { logger } from "@/lib/logger";
import { SITE } from "@/lib/site";
import { appendAuditEntry } from "@/lib/security/audit-chain";
import {
  annualValuePaise,
  gatewayPricing,
  getPlan,
  normalizeCompanyCount,
  periodPricePaise,
  trialEndsAt as trialEndFor,
  type PlanCode,
} from "./catalog";
import {
  financialYear,
  formatDocumentNumber,
  GST_RATE_BPS,
  isStateCode,
  taxFromInclusive,
  unusedValuePaise,
  validateGstin,
} from "./gst";
import {
  notesOf,
  razorpay,
  RazorpayError,
  requireRazorpayCredentials,
  verifyCheckoutSignature,
  verifyWebhookSignature,
  type RzpPayment,
  type RzpSubscription,
} from "./razorpay";
import {
  claimSettlement,
  claimTrial,
  claimWebhookEvent,
  ensureBillingSchema,
  ensureOrg,
  getDocumentByPayment,
  getDocumentByRefund,
  getGatewayPlan,
  getOrg,
  getSub,
  getSubByGatewayId,
  insertDocument,
  insertSub,
  listDocuments,
  listSubs,
  nextSequence,
  patchSub,
  saveGatewayPlan,
  setWebhookOutcome,
  updateDocumentRefund,
  updateOrgProfile,
  withTx,
  type BillingDocument,
  type BillingOrg,
  type Executor,
  type SubRow,
  type SubStatus,
} from "./store";
import { getSupplier } from "./supplier";
import { creditFromPayment, isTopupPayment } from "@/lib/esign/wallet/wallet";

export interface BillingActor {
  orgId: string;
  userId: string;
  email: string;
  name: string;
  role: string;
}

/** A billing failure that is safe to show to the user, with an HTTP status. */
export class BillingError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
  ) {
    super(message);
    this.name = "BillingError";
  }
}

const LIVE_PAID: SubStatus[] = ["active", "past_due", "authenticated"];

async function db(): Promise<Db> {
  const d = await getDb();
  await ensureBillingSchema(d);
  return d;
}

function newId(prefix: string) {
  return `${prefix}_${crypto.randomBytes(10).toString("hex")}`;
}

function fromUnix(v: number | null | undefined): Date | null {
  return v ? new Date(v * 1000) : null;
}

/** What the customer pays for a pre-tax price: plus 18% GST only while we are registered under GST. */
function withGst(paise: number) {
  if (!getSupplier().registered) return paise;
  return paise + Math.round((paise * GST_RATE_BPS) / 10_000);
}

async function audit(actor: BillingActor | null, action: string, summary: string, metadata: Record<string, unknown> = {}) {
  try {
    await appendAuditEntry({
      startupId: null,
      actor: actor ? `${actor.name} (${actor.role})` : "Razorpay webhook",
      action,
      resourceType: "billing",
      resourceId: actor?.orgId ?? String(metadata.orgId ?? "billing"),
      summary,
      metadata,
      silentRealtime: true,
    });
  } catch (err) {
    logger.warn("Billing audit entry failed", { action, error: err instanceof Error ? err.message : String(err) });
  }
}

// ---------------------------------------------------------------------------
// State

export interface BillingState {
  org: BillingOrg;
  subs: SubRow[];
  /** The subscription currently giving the org access (paid or trial), if any. */
  current: SubRow | null;
  /** A paid subscription authorised to start later (scheduled downgrade, renewal or trial conversion). */
  scheduled: SubRow | null;
  /** A halted subscription that needs a new payment method. */
  halted: SubRow | null;
  /** End of the workspace's automatic free trial (full access, no card), or null if unknown. */
  trialEndsAt: Date | null;
}

function isLiveTrial(s: SubRow, now: Date) {
  return s.status === "trialing" && Boolean(s.trialEndsAt && s.trialEndsAt > now);
}

function isScheduled(s: SubRow, now: Date) {
  return s.status === "authenticated" && Boolean(s.startAt && s.startAt > now);
}

export function deriveState(org: BillingOrg, subs: SubRow[], now = new Date(), orgCreatedAt: Date | null = null): BillingState {
  const paid = subs.find((s) => LIVE_PAID.includes(s.status) && !isScheduled(s, now)) ?? null;
  const scheduled = subs.find((s) => isScheduled(s, now)) ?? null;
  const halted = paid ? null : (subs.find((s) => s.status === "halted") ?? null);
  // A trial ends early once the paid subscription that converts it has started billing.
  const superseded = (t: SubRow) => subs.some((s) => s.replacesSubId === t.id && s.currentStart !== null);
  const trial = paid || halted ? null : (subs.find((s) => isLiveTrial(s, now) && !superseded(s)) ?? null);
  return { org, subs, current: paid ?? trial, scheduled, halted, trialEndsAt: orgCreatedAt ? trialEndFor(orgCreatedAt) : null };
}

export async function loadState(orgId: string, d?: Executor): Promise<BillingState> {
  const conn = d ?? (await db());
  const org = await ensureOrg(conn, orgId);
  const subs = await listSubs(conn, orgId);
  return deriveState(org, subs, new Date(), await orgCreatedAt(orgId));
}

/** When the organisation was created; its automatic trial runs from then (or from launch day). */
export async function orgCreatedAt(orgId: string): Promise<Date | null> {
  const d = await getDb();
  const [firm] = await d.select({ createdAt: schema.firms.createdAt }).from(schema.firms).where(eq(schema.firms.id, orgId)).limit(1);
  return firm?.createdAt ?? null;
}

// ---------------------------------------------------------------------------
// Billing profile

export interface ProfileInput {
  legalName: string;
  billingEmail: string;
  gstin?: string | null;
  stateCode: string;
  address?: string;
}

export async function saveProfile(actor: BillingActor, input: ProfileInput) {
  const legalName = input.legalName.trim();
  const billingEmail = input.billingEmail.trim().toLowerCase();
  const address = (input.address ?? "").trim();
  if (legalName.length < 2 || legalName.length > 200) throw new BillingError("Enter the legal name to print on invoices.", 422, "invalid_profile");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(billingEmail) || billingEmail.length > 254) {
    throw new BillingError("Enter a valid billing email.", 422, "invalid_profile");
  }
  if (address.length > 500) throw new BillingError("The address is too long.", 422, "invalid_profile");
  let gstin: string | null = null;
  let stateCode = input.stateCode;
  if (input.gstin && input.gstin.trim()) {
    const v = validateGstin(input.gstin);
    if (!v.ok) throw new BillingError(v.error, 422, "invalid_gstin");
    gstin = v.gstin;
    // Place of supply for a registered buyer is the state in its GSTIN.
    stateCode = v.stateCode;
  }
  if (!isStateCode(stateCode)) throw new BillingError("Choose the state for place of supply.", 422, "invalid_profile");
  const conn = await db();
  await ensureOrg(conn, actor.orgId);
  await updateOrgProfile(conn, actor.orgId, { legalName, billingEmail, gstin, stateCode, address });
  await audit(actor, "billing.profile_updated", "Updated billing details", { gstinProvided: Boolean(gstin), stateCode });
  return getOrg(conn, actor.orgId);
}

function profileComplete(org: BillingOrg) {
  return Boolean(org.legalName && org.billingEmail && org.stateCode);
}

// ---------------------------------------------------------------------------
// Trials

/**
 * Trials start automatically when a workspace is created (see catalog.trialEndsAt),
 * so there is nothing to start by hand. Kept so older clients get a clear answer.
 */
export async function startTrial(_actor: BillingActor, _planCode: PlanCode, _companies?: number): Promise<never> {
  void _actor;
  void _planCode;
  void _companies;
  throw new BillingError("Every new workspace already gets a free trial with full access. Choose a plan to continue after it.", 409, "trial_automatic");
}

// ---------------------------------------------------------------------------
// Checkout and plan changes

export type ChangePreview = {
  kind: "new" | "upgrade" | "downgrade" | "renewal";
  planCode: PlanCode;
  companies: number;
  /** Charged per billing period, GST included. */
  recurringPaise: number;
  /** Charged today (0 when the subscription starts later). */
  dueTodayPaise: number;
  /** Refunded today for the unused part of the current plan (upgrades only). */
  creditPaise: number;
  startsAt: string | null;
};

function planChange(state: BillingState, planCode: PlanCode, companies: number, now = new Date()) {
  if (planCode === "free" || planCode === "trial") throw new BillingError("Choose a paid plan.", 400, "invalid_plan");
  const cur = state.current;
  if (state.scheduled) {
    throw new BillingError("A plan change is already scheduled. Cancel it before choosing another plan.", 409, "change_scheduled");
  }
  if (cur && cur.status !== "trialing") {
    if (cur.status === "past_due") {
      throw new BillingError("Your last payment failed. Update your payment method before changing plans.", 409, "past_due");
    }
    const same = cur.planCode === planCode && cur.companies === companies;
    if (same && !cur.cancelAtPeriodEnd) throw new BillingError("You're already on this plan.", 409, "same_plan");
    if (same || cur.cancelAtPeriodEnd) {
      // Plan ends at period end; schedule the chosen plan to start then.
      return { kind: "renewal" as const, startAt: cur.currentEnd, replaces: cur };
    }
    const up = annualValuePaise(planCode, companies) > annualValuePaise(cur.planCode, cur.companies);
    return up
      ? { kind: "upgrade" as const, startAt: null, replaces: cur }
      : { kind: "downgrade" as const, startAt: cur.currentEnd, replaces: cur };
  }
  if (cur?.status === "trialing" && cur.trialEndsAt && cur.trialEndsAt.getTime() - now.getTime() > 10 * 60_000) {
    // Don't charge during the trial: the subscription starts when the trial ends.
    return { kind: "new" as const, startAt: cur.trialEndsAt, replaces: cur };
  }
  if (!cur && !state.halted && state.trialEndsAt && state.trialEndsAt.getTime() - now.getTime() > 10 * 60_000) {
    // Automatic trial: authorise the payment method now, first charge when the trial ends.
    return { kind: "new" as const, startAt: state.trialEndsAt, replaces: null };
  }
  return { kind: "new" as const, startAt: null, replaces: cur ?? state.halted };
}

export async function previewChange(orgId: string, planCode: PlanCode, companiesIn?: number): Promise<ChangePreview> {
  const companies = normalizeCompanyCount(planCode, companiesIn);
  const state = await loadState(orgId);
  const change = planChange(state, planCode, companies);
  const recurring = withGst(periodPricePaise(planCode, companies));
  let credit = 0;
  if (change.kind === "upgrade" && change.replaces) credit = estimateCredit(change.replaces);
  const startsLater = Boolean(change.startAt && change.startAt > new Date());
  return {
    kind: change.kind,
    planCode,
    companies,
    recurringPaise: recurring,
    dueTodayPaise: startsLater ? 0 : recurring,
    creditPaise: credit,
    startsAt: startsLater ? change.startAt!.toISOString() : null,
  };
}

function estimateCredit(old: SubRow, at = new Date()) {
  if (!old.lastPaymentPaise || !old.currentStart || !old.currentEnd) return 0;
  return unusedValuePaise(old.lastPaymentPaise, old.currentStart, old.currentEnd, at);
}

async function ensureGatewayPlan(conn: Executor, planCode: PlanCode, companies: number): Promise<string> {
  const plan = getPlan(planCode);
  const { unitPaise } = gatewayPricing(planCode, companies);
  const amount = withGst(unitPaise);
  // One Razorpay plan per price point. Plans are immutable in Razorpay, so a price
  // change in the catalogue simply creates a new one on the next checkout.
  const key = `${planCode}:${plan.period}:${amount}`;
  const cached = await getGatewayPlan(conn, key);
  if (cached) return cached;
  // Look for a plan created earlier (e.g. by another server) before creating one.
  for (let skip = 0; skip < 1000; skip += 100) {
    const page = await razorpay.listPlans(skip);
    const hit = page.items.find((p) => notesOf(p).sutra_key === key);
    if (hit) return saveGatewayPlan(conn, key, hit.id);
    if (page.items.length < 100) break;
  }
  const created = await razorpay.createPlan({
    period: plan.period,
    amountPaise: amount,
    key,
    name: plan.perCompany ? `${SITE.name} ${plan.name}, ${companies} clients` : `${SITE.name} ${plan.name}`,
    description: `${plan.name} plan${plan.perCompany ? ` for ${companies} client companies` : ""}, billed ${plan.period}${getSupplier().registered ? ", 18% GST included" : ""}`,
  });
  return saveGatewayPlan(conn, key, created.id);
}

export interface CheckoutSession {
  keyId: string;
  subscriptionId: string;
  kind: ChangePreview["kind"];
  startsAt: string | null;
  recurringPaise: number;
  planName: string;
  description: string;
  prefill: { name: string; email: string };
}

export async function startCheckout(actor: BillingActor, planCode: PlanCode, companiesIn?: number): Promise<CheckoutSession> {
  const { keyId } = requireRazorpayCredentials();
  const conn = await db();
  // Razorpay bills in rupees with Indian GST. Organisations outside India wait for the international provider
  // (Paddle or Stripe), so nobody is charged in the wrong currency or without their own sales tax.
  const [org] = await conn.select({ country: schema.firms.country }).from(schema.firms).where(eq(schema.firms.id, actor.orgId)).limit(1);
  if (org && org.country !== "IN") {
    throw new BillingError("Paid plans outside India open soon. Your trial keeps working until then; write to us to be told first.", 409, "region_unavailable");
  }
  const companies = normalizeCompanyCount(planCode, companiesIn);
  const state = await loadState(actor.orgId, conn);
  if (!profileComplete(state.org)) {
    throw new BillingError("Add your billing details first, so we can issue a GST invoice.", 422, "profile_incomplete");
  }
  const change = planChange(state, planCode, companies);

  // Abandon earlier checkouts that were never paid, so only one can complete.
  for (const s of state.subs.filter((x) => x.status === "created")) {
    await patchSub(conn, s.id, { status: "abandoned", endedAt: new Date() });
    if (s.rzpSubscriptionId) razorpay.cancelSubscription(s.rzpSubscriptionId, false).catch(() => {});
  }

  const planId = await ensureGatewayPlan(conn, planCode, companies);
  const { quantity } = gatewayPricing(planCode, companies);
  const id = newId("bsub");
  const startAt = change.startAt && change.startAt > new Date() ? change.startAt : null;
  const plan = getPlan(planCode);
  const rzpSub = await razorpay.createSubscription({
    planId,
    quantity,
    // Long-running: 10 years of cycles. Customers cancel from the billing page.
    totalCount: plan.period === "monthly" ? 120 : 10,
    startAt: startAt ? Math.floor(startAt.getTime() / 1000) : undefined,
    notifyEmail: state.org.billingEmail,
    notes: { org_id: actor.orgId, sub_ref: id, plan_code: planCode, companies: String(companies), kind: change.kind },
  });
  await insertSub(conn, {
    id,
    orgId: actor.orgId,
    planCode,
    companies,
    quantity,
    status: "created",
    changeKind: change.kind,
    replacesSubId: change.replaces?.id ?? null,
    rzpSubscriptionId: rzpSub.id,
    rzpPlanId: planId,
    shortUrl: rzpSub.short_url ?? null,
    startAt,
    createdBy: actor.userId,
  });
  await audit(actor, "billing.checkout_started", `Started checkout for ${plan.name}`, {
    planCode,
    companies,
    kind: change.kind,
    rzpSubscriptionId: rzpSub.id,
  });
  return {
    keyId,
    subscriptionId: rzpSub.id,
    kind: change.kind,
    startsAt: startAt?.toISOString() ?? null,
    recurringPaise: withGst(periodPricePaise(planCode, companies)),
    planName: plan.name,
    description: plan.perCompany ? `${plan.name} plan · ${companies} client ${companies === 1 ? "company" : "companies"}` : `${plan.name} plan`,
    prefill: { name: state.org.legalName, email: state.org.billingEmail },
  };
}

/** Called by the browser after Razorpay Checkout succeeds. The webhook does the same work; both are idempotent. */
export async function confirmCheckout(
  actor: BillingActor,
  input: { paymentId: string; subscriptionId: string; signature: string },
) {
  const { keySecret } = requireRazorpayCredentials();
  if (!verifyCheckoutSignature(input.paymentId, input.subscriptionId, input.signature, keySecret)) {
    throw new BillingError("We couldn't verify this payment. If you were charged, it will be confirmed automatically shortly.", 400, "bad_signature");
  }
  const conn = await db();
  const row = await getSubByGatewayId(conn, input.subscriptionId);
  if (!row || row.orgId !== actor.orgId) throw new BillingError("Subscription not found.", 404, "not_found");
  const entity = await razorpay.fetchSubscription(input.subscriptionId);
  let payment: RzpPayment | null = null;
  try {
    payment = await razorpay.fetchPayment(input.paymentId);
  } catch {
    /* the webhook will record the invoice */
  }
  const settle = await applyGatewayUpdate(conn, row.id, entity, Math.floor(Date.now() / 1000), payment);
  if (settle) await settlePlanChange(conn, row.id);
  await audit(actor, "billing.checkout_confirmed", `Payment authorised for ${getPlan(row.planCode).name}`, {
    rzpSubscriptionId: input.subscriptionId,
    status: entity.status,
  });
  return loadState(actor.orgId, conn);
}

const STATUS_MAP: Record<RzpSubscription["status"], SubStatus> = {
  created: "created",
  authenticated: "authenticated",
  active: "active",
  pending: "past_due",
  halted: "halted",
  paused: "halted",
  cancelled: "cancelled",
  completed: "completed",
  expired: "expired",
};

/**
 * Applies a Razorpay subscription snapshot (and optional payment) to our row in one
 * transaction. Returns true when a plan change now needs settling.
 */
export async function applyGatewayUpdate(
  conn: Db,
  subId: string,
  entity: RzpSubscription,
  eventAt: number,
  payment: RzpPayment | null,
  opts: { charged?: boolean } = {},
): Promise<boolean> {
  return withTx(conn, async (tx) => {
    const row = (await getSubByGatewayId(tx, entity.id, true)) ?? (await getSub(tx, subId));
    if (!row) return false;
    if (payment && opts.charged && payment.status === "captured") {
      await recordInvoice(tx, row, entity, payment);
    }
    // Webhooks can arrive out of order: never let an older snapshot overwrite a newer one.
    if (eventAt < row.lastEventAt) return false;
    const status = STATUS_MAP[entity.status] ?? row.status;
    const ended = ["cancelled", "completed", "expired"].includes(status);
    await patchSub(tx, row.id, {
      status: row.status === "abandoned" && status === "created" ? "abandoned" : status,
      rzpCustomerId: entity.customer_id ?? row.rzpCustomerId,
      shortUrl: entity.short_url ?? row.shortUrl,
      currentStart: fromUnix(entity.current_start) ?? row.currentStart,
      currentEnd: fromUnix(entity.current_end) ?? row.currentEnd,
      pastDueSince: status === "past_due" ? (row.pastDueSince ?? new Date(eventAt * 1000)) : status === "active" ? null : row.pastDueSince,
      endedAt: ended ? (fromUnix(entity.ended_at) ?? new Date(eventAt * 1000)) : null,
      lastEventAt: eventAt,
    });
    return Boolean(row.replacesSubId) && !row.settled && (status === "active" || status === "authenticated");
  });
}

async function recordInvoice(tx: Executor, row: SubRow, entity: RzpSubscription, payment: RzpPayment) {
  if (payment.amount <= 0) return;
  if (await getDocumentByPayment(tx, payment.id)) return;
  const org = (await getOrg(tx, row.orgId)) ?? (await ensureOrg(tx, row.orgId));
  const supplier = getSupplier();
  const placeOfSupply = org.stateCode ?? supplier.stateCode!;
  const tax = taxFromInclusive(payment.amount, supplier.stateCode!, placeOfSupply, supplier.registered);
  const issuedAt = new Date(payment.created_at * 1000);
  const fy = financialYear(issuedAt);
  const seq = await nextSequence(tx, `invoice:${fy}`);
  const plan = getPlan(row.planCode);
  const periodStart = fromUnix(entity.current_start);
  const periodEnd = fromUnix(entity.current_end);
  await insertDocument(tx, {
    id: newId("bdoc"),
    orgId: row.orgId,
    kind: "invoice",
    number: formatDocumentNumber(supplier.invoicePrefix, fy, seq),
    fy,
    subscriptionId: row.id,
    relatedDocumentId: null,
    rzpPaymentId: payment.id,
    rzpRefundId: null,
    planCode: row.planCode,
    companies: row.companies,
    description: plan.perCompany
      ? `${SITE.name} ${plan.name} plan, ${row.companies} client ${row.companies === 1 ? "company" : "companies"}, ${plan.period} subscription`
      : `${SITE.name} ${plan.name} plan, ${plan.period} subscription`,
    periodStart,
    periodEnd,
    taxablePaise: tax.taxablePaise,
    cgstPaise: tax.cgstPaise,
    sgstPaise: tax.sgstPaise,
    igstPaise: tax.igstPaise,
    totalPaise: tax.totalPaise,
    placeOfSupply,
    customer: { name: org.legalName, gstin: org.gstin, stateCode: org.stateCode, address: org.address, email: org.billingEmail },
    supplier: { name: supplier.name, gstin: supplier.gstin, stateCode: supplier.stateCode, address: supplier.address, sac: supplier.sac, registered: supplier.registered },
    status: "paid",
    issuedAt,
  });
  await patchSub(tx, row.id, { lastPaymentId: payment.id, lastPaymentPaise: payment.amount });
}

/**
 * Finishes a plan change once the new subscription is authorised. Runs at most once
 * per subscription, so a refund can never be issued twice.
 */
export async function settlePlanChange(conn: Db, newSubId: string) {
  const next = await getSub(conn, newSubId);
  if (!next?.replacesSubId) return;
  if (!(await claimSettlement(conn, newSubId))) return;
  const old = await getSub(conn, next.replacesSubId);
  if (!old) return;
  try {
    if (old.status === "trialing") {
      // Trial access continues until the paid subscription starts billing (see deriveState).
      return;
    }
    if (next.changeKind === "downgrade" || next.changeKind === "renewal") {
      if (old.rzpSubscriptionId && !old.cancelAtPeriodEnd && LIVE_PAID.includes(old.status)) {
        await razorpay.cancelSubscription(old.rzpSubscriptionId, true);
        await patchSub(conn, old.id, { cancelAtPeriodEnd: true });
      }
      return;
    }
    // Upgrade or replacement of a halted subscription: end the old one now.
    if (old.rzpSubscriptionId && !["cancelled", "completed", "expired"].includes(old.status)) {
      try {
        await razorpay.cancelSubscription(old.rzpSubscriptionId, false);
      } catch (err) {
        if (!(err instanceof RazorpayError && err.status === 400)) throw err; // 400: already cancelled
      }
    }
    await patchSub(conn, old.id, { status: "cancelled", endedAt: new Date() });
    if (next.changeKind === "upgrade" && old.status !== "halted") await refundUnused(conn, old, next);
  } catch (err) {
    // Cancelling is safe to retry; let the next webhook or confirmation try again.
    await patchSub(conn, newSubId, { settled: false });
    logger.error("Billing plan change settlement failed", { newSubId, error: err instanceof Error ? err.message : String(err) });
    throw err;
  }
}

async function refundUnused(conn: Db, old: SubRow, next: SubRow) {
  const credit = estimateCredit(old);
  if (credit < 100 || !old.lastPaymentId) return;
  const original = await getDocumentByPayment(conn, old.lastPaymentId);
  const supplier = getSupplier();
  const org = (await getOrg(conn, old.orgId))!;
  const placeOfSupply = original?.placeOfSupply ?? org.stateCode ?? supplier.stateCode!;
  // A credit note follows the tax treatment of the invoice it reverses.
  const tax = taxFromInclusive(credit, supplier.stateCode!, placeOfSupply, original ? original.supplier.registered : supplier.registered);
  const docId = newId("bdoc");
  const now = new Date();
  let created = false;
  await withTx(conn, async (tx) => {
    const fy = financialYear(now);
    const seq = await nextSequence(tx, `credit_note:${fy}`);
    try {
      await insertDocument(tx, {
        id: docId,
        orgId: old.orgId,
        kind: "credit_note",
        number: formatDocumentNumber(supplier.creditNotePrefix, fy, seq),
        fy,
        subscriptionId: old.id,
        relatedDocumentId: original?.id ?? null,
        rzpPaymentId: old.lastPaymentId,
        rzpRefundId: null,
        planCode: old.planCode,
        companies: old.companies,
        description: `Unused ${getPlan(old.planCode).name} plan time refunded on upgrade to ${getPlan(next.planCode).name}`,
        periodStart: now,
        periodEnd: old.currentEnd,
        taxablePaise: tax.taxablePaise,
        cgstPaise: tax.cgstPaise,
        sgstPaise: tax.sgstPaise,
        igstPaise: tax.igstPaise,
        totalPaise: tax.totalPaise,
        placeOfSupply,
        customer: original?.customer ?? { name: org.legalName, gstin: org.gstin, stateCode: org.stateCode, address: org.address, email: org.billingEmail },
        supplier: { name: supplier.name, gstin: supplier.gstin, stateCode: supplier.stateCode, address: supplier.address, sac: supplier.sac, registered: supplier.registered },
        status: "refund_pending",
        issuedAt: now,
      });
      created = true;
    } catch (err) {
      // Unique index on (subscription_id) for credit notes: already refunded.
      if (!String(err instanceof Error ? err.message : err).includes("duplicate")) throw err;
    }
  });
  if (!created) return;
  try {
    const refund = await razorpay.refundPayment(old.lastPaymentId, credit, docId, { org_id: old.orgId, credit_note: docId });
    await updateDocumentRefund(conn, docId, refund.status === "processed" ? "refunded" : "refund_pending", refund.id);
  } catch (err) {
    await updateDocumentRefund(conn, docId, "refund_failed", null);
    logger.error("Billing upgrade refund failed; needs manual refund", {
      creditNote: docId,
      paymentId: old.lastPaymentId,
      amountPaise: credit,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

// ---------------------------------------------------------------------------
// Cancellation

export async function cancelPlan(actor: BillingActor) {
  const conn = await db();
  const state = await loadState(actor.orgId, conn);
  if (state.scheduled?.rzpSubscriptionId) {
    await razorpay.cancelSubscription(state.scheduled.rzpSubscriptionId, false);
    await patchSub(conn, state.scheduled.id, { status: "cancelled", endedAt: new Date() });
  }
  const cur = state.current ?? state.halted;
  if (!cur) {
    if (state.scheduled) {
      await audit(actor, "billing.cancelled", "Cancelled the scheduled plan");
      return loadState(actor.orgId, conn);
    }
    throw new BillingError("You're on the Free plan; there's nothing to cancel.", 400, "nothing_to_cancel");
  }
  if (cur.status === "trialing") {
    await patchSub(conn, cur.id, { status: "cancelled", endedAt: new Date() });
  } else if (cur.rzpSubscriptionId) {
    // Paid plans run to the end of the period already paid for; failed ones stop now.
    const immediately = cur.status === "past_due" || cur.status === "halted";
    if (!cur.cancelAtPeriodEnd || immediately) {
      await razorpay.cancelSubscription(cur.rzpSubscriptionId, !immediately);
    }
    await patchSub(conn, cur.id, immediately ? { status: "cancelled", endedAt: new Date() } : { cancelAtPeriodEnd: true });
  }
  await audit(actor, "billing.cancelled", `Cancelled the ${getPlan(cur.planCode).name} plan`, { status: cur.status });
  return loadState(actor.orgId, conn);
}

/** Cancels a scheduled change (a downgrade or renewal that hasn't started yet). */
export async function cancelScheduledChange(actor: BillingActor) {
  const conn = await db();
  const state = await loadState(actor.orgId, conn);
  const s = state.scheduled;
  if (!s) throw new BillingError("There's no scheduled change.", 404, "not_found");
  if (s.rzpSubscriptionId) await razorpay.cancelSubscription(s.rzpSubscriptionId, false);
  await patchSub(conn, s.id, { status: "cancelled", endedAt: new Date() });
  await audit(actor, "billing.change_cancelled", `Cancelled the scheduled switch to ${getPlan(s.planCode).name}`);
  return loadState(actor.orgId, conn);
}

// ---------------------------------------------------------------------------
// Webhooks

export type WebhookResult = { status: number; body: Record<string, unknown> };

interface WebhookPayload {
  event?: string;
  created_at?: number;
  payload?: {
    subscription?: { entity?: RzpSubscription };
    payment?: { entity?: RzpPayment };
    refund?: { entity?: { id: string; status: string; payment_id: string } };
  };
}

export async function handleWebhook(rawBody: string, signature: string | null, eventIdHeader: string | null): Promise<WebhookResult> {
  if (!verifyWebhookSignature(rawBody, signature, process.env.RAZORPAY_WEBHOOK_SECRET?.trim())) {
    return { status: 401, body: { ok: false, error: "Invalid signature" } };
  }
  let event: WebhookPayload;
  try {
    event = JSON.parse(rawBody) as WebhookPayload;
  } catch {
    return { status: 400, body: { ok: false, error: "Invalid JSON" } };
  }
  const type = String(event.event ?? "unknown");
  // Razorpay retries with the same X-Razorpay-Event-Id; fall back to a body hash.
  const eventId = eventIdHeader?.trim() || `sha256:${crypto.createHash("sha256").update(rawBody).digest("hex")}`;
  const conn = await db();
  const sub = event.payload?.subscription?.entity;
  const payment = event.payload?.payment?.entity ?? null;
  const refund = event.payload?.refund?.entity;

  let settleId: string | null = null;
  const outcome = await withTx(conn, async (tx) => {
    if (!(await claimWebhookEvent(tx, eventId, type, sub?.id ?? null))) return "duplicate";
    if (type.startsWith("refund.") && refund) {
      const doc = await getDocumentByRefund(tx, refund.id);
      if (!doc) return "ignored";
      await updateDocumentRefund(tx, doc.id, type === "refund.processed" ? "refunded" : type === "refund.failed" ? "refund_failed" : doc.status, refund.id);
      return "processed";
    }
    // One-time payments for a company's prepaid signing balance (no subscription involved).
    if ((type === "payment.captured" || type === "order.paid") && isTopupPayment(payment)) return "topup";
    if (!type.startsWith("subscription.") || !sub) return "ignored";
    const row = await getSubByGatewayId(tx, sub.id);
    if (!row) return "unknown_subscription";
    return "processed:" + row.id;
  });
  if (outcome === "duplicate") return { status: 200, body: { ok: true, duplicate: true } };
  if (outcome === "topup") {
    try {
      const result = await creditFromPayment(payment!);
      await setWebhookOutcome(conn, eventId, `topup:${result}`);
      return { status: 200, body: { ok: true } };
    } catch (err) {
      await withTx(conn, async (tx) => {
        await tx.execute(sql`DELETE FROM "billing_webhook_log" WHERE "event_id" = ${eventId}`);
      });
      logger.error("Signing top-up webhook failed", { type, eventId, error: err instanceof Error ? err.message : String(err) });
      return { status: 500, body: { ok: false, error: "Processing failed; will retry" } };
    }
  }
  if (outcome.startsWith("processed:")) {
    const rowId = outcome.slice("processed:".length);
    const charged = type === "subscription.charged" || (type === "subscription.activated" && Boolean(payment));
    try {
      const needsSettle = await applyGatewayUpdate(conn, rowId, sub!, Number(event.created_at ?? Math.floor(Date.now() / 1000)), payment, { charged });
      if (needsSettle) settleId = rowId;
      if (settleId) await settlePlanChange(conn, settleId);
    } catch (err) {
      // Release the event id so Razorpay's retry is processed again.
      await withTx(conn, async (tx) => {
        await tx.execute(sql`DELETE FROM "billing_webhook_log" WHERE "event_id" = ${eventId}`);
      });
      logger.error("Billing webhook processing failed", { type, eventId, error: err instanceof Error ? err.message : String(err) });
      return { status: 500, body: { ok: false, error: "Processing failed; will retry" } };
    }
    await setWebhookOutcome(conn, eventId, "processed");
    if (["subscription.halted", "subscription.pending", "subscription.cancelled"].includes(type)) {
      const row = await getSub(conn, rowId);
      await audit(null, `billing.${type.replace("subscription.", "")}`, `Razorpay reported ${type} for ${getPlan(row!.planCode).name}`, {
        orgId: row!.orgId,
        rzpSubscriptionId: sub!.id,
      });
    }
    return { status: 200, body: { ok: true } };
  }
  await setWebhookOutcome(conn, eventId, outcome);
  return { status: 200, body: { ok: true, outcome } };
}

// ---------------------------------------------------------------------------
// Documents

export async function listOrgDocuments(orgId: string): Promise<BillingDocument[]> {
  return listDocuments(await db(), orgId);
}

export { getDocument } from "./store";
export { db as billingDb };

// ---------------------------------------------------------------------------
// Overview for the billing page

export interface SubView {
  id: string;
  planCode: PlanCode;
  planName: string;
  companies: number;
  status: SubStatus;
  changeKind: string;
  recurringPaise: number;
  trialEndsAt: string | null;
  startAt: string | null;
  currentStart: string | null;
  currentEnd: string | null;
  cancelAtPeriodEnd: boolean;
  pastDueSince: string | null;
  /** Razorpay-hosted page where the customer can retry payment or change card. */
  paymentUrl: string | null;
}

export function toSubView(s: SubRow | null): SubView | null {
  if (!s) return null;
  return {
    id: s.id,
    planCode: s.planCode,
    planName: getPlan(s.planCode).name,
    companies: s.companies,
    status: s.status,
    changeKind: s.changeKind,
    recurringPaise: withGst(periodPricePaise(s.planCode, s.companies)),
    trialEndsAt: s.trialEndsAt?.toISOString() ?? null,
    startAt: s.startAt?.toISOString() ?? null,
    currentStart: s.currentStart?.toISOString() ?? null,
    currentEnd: s.currentEnd?.toISOString() ?? null,
    cancelAtPeriodEnd: s.cancelAtPeriodEnd,
    pastDueSince: s.pastDueSince?.toISOString() ?? null,
    paymentUrl: s.status === "past_due" || s.status === "halted" ? s.shortUrl : null,
  };
}

export interface DocumentView {
  id: string;
  kind: "invoice" | "credit_note";
  number: string;
  description: string;
  totalPaise: number;
  status: string;
  issuedAt: string;
}

export function toDocumentView(d: BillingDocument): DocumentView {
  return {
    id: d.id,
    kind: d.kind,
    number: d.number,
    description: d.description,
    totalPaise: d.totalPaise,
    status: d.status,
    issuedAt: d.issuedAt.toISOString(),
  };
}
