import { NextResponse } from "next/server";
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
    const companyId = new URL(req.url).searchParams.get("company");
    const deadlines = await listComplianceDeadlines(companyId);
    return NextResponse.json({ deadlines }, { headers: BILLING_NO_STORE_HEADERS });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load compliance calendar" },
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
    const body = (await req.json()) as { id?: string; status?: OpsComplianceItem["status"] };
    if (!body.id || !body.status) {
      return NextResponse.json({ error: "Valid deadline id and status required." }, { status: 400, headers: BILLING_NO_STORE_HEADERS });
    }
    await updateComplianceDeadlineStatus(body.id, body.status);
    await appendAuditEntry({
      actor: "Compliance Officer",
      action: body.status === "filed" ? "STATUTORY_FILING_COMPLETED" : "STATUTORY_FILING_UPDATED",
      resourceType: "ops_compliance_deadline",
      resourceId: body.id,
      summary: `Marked statutory compliance item ${body.id} as ${body.status}`,
      metadata: { id: body.id, status: body.status },
    }).catch(() => {});
    return NextResponse.json({ ok: true, id: body.id, status: body.status }, { headers: BILLING_NO_STORE_HEADERS });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update compliance item" },
      { status: 500, headers: BILLING_NO_STORE_HEADERS },
    );
  }
}
