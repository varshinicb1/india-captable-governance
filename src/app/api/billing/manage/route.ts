import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/db";
import { getActiveSessionFromRequest } from "@/lib/security/auth";
import { updateSubscriptionSettings } from "@/lib/billing/core";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      cancelAtPeriodEnd?: boolean;
      customerGstin?: string | null;
      seats?: number;
    };
    const [session, db] = await Promise.all([getActiveSessionFromRequest(req), getDb()]);
    const accountId = session?.userId ?? "practice-workspace";
    const accountEmail = session?.email ?? "practice@mldynamicsolutions.in";

    const subscription = await updateSubscriptionSettings({
      db,
      accountId,
      accountEmail,
      cancelAtPeriodEnd: body.cancelAtPeriodEnd,
      customerGstin: body.customerGstin,
      seats: body.seats,
    });
    return NextResponse.json({ ok: true, subscription });
  } catch {
    return NextResponse.json({ ok: false, error: "Unable to update subscription." }, { status: 400 });
  }
}
