import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { requirePermission } from "@/lib/access/guard";
import { listAccessibleStartupIds } from "@/lib/access/accounts";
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
  const g = await requirePermission(req, "billing:read", {}, { requireVerifiedEmail: false });
  if (!g.ok) return g.response;
  // Billing belongs to the organisation, not the person clicking.
  const accountId = g.ctx.firmId!;
  const accountEmail = g.ctx.email;
  const [overview, db] = await Promise.all([getFirmOverview({ startupIds: await listAccessibleStartupIds(g.ctx.userId), firmId: accountId }), getDb()]);

  const [subscription, invoices] = await Promise.all([
    getSubscriptionForAccount(db, accountId, accountEmail, "INR"),
    listInvoicesForAccount(db, accountId),
  ]);

  const plan = getSutraPlan(subscription.planId);
  const entityLimit = Number(plan.entitlements.entities ?? 1);
  const linkLimit = Number(plan.entitlements.diligenceLinks ?? 1);
  const activeLinks = overview.clients.reduce((a, c) => a + c.activeLinksCount, 0);

  return NextResponse.json({
    authenticated: true,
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
