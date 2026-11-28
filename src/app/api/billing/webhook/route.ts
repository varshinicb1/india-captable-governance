import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/db";
import {
  activateSubscription,
  recordWebhookIdempotency,
  verifyRazorpayWebhookSignature,
  verifyStripeWebhookSignature,
  type BillingCurrency,
  type BillingInterval,
} from "@/lib/billing/core";
import { getSutraPlan } from "@/lib/billing/plans";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const rawBody = await req.text();
  const stripeSig = req.headers.get("stripe-signature");
  const rzpSig = req.headers.get("x-razorpay-signature");

  const stripeSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim() ?? "";
  const rzpSecret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim() ?? "";

  let gateway: "stripe" | "razorpay" | null = null;
  if (stripeSig && verifyStripeWebhookSignature(rawBody, stripeSig, stripeSecret)) {
    gateway = "stripe";
  } else if (rzpSig && verifyRazorpayWebhookSignature(rawBody, rzpSig, rzpSecret)) {
    gateway = "razorpay";
  }

  if (!gateway) {
    return NextResponse.json({ ok: false, error: "Invalid webhook signature" }, { status: 401 });
  }

  const payload = JSON.parse(rawBody) as {
    id?: string;
    type?: string;
    event?: string;
    data?: { object?: { metadata?: Record<string, string>; customer_email?: string; currency?: string } };
  };

  const eventId = payload.id ?? `${gateway}_${Date.now()}`;
  const eventType = payload.type ?? payload.event ?? "unknown";
  const db = await getDb();
  const isNew = await recordWebhookIdempotency(db, eventId, gateway, eventType);
  if (!isNew) return NextResponse.json({ ok: true, duplicate: true });

  const meta = payload.data?.object?.metadata;
  if (meta?.account_id && meta?.plan_id) {
    const plan = getSutraPlan(meta.plan_id);
    const interval: BillingInterval = meta.interval === "month" ? "month" : "year";
    const currency: BillingCurrency =
      payload.data?.object?.currency?.toUpperCase() === "USD" ? "USD" : "INR";
    await activateSubscription({
      db,
      accountId: meta.account_id,
      accountEmail: payload.data?.object?.customer_email ?? "billing@mldynamicsolutions.in",
      plan,
      interval,
      currency,
      gateway,
    });
  }

  return NextResponse.json({ ok: true, received: eventType });
}
