import { NextResponse } from "next/server";
import { asc } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getActiveSessionFromRequest } from "@/lib/security/auth";
import type { BillingActor } from "./service";

/**
 * Resolves who is acting on billing and for which organisation.
 *
 * Billing is per organisation (`firms.id`). This adapter is the only place billing
 * touches identity, so when the organisations/RBAC work lands it becomes:
 *
 *   const g = await requirePermission(req, perm, {}, { requireVerifiedEmail: perm === "billing:manage" });
 *   if (!g.ok) return g;
 *   return { ok: true, actor: { orgId: g.ctx.firmId!, userId: g.ctx.userId, email: g.ctx.email, name: g.ctx.name, role: g.ctx.orgRole! } };
 *
 * Until then the app has one organisation, so the session user acts on it, and
 * only roles that can manage the workspace may change billing.
 */
export type BillingPermission = "billing:read" | "billing:manage";

const ROLE_PERMISSIONS: Record<string, BillingPermission[]> = {
  owner: ["billing:read", "billing:manage"],
  billing_admin: ["billing:read", "billing:manage"],
  admin: ["billing:read"],
  // Current single-workspace roles.
  ca_cs: ["billing:read", "billing:manage"],
};

export type BillingContextResult = { ok: true; actor: BillingActor } | { ok: false; response: NextResponse };

const NO_STORE = { "cache-control": "no-store" };

export async function resolveBillingContext(req: Request, perm: BillingPermission): Promise<BillingContextResult> {
  const session = await getActiveSessionFromRequest(req);
  if (!session) {
    return { ok: false, response: NextResponse.json({ error: "Please sign in to continue.", code: "unauthenticated" }, { status: 401, headers: NO_STORE }) };
  }
  if (!(ROLE_PERMISSIONS[session.role] ?? []).includes(perm)) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: perm === "billing:manage" ? "Only an owner or billing admin can change billing." : "Your role can't view billing.", code: "forbidden" },
        { status: 403, headers: NO_STORE },
      ),
    };
  }
  const db = await getDb();
  const [firm] = await db.select({ id: schema.firms.id }).from(schema.firms).orderBy(asc(schema.firms.name)).limit(1);
  if (!firm) {
    return { ok: false, response: NextResponse.json({ error: "No organisation found.", code: "forbidden" }, { status: 403, headers: NO_STORE }) };
  }
  return { ok: true, actor: { orgId: firm.id, userId: session.userId, email: session.email, name: session.name, role: session.role } };
}
