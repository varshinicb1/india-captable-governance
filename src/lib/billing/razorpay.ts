import crypto from "node:crypto";

/**
 * Minimal Razorpay REST client for Subscriptions. Uses fetch directly so there is
 * no SDK dependency, with timeouts and typed errors. Works the same in test mode
 * and live mode; the key prefix (rzp_test_ / rzp_live_) decides which.
 */

const API_BASE = "https://api.razorpay.com/v1";
const TIMEOUT_MS = 15_000;

export class RazorpayError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
    readonly field?: string,
  ) {
    super(message);
    this.name = "RazorpayError";
  }
}

export class BillingNotConfiguredError extends Error {
  constructor() {
    super("Online payments are not set up yet. Add the Razorpay keys to the server environment.");
    this.name = "BillingNotConfiguredError";
  }
}

export interface RazorpayCredentials {
  keyId: string;
  keySecret: string;
}

export function getRazorpayCredentials(): RazorpayCredentials | null {
  const keyId = process.env.RAZORPAY_KEY_ID?.trim();
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim();
  if (!keyId || !keySecret) return null;
  return { keyId, keySecret };
}

export function requireRazorpayCredentials(): RazorpayCredentials {
  const creds = getRazorpayCredentials();
  if (!creds) throw new BillingNotConfiguredError();
  return creds;
}

export function isRazorpayTestMode(): boolean {
  return getRazorpayCredentials()?.keyId.startsWith("rzp_test_") ?? false;
}

async function rzp<T>(method: "GET" | "POST" | "PATCH", path: string, body?: unknown): Promise<T> {
  const { keyId, keySecret } = requireRazorpayCredentials();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method,
      headers: {
        Authorization: `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString("base64")}`,
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
      cache: "no-store",
    });
  } catch (err) {
    const aborted = err instanceof Error && err.name === "AbortError";
    throw new RazorpayError(aborted ? "Razorpay did not respond in time" : "Could not reach Razorpay", 503, "NETWORK_ERROR");
  } finally {
    clearTimeout(timer);
  }
  const text = await res.text();
  let json: unknown = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    /* non-JSON error page */
  }
  if (!res.ok) {
    const e = (json as { error?: { code?: string; description?: string; field?: string } } | null)?.error;
    throw new RazorpayError(e?.description || `Razorpay returned ${res.status}`, res.status, e?.code || "UNKNOWN", e?.field);
  }
  return json as T;
}

export interface RzpPlan {
  id: string;
  period: string;
  interval: number;
  item: { amount: number; currency: string; name: string };
  notes?: Record<string, string> | unknown[];
}

export interface RzpSubscription {
  id: string;
  plan_id: string;
  customer_id?: string | null;
  status: "created" | "authenticated" | "active" | "pending" | "halted" | "cancelled" | "completed" | "expired" | "paused";
  quantity: number;
  current_start: number | null;
  current_end: number | null;
  charge_at: number | null;
  start_at: number | null;
  end_at: number | null;
  ended_at: number | null;
  paid_count: number;
  total_count: number;
  short_url?: string | null;
  notes?: Record<string, string> | unknown[];
}

export interface RzpPayment {
  id: string;
  amount: number;
  currency: string;
  status: string;
  method?: string;
  invoice_id?: string | null;
  order_id?: string | null;
  notes?: Record<string, string> | unknown[];
  email?: string;
  contact?: string;
  created_at: number;
  amount_refunded?: number;
  card?: { last4?: string; network?: string } | null;
  vpa?: string | null;
}

export interface RzpRefund {
  id: string;
  amount: number;
  payment_id: string;
  status: string;
}

export interface RzpOrder {
  id: string;
  amount: number;
  amount_paid: number;
  currency: string;
  receipt: string | null;
  status: "created" | "attempted" | "paid";
  notes?: Record<string, string> | unknown[];
}

export function notesOf(entity: { notes?: Record<string, string> | unknown[] }): Record<string, string> {
  return entity.notes && !Array.isArray(entity.notes) ? entity.notes : {};
}

export const razorpay = {
  createPlan(input: { period: "monthly" | "yearly"; amountPaise: number; name: string; description: string; key: string }) {
    return rzp<RzpPlan>("POST", "/plans", {
      period: input.period,
      interval: 1,
      item: { name: input.name, amount: input.amountPaise, currency: "INR", description: input.description },
      notes: { sutra_key: input.key },
    });
  },
  listPlans(skip: number, count = 100) {
    return rzp<{ items: RzpPlan[]; count: number }>("GET", `/plans?count=${count}&skip=${skip}`);
  },
  createSubscription(input: {
    planId: string;
    quantity: number;
    totalCount: number;
    startAt?: number;
    notes: Record<string, string>;
    notifyEmail?: string;
  }) {
    return rzp<RzpSubscription>("POST", "/subscriptions", {
      plan_id: input.planId,
      quantity: input.quantity,
      total_count: input.totalCount,
      customer_notify: 1,
      ...(input.startAt ? { start_at: input.startAt } : {}),
      // Unpaid checkouts expire after 2 days so stale links can't be paid later.
      expire_by: Math.floor(Date.now() / 1000) + 2 * 86_400,
      notes: input.notes,
      ...(input.notifyEmail ? { notify_info: { notify_email: input.notifyEmail } } : {}),
    });
  },
  fetchSubscription(id: string) {
    return rzp<RzpSubscription>("GET", `/subscriptions/${encodeURIComponent(id)}`);
  },
  cancelSubscription(id: string, atCycleEnd: boolean) {
    return rzp<RzpSubscription>("POST", `/subscriptions/${encodeURIComponent(id)}/cancel`, {
      cancel_at_cycle_end: atCycleEnd ? 1 : 0,
    });
  },
  /** One-time payment (signing balance top-ups). */
  createOrder(input: { amountPaise: number; receipt: string; notes: Record<string, string> }) {
    return rzp<RzpOrder>("POST", "/orders", { amount: input.amountPaise, currency: "INR", receipt: input.receipt, notes: input.notes });
  },
  fetchOrder(id: string) {
    return rzp<RzpOrder>("GET", `/orders/${encodeURIComponent(id)}`);
  },
  fetchOrderPayments(id: string) {
    return rzp<{ items: RzpPayment[] }>("GET", `/orders/${encodeURIComponent(id)}/payments`);
  },
  fetchPayment(id: string) {
    return rzp<RzpPayment>("GET", `/payments/${encodeURIComponent(id)}`);
  },
  refundPayment(paymentId: string, amountPaise: number, receipt: string, notes: Record<string, string>) {
    return rzp<RzpRefund>("POST", `/payments/${encodeURIComponent(paymentId)}/refund`, {
      amount: amountPaise,
      speed: "normal",
      receipt,
      notes,
    });
  },
};

function timingSafeHexEqual(expectedHex: string, given: string | null | undefined): boolean {
  if (!given || !/^[0-9a-f]+$/i.test(given)) return false;
  const a = Buffer.from(expectedHex, "hex");
  const b = Buffer.from(given.toLowerCase(), "hex");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/** Webhook signature: HMAC-SHA256 of the raw request body with the webhook secret. */
export function verifyWebhookSignature(rawBody: string, signature: string | null, secret: string | undefined): boolean {
  if (!secret) return false;
  const expected = crypto.createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");
  return timingSafeHexEqual(expected, signature);
}

/** Checkout signature for subscriptions: HMAC-SHA256 of "payment_id|subscription_id" with the key secret. */
export function verifyCheckoutSignature(paymentId: string, subscriptionId: string, signature: string, keySecret: string): boolean {
  const expected = crypto.createHmac("sha256", keySecret).update(`${paymentId}|${subscriptionId}`, "utf8").digest("hex");
  return timingSafeHexEqual(expected, signature);
}

/** Checkout signature for orders: HMAC-SHA256 of "order_id|payment_id" with the key secret. */
export function verifyOrderSignature(orderId: string, paymentId: string, signature: string, keySecret: string): boolean {
  const expected = crypto.createHmac("sha256", keySecret).update(`${orderId}|${paymentId}`, "utf8").digest("hex");
  return timingSafeHexEqual(expected, signature);
}
