import type { NextResponse } from "next/server";
import { requirePermission } from "@/lib/access/guard";
import type { BillingActor } from "./service";

/**
 * Resolves who is acting on billing and for which organisation.
 * Billing is per organisation (`firms.id`): the signed-in user's active organisation,
 * checked against their organisation role (owner and billing admin manage, admin reads).
 */
export type BillingPermission = "billing:read" | "billing:manage";

export type BillingContextResult = { ok: true; actor: BillingActor } | { ok: false; response: NextResponse };

export async function resolveBillingContext(req: Request, perm: BillingPermission): Promise<BillingContextResult> {
  const g = await requirePermission(req, perm, {}, { requireVerifiedEmail: perm === "billing:manage" });
  if (!g.ok) return g;
  return {
    ok: true,
    actor: { orgId: g.ctx.firmId!, userId: g.ctx.userId, email: g.ctx.email, name: g.ctx.name, role: g.ctx.orgRole ?? "viewer" },
  };
}
