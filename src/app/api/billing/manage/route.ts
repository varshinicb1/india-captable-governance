import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/db";
import { getActiveSessionFromRequest } from "@/lib/security/auth";
import {
  BILLING_NO_STORE_HEADERS,
  enforceBillingMutationGuard,
  normalizeAndValidateGstin,
  updateSubscriptionSettings,
} from "@/lib/billing/core";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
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
    const [session, db] = await Promise.all([getActiveSessionFromRequest(req), getDb()]);
    const accountId = session?.userId ?? "practice-workspace";
    const accountEmail = session?.email ?? "practice@mldynamicsolutions.in";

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
