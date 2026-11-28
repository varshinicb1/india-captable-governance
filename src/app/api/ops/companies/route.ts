import { NextResponse } from "next/server";
import { BILLING_NO_STORE_HEADERS, enforceBillingMutationGuard } from "@/lib/billing/core";
import { createCompany, listCompanies, type CompanyJurisdiction } from "@/lib/ops/store";
import { appendAuditEntry } from "@/lib/security/audit-chain";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const companies = await listCompanies();
    return NextResponse.json({ companies }, { headers: BILLING_NO_STORE_HEADERS });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to list companies" },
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
    const companyName = typeof body.companyName === "string" ? body.companyName.trim() : "";
    const domain = typeof body.domain === "string" ? body.domain.trim() : "";
    const jurisdiction: CompanyJurisdiction = body.jurisdiction === "US" ? "US" : "IN";
    if (companyName.length < 2 || domain.length < 3) {
      return NextResponse.json(
        { error: "Company legal name and domain (e.g. acme.com) are required." },
        { status: 400, headers: BILLING_NO_STORE_HEADERS },
      );
    }

    const company = await createCompany({
      companyName,
      domain,
      jurisdiction,
      cin: typeof body.cin === "string" ? body.cin : undefined,
      gstin: typeof body.gstin === "string" ? body.gstin : undefined,
      registeredAddress: typeof body.registeredAddress === "string" ? body.registeredAddress : undefined,
      signatoryName: typeof body.signatoryName === "string" ? body.signatoryName : undefined,
    });

    await appendAuditEntry({
      actor: "Multi-Entity Director",
      action: "COMPANY_ENTITY_CREATED",
      resourceType: "company_entity",
      resourceId: company.id,
      summary: `Added ${company.companyName} (${company.domain} · ${company.jurisdiction}) to Director portfolio`,
      metadata: { id: company.id, domain: company.domain, jurisdiction: company.jurisdiction },
    }).catch(() => {});

    const companies = await listCompanies();
    return NextResponse.json({ company, companies }, { status: 201, headers: BILLING_NO_STORE_HEADERS });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create company" },
      { status: 500, headers: BILLING_NO_STORE_HEADERS },
    );
  }
}
