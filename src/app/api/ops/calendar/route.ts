import { deadlineStatusSchema } from "@/lib/ops/input";
import { NextResponse } from "next/server";
import { refuseFields, readJson } from "@/lib/access/http";
import { logger } from "@/lib/logger";
import { requireOpsAccess, requireOpsRecordAccess } from "@/lib/access/ops-guard";
import { BILLING_NO_STORE_HEADERS, enforceBillingMutationGuard } from "@/lib/billing/core";
import {
  listComplianceDeadlines,
  updateComplianceDeadlineStatus,
  type OpsComplianceItem,
} from "@/lib/ops/extended-store";
import { appendAuditEntry } from "@/lib/security/audit-chain";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const g = await requireOpsAccess(req, "read", new URL(req.url).searchParams.get("company"));
    if (!g.ok) return g.response;
    const companyId = g.ctx.companyId;
    const deadlines = await listComplianceDeadlines(companyId);
    return NextResponse.json({ deadlines }, { headers: BILLING_NO_STORE_HEADERS });
  } catch (err) {
    return NextResponse.json(
      { error: (logger.error("Failed to load compliance calendar", { error: err instanceof Error ? err.message : String(err) }), "Failed to load compliance calendar") },
      { status: 500, headers: BILLING_NO_STORE_HEADERS },
    );
  }
}

export async function PATCH(req: Request) {
  const guard = enforceBillingMutationGuard(req);
  if (!guard.ok) {
    return NextResponse.json({ error: guard.error }, { status: guard.status, headers: BILLING_NO_STORE_HEADERS });
  }
  try {
    const read = await readJson(req);
    if (!read.ok) return read.response;
    const parsed = deadlineStatusSchema.safeParse(read.body);
    if (!parsed.success) return refuseFields(parsed.error);
    const body = parsed.data;
    const g = await requireOpsRecordAccess(req, "write", "ops_compliance_deadlines", body.id, "secretarial");
    if (!g.ok) return g.response;
    await updateComplianceDeadlineStatus(body.id, body.status);
    await appendAuditEntry({
      actor: g.ctx.actor,
      action: body.status === "filed" ? "STATUTORY_FILING_COMPLETED" : "STATUTORY_FILING_UPDATED",
      resourceType: "ops_compliance_deadline",
      resourceId: body.id,
      summary: `Marked statutory compliance item ${body.id} as ${body.status}`,
      metadata: { id: body.id, status: body.status },
    }).catch(() => {});
    return NextResponse.json({ ok: true, id: body.id, status: body.status }, { headers: BILLING_NO_STORE_HEADERS });
  } catch (err) {
    return NextResponse.json(
      { error: (logger.error("Failed to update compliance item", { error: err instanceof Error ? err.message : String(err) }), "Failed to update compliance item") },
      { status: 500, headers: BILLING_NO_STORE_HEADERS },
    );
  }
}
