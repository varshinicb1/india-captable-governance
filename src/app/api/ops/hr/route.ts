import { NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { requireOpsAccess, requireOpsRecordAccess } from "@/lib/access/ops-guard";
import { BILLING_NO_STORE_HEADERS, enforceBillingMutationGuard } from "@/lib/billing/core";
import { createHrEmployee, listHrEmployees, type HrPortalRole } from "@/lib/ops/store";

export const dynamic = "force-dynamic";

const VALID_ROLES: HrPortalRole[] = ["Founder / Admin", "HR Manager", "CA / CS", "Employee"];

export async function GET(req: Request) {
  try {
    const g = await requireOpsAccess(req, "read", new URL(req.url).searchParams.get("company"), "hr");
    if (!g.ok) return g.response;
    const companyId = g.ctx.companyId;
    const employees = await listHrEmployees(companyId);
    return NextResponse.json({ employees }, { headers: BILLING_NO_STORE_HEADERS });
  } catch (err) {
    return NextResponse.json(
      { error: (logger.error("Failed to load HR directory", { error: err instanceof Error ? err.message : String(err) }), "Failed to load HR directory") },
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
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const department = typeof body.department === "string" ? body.department.trim() : "Engineering";
    const designation = typeof body.designation === "string" ? body.designation.trim() : "Team Member";
    const portalRole =
      typeof body.portalRole === "string" && VALID_ROLES.includes(body.portalRole as HrPortalRole)
        ? (body.portalRole as HrPortalRole)
        : "Employee";
    const annualCtcInr = Math.max(0, Math.round(Number(body.annualCtcInr ?? 0)));
    const esopOptions = Math.max(0, Math.round(Number(body.esopOptions ?? 0)));
    const joiningDate =
      typeof body.joiningDate === "string" && body.joiningDate.trim()
        ? body.joiningDate.trim()
        : new Date().toISOString().slice(0, 10);
    const status =
      body.status === "onboarding" || body.status === "exited" ? body.status : "active";

    if (fullName.length < 2 || !email.includes("@")) {
      return NextResponse.json(
        { error: "Employee full name and a valid email address are required." },
        { status: 400, headers: BILLING_NO_STORE_HEADERS },
      );
    }

    const g = await requireOpsAccess(req, "write", typeof body.companyId === "string" ? body.companyId : null, "hr");
    if (!g.ok) return g.response;
    const companyId = g.ctx.companyId;
    const employee = await createHrEmployee({
      companyId,
      fullName,
      email,
      department,
      designation,
      portalRole,
      annualCtcInr,
      esopOptions,
      joiningDate,
      status,
    });

    return NextResponse.json({ employee }, { status: 201, headers: BILLING_NO_STORE_HEADERS });
  } catch (err) {
    return NextResponse.json(
      { error: (logger.error("Failed to add employee", { error: err instanceof Error ? err.message : String(err) }), "Failed to add employee") },
      { status: 500, headers: BILLING_NO_STORE_HEADERS },
    );
  }
}
