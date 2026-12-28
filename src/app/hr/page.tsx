import { Suspense } from "react";
import type { Metadata } from "next";
import { requirePageOpsAccess } from "@/lib/access/server";
import { opsAreaPermissions } from "@/lib/access/rbac";
import { thisMonth } from "@/lib/ops/payroll-month";
import { getLetterhead, listHrEmployees } from "@/lib/ops/store";
import { HrPortal } from "@/components/ops/hr-portal";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "HR, Payroll & ESOP Portal (India & US)",
  description:
    "Multi-company role-based HR portal with India EPF/PT/TDS & US W-2/FICA payroll calculators, ESOP register, and 1-click letterhead Offer & Payslip generation.",
};

export default async function HrPage({
  searchParams,
}: {
  searchParams: Promise<{ company?: string }>;
}) {
  const { company } = await searchParams;
  const access = await requirePageOpsAccess(company, "/hr", "hr");
  const companyId = access.companyId;
  const [activeCompany, companies, employees] = await Promise.all([
    getLetterhead(companyId),
    Promise.resolve(access.companies),
    listHrEmployees(companyId),
  ]);

  return (
    <Suspense fallback={<div className="p-8 text-xs text-fg-muted">Loading HR Portal…</div>}>
      <HrPortal
        key={activeCompany.id}
        activeCompany={activeCompany}
        companies={companies}
        initialEmployees={employees}
        canEdit={opsAreaPermissions("write", "hr").some((p) => access.ctx.permissions.has(p))}
        thisMonth={thisMonth()}
      />
    </Suspense>
  );
}
