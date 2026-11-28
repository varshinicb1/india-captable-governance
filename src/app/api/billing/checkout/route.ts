import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/db";
import { getActiveSessionFromRequest } from "@/lib/security/auth";
import {
  activateSubscription,
  createRazorpayOrder,
  createStripeCheckoutSession,
  type BillingCurrency,
  type BillingInterval,
} from "@/lib/billing/core";
import { getSutraPlan } from "@/lib/billing/plans";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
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
    const seats = Math.max(1, Number(body.seats ?? 1));

    const [session, db] = await Promise.all([getActiveSessionFromRequest(req), getDb()]);
    const accountId = session?.userId ?? "practice-workspace";
    const accountEmail = session?.email ?? "practice@mldynamicsolutions.in";

    if (plan.id !== "starter") {
      if (currency === "USD") {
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
        if (stripe) return NextResponse.json({ ok: true, mode: "stripe", checkoutUrl: stripe.checkoutUrl });
      } else {
        const rzp = await createRazorpayOrder({ plan, interval, seats, accountId });
        if (rzp) return NextResponse.json({ ok: true, mode: "razorpay", order: rzp });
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
      customerGstin: body.customerGstin ?? null,
    });

    return NextResponse.json({
      ok: true,
      mode: "sandbox",
      subscription,
      invoiceNumber: invoice?.invoiceNumber ?? null,
    });
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid billing checkout payload." }, { status: 400 });
  }
}
