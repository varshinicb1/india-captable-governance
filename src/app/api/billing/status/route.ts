import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { getActiveSessionFromRequest } from "@/lib/security/auth";
import { getFirmOverview } from "@/lib/queries";
import {
  COMPANY_LEGAL_NAME,
  getSubscriptionForAccount,
  isRazorpayConfigured,
  isStripeConfigured,
  listInvoicesForAccount,
} from "@/lib/billing/core";
import { getSutraPlan } from "@/lib/billing/plans";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const [session, overview, db] = await Promise.all([
    getActiveSessionFromRequest(req),
    getFirmOverview(),
    getDb(),
  ]);
  const accountId = session?.userId ?? "practice-workspace";
  const accountEmail = session?.email ?? "practice@mldynamicsolutions.in";

  const [subscription, invoices] = await Promise.all([
    getSubscriptionForAccount(db, accountId, accountEmail, "INR"),
    listInvoicesForAccount(db, accountId),
  ]);

  const plan = getSutraPlan(subscription.planId);
  const entityLimit = Number(plan.entitlements.entities ?? 1);
  const linkLimit = Number(plan.entitlements.diligenceLinks ?? 1);
  const activeLinks = overview.clients.reduce((a, c) => a + c.activeLinksCount, 0);

  return NextResponse.json({
    authenticated: Boolean(session),
    companyName: COMPANY_LEGAL_NAME,
    stripeLive: isStripeConfigured(),
    razorpayLive: isRazorpayConfigured(),
    subscription,
    usage: [
      { label: "Managed Entities", used: overview.clients.length, limit: entityLimit >= 9999 ? "Unlimited" : entityLimit },
      { label: "Active Diligence Links", used: activeLinks, limit: linkLimit >= 9999 ? "Unlimited" : linkLimit },
    ],
    invoices,
  });
}
