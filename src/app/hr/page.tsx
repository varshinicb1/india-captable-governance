import { Suspense } from "react";
import type { Metadata } from "next";
import { getLetterhead, listCompanies, listHrEmployees } from "@/lib/ops/store";
import { HrPortal } from "@/components/ops/hr-portal";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "HR, Payroll & ESOP Portal (India & US) — SutraLedger OS",
  description:
    "Multi-company role-based HR portal with India EPF/PT/TDS & US W-2/FICA payroll calculators, ESOP register, and 1-click letterhead Offer & Payslip generation.",
};

export default async function HrPage({
  searchParams,
}: {
  searchParams: Promise<{ company?: string }>;
}) {
  const { company } = await searchParams;
  const [activeCompany, companies, employees] = await Promise.all([
    getLetterhead(company),
    listCompanies(),
    listHrEmployees(company),
  ]);

  return (
    <Suspense fallback={<div className="p-8 text-xs text-[#6f7a74]">Loading HR Portal…</div>}>
      <HrPortal
        key={activeCompany.id}
        activeCompany={activeCompany}
        companies={companies}
        initialEmployees={employees}
      />
    </Suspense>
  );
}
