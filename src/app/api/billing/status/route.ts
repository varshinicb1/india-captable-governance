import { count, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { resolveBillingContext } from "@/lib/billing/context";
import { getEntitlements } from "@/lib/billing/entitlements";
import { errorResponse, json } from "@/lib/billing/http";
import { getRazorpayCredentials, isRazorpayTestMode } from "@/lib/billing/razorpay";
import { listOrgDocuments, loadState, toDocumentView, toSubView } from "@/lib/billing/service";
import { getSupplier } from "@/lib/billing/supplier";
import { requirePermission } from "@/lib/access/guard";
import { referrerOf } from "@/lib/partners/store";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const c = await resolveBillingContext(req, "billing:read");
  if (!c.ok) return c.response;
  try {
    const { actor } = c;
    const db = await getDb();
    const state = await loadState(actor.orgId);
    const [entitlements, documents, [companies], [members], [firm]] = await Promise.all([
      getEntitlements(actor.orgId, state),
      listOrgDocuments(actor.orgId),
      db.select({ n: count() }).from(schema.startups).where(eq(schema.startups.firmId, actor.orgId)),
      db.select({ n: count() }).from(schema.orgMemberships).where(eq(schema.orgMemberships.firmId, actor.orgId)),
      db.select({ kind: schema.firms.kind }).from(schema.firms).where(eq(schema.firms.id, actor.orgId)).limit(1),
    ]);
    const supplier = getSupplier();
    const canManage = (await resolveBillingContext(req, "billing:manage")).ok;
    // An owner whose email is not confirmed yet can't pay; tell them that instead of "ask an owner".
    const verifyEmailToManage = !canManage && (await requirePermission(req, "billing:manage")).ok;
    return json({
      canManage,
      verifyEmailToManage,
      paymentsReady: Boolean(getRazorpayCredentials()),
      testMode: isRazorpayTestMode(),
      supplier: { name: supplier.name, registered: supplier.registered },
      profile: {
        legalName: state.org.legalName,
        billingEmail: state.org.billingEmail || (canManage ? actor.email : ""),
        gstin: state.org.gstin,
        stateCode: state.org.stateCode,
        address: state.org.address,
      },
      // Trials start automatically with the workspace; there is nothing to start by hand.
      trialAvailable: false,
      entitlements,
      current: toSubView(state.current),
      scheduled: toSubView(state.scheduled),
      halted: toSubView(state.halted),
      usage: { companies: Number(companies?.n ?? 0), teamMembers: Number(members?.n ?? 0) },
      orgKind: firm?.kind === "company" ? "company" : "practice",
      // Shown so clients know a partner firm earns a share of their fee (partner terms, clause 5).
      referredBy: (await referrerOf(actor.orgId).catch(() => null))?.partnerName ?? null,
      documents: documents.map(toDocumentView),
    });
  } catch (err) {
    return errorResponse(err, "billing.status");
  }
}
