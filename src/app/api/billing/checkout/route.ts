import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/db";
import { requirePermission } from "@/lib/access/guard";
import {
  BILLING_NO_STORE_HEADERS,
  activateSubscription,
  createRazorpayOrder,
  createStripeCheckoutSession,
  enforceBillingMutationGuard,
  isRazorpayConfigured,
  isStripeConfigured,
  normalizeAndValidateGstin,
  type BillingCurrency,
  type BillingInterval,
} from "@/lib/billing/core";
import { getSutraPlan } from "@/lib/billing/plans";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const g = await requirePermission(req, "billing:manage", {}, { requireVerifiedEmail: true });
  if (!g.ok) return g.response;
  // Billing belongs to the organisation, not the person clicking.
  const accountId = g.ctx.firmId!;
  const accountEmail = g.ctx.email;
  const guard = enforceBillingMutationGuard(req);
  if (!guard.ok) {
    return NextResponse.json({ ok: false, error: guard.error }, { status: guard.status, headers: BILLING_NO_STORE_HEADERS });
  }
  try {
    const body = (await req.json()) as {
      planId?: string;
      interval?: BillingInterval;
      currency?: BillingCurrency;
      seats?: number;
      customerGstin?: string | null;
    };

    const plan = getSutraPlan(body.planId ?? "starter");
    const interval: BillingInterval = body.interval === "month" ? "month" : "year";
    const currency: BillingCurrency = body.currency === "USD" ? "USD" : "INR";
    const seats = Math.max(1, Math.min(500, Math.floor(Number(body.seats ?? 1))));
    const validGstin = normalizeAndValidateGstin(body.customerGstin);

    const db = await getDb();

    if (plan.id !== "starter") {
      if (currency === "USD" && isStripeConfigured()) {
        const origin = req.nextUrl.origin;
        const stripe = await createStripeCheckoutSession({
          productName: "SutraLedger",
          plan,
          interval,
          currency,
          seats,
          accountId,
          accountEmail,
          successUrl: `${origin}/pricing?upgraded=${plan.id}`,
          cancelUrl: `${origin}/pricing`,
        });
        if (!stripe) {
          return NextResponse.json(
            { ok: false, error: "Payment gateway temporarily unavailable. Please retry." },
            { status: 502, headers: BILLING_NO_STORE_HEADERS },
          );
        }
        return NextResponse.json({ ok: true, mode: "stripe", checkoutUrl: stripe.checkoutUrl }, { headers: BILLING_NO_STORE_HEADERS });
      }
      if (currency === "INR" && isRazorpayConfigured()) {
        const rzp = await createRazorpayOrder({ plan, interval, seats, accountId });
        if (!rzp) {
          return NextResponse.json(
            { ok: false, error: "Payment gateway temporarily unavailable. Please retry." },
            { status: 502, headers: BILLING_NO_STORE_HEADERS },
          );
        }
        return NextResponse.json({ ok: true, mode: "razorpay", order: rzp }, { headers: BILLING_NO_STORE_HEADERS });
      }
    }

    const { subscription, invoice } = await activateSubscription({
      db,
      accountId,
      accountEmail,
      plan,
      interval,
      currency,
      gateway: "sandbox",
      seats,
      customerGstin: validGstin,
    });

    return NextResponse.json(
      { ok: true, mode: "sandbox", subscription, invoiceNumber: invoice?.invoiceNumber ?? null },
      { headers: BILLING_NO_STORE_HEADERS },
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Invalid billing checkout payload.";
    return NextResponse.json({ ok: false, error: msg }, { status: 400, headers: BILLING_NO_STORE_HEADERS });
  }
}
