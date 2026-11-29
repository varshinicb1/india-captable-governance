import { NextResponse } from "next/server";
import { BILLING_NO_STORE_HEADERS, enforceBillingMutationGuard } from "@/lib/billing/core";
import { createContractor, listContractors, payContractorMilestone } from "@/lib/ops/extended-store";
import { appendAuditEntry } from "@/lib/security/audit-chain";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const companyId = new URL(req.url).searchParams.get("company");
    const contractors = await listContractors(companyId);
    return NextResponse.json({ contractors }, { headers: BILLING_NO_STORE_HEADERS });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load contractors" },
      { status: 500, headers: BILLING_NO_STORE_HEADERS },
    );
  }
}

export async function POST(req: Request) {
  const guard = enforceBillingMutationGuard(req);
  if (!guard.ok) {
    return NextResponse.json({ error: guard.error }, { status: guard.status, headers: BILLING_NO_STORE_HEADERS });
  }
  try {
    const body = (await req.json()) as Record<string, unknown>;
    const fullName = typeof body.fullName === "string" ? body.fullName.trim() : "";
    const email = typeof body.email === "string" ? body.email.trim() : "";
    if (fullName.length < 2 || !email.includes("@")) {
      return NextResponse.json({ error: "Contractor name and valid email required." }, { status: 400, headers: BILLING_NO_STORE_HEADERS });
    }
    const contractor = await createContractor({
      companyId: typeof body.companyId === "string" ? body.companyId : undefined,
      fullName,
      email,
      roleScope: typeof body.roleScope === "string" ? body.roleScope : "Independent Consultant",
      taxRegime: typeof body.taxRegime === "string" ? body.taxRegime : "India Sec 194J (10% TDS)",
      taxId: typeof body.taxId === "string" ? body.taxId : "",
      monthlyRate: Number(body.monthlyRate ?? 0),
      ipAssigned: typeof body.ipAssigned === "boolean" ? body.ipAssigned : true,
    });
    const contractors = await listContractors(contractor.companyId);
    return NextResponse.json({ contractor, contractors }, { status: 201, headers: BILLING_NO_STORE_HEADERS });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to add contractor" },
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
    const body = (await req.json()) as { contractorId?: string };
    const contractorId = body.contractorId?.trim() ?? "";
    if (!contractorId) {
      return NextResponse.json({ error: "Missing contractorId." }, { status: 400, headers: BILLING_NO_STORE_HEADERS });
    }
    const financeTx = await payContractorMilestone(contractorId);
    if (!financeTx) {
      return NextResponse.json({ error: "Contractor not found." }, { status: 404, headers: BILLING_NO_STORE_HEADERS });
    }
    await appendAuditEntry({
      actor: "Vendor Payout Operator",
      action: "CONTRACTOR_PAYOUT_POSTED",
      resourceType: "ops_contractor",
      resourceId: contractorId,
      summary: `Posted contractor payout to ${financeTx.partyName} (${financeTx.amountInr.toLocaleString("en-US")}) in Finance Ledger`,
      metadata: { companyId: financeTx.companyId, financeTxId: financeTx.id },
    }).catch(() => {});

    return NextResponse.json({ ok: true, financeTx }, { headers: BILLING_NO_STORE_HEADERS });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to pay contractor" },
      { status: 500, headers: BILLING_NO_STORE_HEADERS },
    );
  }
}
