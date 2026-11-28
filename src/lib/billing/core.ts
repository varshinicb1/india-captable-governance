import crypto from "node:crypto";
import { sql } from "drizzle-orm";

export const COMPANY_LEGAL_NAME = "ML Dynamic Solutions Private Limited";
export const COMPANY_SHORT_NAME = "ML Dynamic Solutions";
export const INDIA_GST_RATE = 0.18;

export const BILLING_NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, private",
  Pragma: "no-cache",
  "X-Content-Type-Options": "nosniff",
} as const;

const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

/** Validates optional 15-character Indian GSTIN format. Returns normalized GSTIN or throws Error. */
export function normalizeAndValidateGstin(raw?: string | null): string | null {
  if (!raw || !raw.trim()) return null;
  const cleaned = raw.trim().toUpperCase();
  if (!GSTIN_REGEX.test(cleaned)) {
    throw new Error("Invalid GSTIN format. Expected 15-character Indian GSTIN (e.g. 29ABCDE1234F1Z5).");
  }
  return cleaned;
}

const rateBuckets = new Map<string, number[]>();

/**
 * Enforces CSRF Origin/Sec-Fetch-Site validation and sliding-window per-IP rate limiting
 * on state-changing billing endpoints (/api/billing/checkout, /api/billing/manage).
 */
export function enforceBillingMutationGuard(req: Request): { ok: true } | { ok: false; status: number; error: string } {
  // 1. CSRF check: block cross-site browser mutations
  const fetchSite = req.headers.get("sec-fetch-site")?.toLowerCase();
  if (fetchSite && fetchSite !== "same-origin" && fetchSite !== "same-site" && fetchSite !== "none") {
    return { ok: false, status: 403, error: "Cross-origin billing mutation blocked (CSRF protection)." };
  }
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (origin && host) {
    try {
      const originHost = new URL(origin).host.toLowerCase();
      if (originHost !== host.toLowerCase()) {
        return { ok: false, status: 403, error: "Origin mismatch blocked (CSRF protection)." };
      }
    } catch {
      return { ok: false, status: 403, error: "Malformed Origin header." };
    }
  }

  // 2. Per-IP sliding-window rate limit (20 billing mutations / 60s)
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip")?.trim() ||
    "local";
  const now = Date.now();
  const windowMs = 60_000;
  const hits = (rateBuckets.get(ip) ?? []).filter((t) => now - t < windowMs);
  if (hits.length >= 20) {
    return { ok: false, status: 429, error: "Too many billing requests. Please wait a minute and retry." };
  }
  hits.push(now);
  rateBuckets.set(ip, hits);
  return { ok: true };
}

export type PlanId = "starter" | "pro" | "enterprise";
export type BillingInterval = "month" | "year";
export type BillingCurrency = "INR" | "USD";
export type BillingGateway = "stripe" | "razorpay" | "sandbox";

export interface PlanDefinition {
  id: PlanId;
  name: string;
  tagline: string;
  badge?: string;
  monthlyUsd: number;
  annualMonthlyUsd: number;
  monthlyInr: number;
  annualMonthlyInr: number;
  perSeat?: boolean;
  ctaLabel: string;
  features: string[];
  entitlements: Record<string, number | boolean | string>;
}

export interface SubscriptionRecord {
  accountId: string;
  accountEmail: string;
  planId: PlanId;
  interval: BillingInterval;
  currency: BillingCurrency;
  gateway: BillingGateway;
  status: "active" | "trialing" | "past_due" | "canceled";
  seats: number;
  customerGstin: string | null;
  currentPeriodEnd: string;
  cancelAtPeriodEnd: boolean;
  updatedAt: string;
}

export interface InvoiceRecord {
  id: string;
  invoiceNumber: string;
  accountId: string;
  planId: PlanId;
  interval: BillingInterval;
  subtotal: number;
  taxAmount: number;
  total: number;
  currency: BillingCurrency;
  status: "paid" | "open";
  gateway: BillingGateway;
  customerGstin: string | null;
  issuedAt: string;
}

export interface SqlExecutor {
  execute: (query: ReturnType<typeof sql>) => Promise<unknown>;
}

function rowsOf(result: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(result)) return result as Array<Record<string, unknown>>;
  if (result && typeof result === "object" && "rows" in result && Array.isArray((result as { rows: unknown }).rows)) {
    return (result as { rows: Array<Record<string, unknown>> }).rows;
  }
  return [];
}

export function isStripeConfigured(): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY?.trim());
}

export function isRazorpayConfigured(): boolean {
  return Boolean(process.env.RAZORPAY_KEY_ID?.trim() && process.env.RAZORPAY_KEY_SECRET?.trim());
}

export async function ensureBillingTables(db: SqlExecutor): Promise<void> {
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "billing_subscriptions" (
      "account_id" text PRIMARY KEY,
      "account_email" text NOT NULL DEFAULT '',
      "plan_id" text NOT NULL DEFAULT 'starter',
      "interval" text NOT NULL DEFAULT 'year',
      "currency" text NOT NULL DEFAULT 'INR',
      "gateway" text NOT NULL DEFAULT 'sandbox',
      "status" text NOT NULL DEFAULT 'active',
      "seats" integer NOT NULL DEFAULT 1,
      "customer_gstin" text,
      "current_period_end" text NOT NULL,
      "cancel_at_period_end" boolean NOT NULL DEFAULT false,
      "external_customer_id" text,
      "external_subscription_id" text,
      "updated_at" text NOT NULL
    )
  `);
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "billing_invoices" (
      "id" text PRIMARY KEY,
      "invoice_number" text NOT NULL,
      "account_id" text NOT NULL,
      "plan_id" text NOT NULL,
      "interval" text NOT NULL,
      "subtotal" integer NOT NULL,
      "tax_amount" integer NOT NULL,
      "total" integer NOT NULL,
      "currency" text NOT NULL,
      "status" text NOT NULL DEFAULT 'paid',
      "gateway" text NOT NULL DEFAULT 'sandbox',
      "customer_gstin" text,
      "issued_at" text NOT NULL
    )
  `);
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "billing_webhook_events" (
      "event_id" text PRIMARY KEY,
      "gateway" text NOT NULL,
      "event_type" text NOT NULL,
      "processed_at" text NOT NULL
    )
  `);
}

export function computePriceBreakdown(
  plan: PlanDefinition,
  interval: BillingInterval,
  currency: BillingCurrency,
  seats = 1,
): { unitMonthly: number; subtotal: number; taxAmount: number; total: number; taxRate: number } {
  const safeSeats = Math.max(1, Math.min(500, Math.floor(seats)));
  const unitMonthly =
    currency === "INR"
      ? interval === "year"
        ? plan.annualMonthlyInr
        : plan.monthlyInr
      : interval === "year"
        ? plan.annualMonthlyUsd
        : plan.monthlyUsd;

  const months = interval === "year" ? 12 : 1;
  const seatMultiplier = plan.perSeat ? safeSeats : 1;
  const subtotal = Math.round(unitMonthly * months * seatMultiplier);
  const taxRate = currency === "INR" && subtotal > 0 ? INDIA_GST_RATE : 0;
  const taxAmount = Math.round(subtotal * taxRate);
  const total = subtotal + taxAmount;
  return { unitMonthly, subtotal, taxAmount, total, taxRate };
}

export async function getSubscriptionForAccount(
  db: SqlExecutor,
  accountId: string,
  accountEmail: string,
  defaultCurrency: BillingCurrency = "INR",
): Promise<SubscriptionRecord> {
  await ensureBillingTables(db);
  const res = await db.execute(sql`
    SELECT * FROM "billing_subscriptions" WHERE "account_id" = ${accountId} LIMIT 1
  `);
  const row = rowsOf(res)[0];
  if (!row) {
    const now = new Date();
    const periodEnd = new Date(now.getTime() + 30 * 86400_000).toISOString();
    return {
      accountId,
      accountEmail,
      planId: "starter",
      interval: "year",
      currency: defaultCurrency,
      gateway: "sandbox",
      status: "active",
      seats: 1,
      customerGstin: null,
      currentPeriodEnd: periodEnd,
      cancelAtPeriodEnd: false,
      updatedAt: now.toISOString(),
    };
  }
  return {
    accountId: String(row.account_id),
    accountEmail: String(row.account_email ?? accountEmail),
    planId: (row.plan_id as PlanId) ?? "starter",
    interval: (row.interval as BillingInterval) ?? "year",
    currency: (row.currency as BillingCurrency) ?? defaultCurrency,
    gateway: (row.gateway as BillingGateway) ?? "sandbox",
    status: (row.status as SubscriptionRecord["status"]) ?? "active",
    seats: Number(row.seats ?? 1),
    customerGstin: row.customer_gstin ? String(row.customer_gstin) : null,
    currentPeriodEnd: String(row.current_period_end),
    cancelAtPeriodEnd: Boolean(row.cancel_at_period_end),
    updatedAt: String(row.updated_at),
  };
}

export async function listInvoicesForAccount(
  db: SqlExecutor,
  accountId: string,
): Promise<InvoiceRecord[]> {
  await ensureBillingTables(db);
  const res = await db.execute(sql`
    SELECT * FROM "billing_invoices"
    WHERE "account_id" = ${accountId}
    ORDER BY "issued_at" DESC
    LIMIT 20
  `);
  return rowsOf(res).map((row) => ({
    id: String(row.id),
    invoiceNumber: String(row.invoice_number),
    accountId: String(row.account_id),
    planId: row.plan_id as PlanId,
    interval: row.interval as BillingInterval,
    subtotal: Number(row.subtotal ?? 0),
    taxAmount: Number(row.tax_amount ?? 0),
    total: Number(row.total ?? 0),
    currency: row.currency as BillingCurrency,
    status: (row.status as "paid" | "open") ?? "paid",
    gateway: (row.gateway as BillingGateway) ?? "sandbox",
    customerGstin: row.customer_gstin ? String(row.customer_gstin) : null,
    issuedAt: String(row.issued_at),
  }));
}

export async function activateSubscription(params: {
  db: SqlExecutor;
  accountId: string;
  accountEmail: string;
  plan: PlanDefinition;
  interval: BillingInterval;
  currency: BillingCurrency;
  gateway: BillingGateway;
  seats?: number;
  customerGstin?: string | null;
  externalCustomerId?: string | null;
  externalSubscriptionId?: string | null;
}): Promise<{ subscription: SubscriptionRecord; invoice: InvoiceRecord | null }> {
  await ensureBillingTables(params.db);
  const now = new Date();
  const days = params.interval === "year" ? 365 : 30;
  const periodEnd = new Date(now.getTime() + days * 86400_000).toISOString();
  const seats = Math.max(1, Math.min(500, Math.floor(params.seats ?? 1)));
  const cleanGstin = params.customerGstin?.trim().toUpperCase().slice(0, 15) || null;
  const nowIso = now.toISOString();

  await params.db.execute(sql`
    INSERT INTO "billing_subscriptions" (
      "account_id", "account_email", "plan_id", "interval", "currency", "gateway",
      "status", "seats", "customer_gstin", "current_period_end", "cancel_at_period_end",
      "external_customer_id", "external_subscription_id", "updated_at"
    ) VALUES (
      ${params.accountId}, ${params.accountEmail}, ${params.plan.id}, ${params.interval},
      ${params.currency}, ${params.gateway}, 'active', ${seats}, ${cleanGstin},
      ${periodEnd}, false, ${params.externalCustomerId ?? null},
      ${params.externalSubscriptionId ?? null}, ${nowIso}
    )
    ON CONFLICT ("account_id") DO UPDATE SET
      "account_email" = EXCLUDED."account_email",
      "plan_id" = EXCLUDED."plan_id",
      "interval" = EXCLUDED."interval",
      "currency" = EXCLUDED."currency",
      "gateway" = EXCLUDED."gateway",
      "status" = 'active',
      "seats" = EXCLUDED."seats",
      "customer_gstin" = EXCLUDED."customer_gstin",
      "current_period_end" = EXCLUDED."current_period_end",
      "cancel_at_period_end" = false,
      "external_customer_id" = COALESCE(EXCLUDED."external_customer_id", "billing_subscriptions"."external_customer_id"),
      "external_subscription_id" = COALESCE(EXCLUDED."external_subscription_id", "billing_subscriptions"."external_subscription_id"),
      "updated_at" = EXCLUDED."updated_at"
  `);

  const breakdown = computePriceBreakdown(params.plan, params.interval, params.currency, seats);
  let invoice: InvoiceRecord | null = null;

  if (breakdown.total > 0) {
    const id = `inv_${crypto.randomBytes(6).toString("hex")}`;
    const invoiceNumber = `MLDS-${now.getUTCFullYear()}-${crypto.randomInt(10000, 99999)}`;
    await params.db.execute(sql`
      INSERT INTO "billing_invoices" (
        "id", "invoice_number", "account_id", "plan_id", "interval",
        "subtotal", "tax_amount", "total", "currency", "status",
        "gateway", "customer_gstin", "issued_at"
      ) VALUES (
        ${id}, ${invoiceNumber}, ${params.accountId}, ${params.plan.id}, ${params.interval},
        ${breakdown.subtotal}, ${breakdown.taxAmount}, ${breakdown.total}, ${params.currency},
        'paid', ${params.gateway}, ${cleanGstin}, ${nowIso}
      )
    `);
    invoice = {
      id,
      invoiceNumber,
      accountId: params.accountId,
      planId: params.plan.id,
      interval: params.interval,
      subtotal: breakdown.subtotal,
      taxAmount: breakdown.taxAmount,
      total: breakdown.total,
      currency: params.currency,
      status: "paid",
      gateway: params.gateway,
      customerGstin: cleanGstin,
      issuedAt: nowIso,
    };
  }

  const subscription = await getSubscriptionForAccount(
    params.db,
    params.accountId,
    params.accountEmail,
    params.currency,
  );
  return { subscription, invoice };
}

export async function updateSubscriptionSettings(params: {
  db: SqlExecutor;
  accountId: string;
  accountEmail: string;
  cancelAtPeriodEnd?: boolean;
  customerGstin?: string | null;
  seats?: number;
}): Promise<SubscriptionRecord> {
  await ensureBillingTables(params.db);
  const current = await getSubscriptionForAccount(params.db, params.accountId, params.accountEmail);
  const nextCancel =
    typeof params.cancelAtPeriodEnd === "boolean"
      ? params.cancelAtPeriodEnd
      : current.cancelAtPeriodEnd;
  const nextGstin =
    params.customerGstin !== undefined
      ? params.customerGstin?.trim().toUpperCase().slice(0, 15) || null
      : current.customerGstin;
  const nextSeats =
    typeof params.seats === "number"
      ? Math.max(1, Math.min(500, Math.floor(params.seats)))
      : current.seats;
  const nowIso = new Date().toISOString();

  await params.db.execute(sql`
    INSERT INTO "billing_subscriptions" (
      "account_id", "account_email", "plan_id", "interval", "currency", "gateway",
      "status", "seats", "customer_gstin", "current_period_end", "cancel_at_period_end", "updated_at"
    ) VALUES (
      ${params.accountId}, ${params.accountEmail}, ${current.planId}, ${current.interval},
      ${current.currency}, ${current.gateway}, ${current.status}, ${nextSeats},
      ${nextGstin}, ${current.currentPeriodEnd}, ${nextCancel}, ${nowIso}
    )
    ON CONFLICT ("account_id") DO UPDATE SET
      "cancel_at_period_end" = ${nextCancel},
      "customer_gstin" = ${nextGstin},
      "seats" = ${nextSeats},
      "updated_at" = ${nowIso}
  `);

  return getSubscriptionForAccount(params.db, params.accountId, params.accountEmail, current.currency);
}

/** Real Stripe Checkout Session creation (active when STRIPE_SECRET_KEY is configured). */
export async function createStripeCheckoutSession(params: {
  productName: string;
  plan: PlanDefinition;
  interval: BillingInterval;
  currency: BillingCurrency;
  seats: number;
  accountId: string;
  accountEmail: string;
  successUrl: string;
  cancelUrl: string;
}): Promise<{ checkoutUrl: string; sessionId: string } | null> {
  const secretKey = process.env.STRIPE_SECRET_KEY?.trim();
  if (!secretKey) return null;

  const breakdown = computePriceBreakdown(params.plan, params.interval, params.currency, params.seats);
  const unitMinor = breakdown.total * 100;

  const body = new URLSearchParams({
    mode: "subscription",
    success_url: params.successUrl,
    cancel_url: params.cancelUrl,
    customer_email: params.accountEmail,
    "metadata[account_id]": params.accountId,
    "metadata[plan_id]": params.plan.id,
    "metadata[interval]": params.interval,
    "line_items[0][quantity]": "1",
    "line_items[0][price_data][currency]": params.currency.toLowerCase(),
    "line_items[0][price_data][unit_amount]": String(unitMinor),
    "line_items[0][price_data][recurring][interval]": params.interval,
    "line_items[0][price_data][product_data][name]": `${params.productName} — ${params.plan.name} (${COMPANY_SHORT_NAME})`,
  });

  const res = await fetch("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${secretKey}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body,
  });

  if (!res.ok) return null;
  const json = (await res.json()) as { id?: string; url?: string };
  if (!json.url || !json.id) return null;
  return { checkoutUrl: json.url, sessionId: json.id };
}

/** Real Razorpay Order creation for INR/UPI/Cards (active when RAZORPAY_KEY_ID & SECRET are configured). */
export async function createRazorpayOrder(params: {
  plan: PlanDefinition;
  interval: BillingInterval;
  seats: number;
  accountId: string;
}): Promise<{ orderId: string; amountPaise: number; keyId: string } | null> {
  const keyId = process.env.RAZORPAY_KEY_ID?.trim();
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim();
  if (!keyId || !keySecret) return null;

  const breakdown = computePriceBreakdown(params.plan, params.interval, "INR", params.seats);
  const amountPaise = breakdown.total * 100;
  const auth = Buffer.from(`${keyId}:${keySecret}`).toString("base64");

  const res = await fetch("https://api.razorpay.com/v1/orders", {
    method: "POST",
    headers: {
      Authorization: `Basic ${auth}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      amount: amountPaise,
      currency: "INR",
      receipt: `mlds_${params.accountId.slice(0, 12)}_${Date.now()}`,
      notes: {
        account_id: params.accountId,
        plan_id: params.plan.id,
        interval: params.interval,
        company: COMPANY_LEGAL_NAME,
      },
    }),
  });

  if (!res.ok) return null;
  const json = (await res.json()) as { id?: string };
  if (!json.id) return null;
  return { orderId: json.id, amountPaise, keyId };
}

/** Timing-safe HMAC verification for Stripe & Razorpay webhooks. */
export function verifyStripeWebhookSignature(
  rawBody: string,
  sigHeader: string | null,
  secret: string,
): boolean {
  if (!sigHeader || !secret) return false;
  const parts = Object.fromEntries(
    sigHeader.split(",").map((kv) => {
      const [k, v] = kv.split("=");
      return [k?.trim(), v?.trim()];
    }),
  );
  if (!parts.t || !parts.v1) return false;
  const timestampSec = Number(parts.t);
  if (!Number.isFinite(timestampSec)) return false;
  // Reject replayed webhooks older/newer than 5 minutes (Stripe security spec)
  if (Math.abs(Math.floor(Date.now() / 1000) - timestampSec) > 300) return false;
  const expected = crypto
    .createHmac("sha256", secret)
    .update(`${parts.t}.${rawBody}`)
    .digest("hex");
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(parts.v1, "utf8");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function verifyRazorpayWebhookSignature(
  rawBody: string,
  sigHeader: string | null,
  secret: string,
): boolean {
  if (!sigHeader || !secret) return false;
  const expected = crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(sigHeader, "utf8");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export async function recordWebhookIdempotency(
  db: SqlExecutor,
  eventId: string,
  gateway: string,
  eventType: string,
): Promise<boolean> {
  await ensureBillingTables(db);
  const existing = await db.execute(sql`
    SELECT "event_id" FROM "billing_webhook_events" WHERE "event_id" = ${eventId} LIMIT 1
  `);
  if (rowsOf(existing).length > 0) return false;
  await db.execute(sql`
    INSERT INTO "billing_webhook_events" ("event_id", "gateway", "event_type", "processed_at")
    VALUES (${eventId}, ${gateway}, ${eventType}, ${new Date().toISOString()})
  `);
  return true;
}
