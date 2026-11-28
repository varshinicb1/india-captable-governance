import type { Metadata } from "next";
import { listHrEmployees } from "@/lib/ops/store";
import { HrPortal } from "@/components/ops/hr-portal";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "HR, Payroll & ESOP Portal — SutraLedger OS",
  description:
    "Role-based HR portal with Indian CTC payroll calculator, ESOP register visibility, and 1-click Offer Letter & Payslip generation.",
};

export default async function HrPage() {
  const employees = await listHrEmployees();
  return <HrPortal initialEmployees={employees} />;
}
