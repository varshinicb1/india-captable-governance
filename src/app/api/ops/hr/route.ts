import { employeeSchema } from "@/lib/ops/input";
import { saveOnce } from "@/lib/save-once";
import { NextResponse } from "next/server";
import { refuseFields, readJson } from "@/lib/access/http";
import { logger } from "@/lib/logger";
import { requireOpsAccess, requireOpsRecordAccess } from "@/lib/access/ops-guard";
import { BILLING_NO_STORE_HEADERS, enforceBillingMutationGuard } from "@/lib/billing/core";
import { createHrEmployee, listHrEmployees } from "@/lib/ops/store";

export const dynamic = "force-dynamic";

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
    const read = await readJson(req);
    if (!read.ok) return read.response;
    const body = read.body as Record<string, unknown>;
    const parsed = employeeSchema.safeParse(body);
    if (!parsed.success) return refuseFields(parsed.error);

    const g = await requireOpsAccess(req, "write", typeof body.companyId === "string" ? body.companyId : null, "hr");
    if (!g.ok) return g.response;
    return await saveOnce(req, g.ctx.userId, "employee", read.body, async () => {
      const companyId = g.ctx.companyId;
      const employee = await createHrEmployee({ companyId, ...parsed.data });

      return NextResponse.json({ employee }, { status: 201, headers: BILLING_NO_STORE_HEADERS });
    });
  } catch (err) {
    return NextResponse.json(
      { error: (logger.error("Failed to add employee", { error: err instanceof Error ? err.message : String(err) }), "Failed to add employee") },
      { status: 500, headers: BILLING_NO_STORE_HEADERS },
    );
  }
}
