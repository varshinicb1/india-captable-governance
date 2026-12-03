import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/db";
import { requirePermission } from "@/lib/access/guard";
import {
  BILLING_NO_STORE_HEADERS,
  enforceBillingMutationGuard,
  normalizeAndValidateGstin,
  updateSubscriptionSettings,
} from "@/lib/billing/core";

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
      cancelAtPeriodEnd?: boolean;
      customerGstin?: string | null;
      seats?: number;
    };
    const validGstin =
      body.customerGstin !== undefined ? normalizeAndValidateGstin(body.customerGstin) : undefined;
    const db = await getDb();

    const subscription = await updateSubscriptionSettings({
      db,
      accountId,
      accountEmail,
      cancelAtPeriodEnd: body.cancelAtPeriodEnd,
      customerGstin: validGstin,
      seats: body.seats,
    });
    return NextResponse.json({ ok: true, subscription }, { headers: BILLING_NO_STORE_HEADERS });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Unable to update subscription.";
    return NextResponse.json({ ok: false, error: msg }, { status: 400, headers: BILLING_NO_STORE_HEADERS });
  }
}
