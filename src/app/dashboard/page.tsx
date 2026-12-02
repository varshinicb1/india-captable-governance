import { Suspense } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/lib/security/auth";
import {
  getLetterhead,
  listCompanies,
  listFinanceTransactions,
  listHrEmployees,
  listOpsDocuments,
} from "@/lib/ops/store";
import {
  listBoardMeetings,
  listComplianceDeadlines,
  listContractors,
  listInvoices,
} from "@/lib/ops/extended-store";
import { ExecutiveDashboard } from "@/components/ops/executive-dashboard";

export const dynamic = "force-dynamic";

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ company?: string }>;
}) {
  const cookieStore = await cookies();
  const session = verifySessionToken(cookieStore.get(SESSION_COOKIE_NAME)?.value);
  if (!session) {
    redirect("/auth?next=/dashboard");
  }

  const { company } = await searchParams;
  const [
    activeCompany,
    companies,
    employees,
    documents,
    transactions,
    invoices,
    contractors,
    meetings,
    deadlines,
  ] = await Promise.all([
    getLetterhead(company),
    listCompanies(),
    listHrEmployees(company),
    listOpsDocuments(company),
    listFinanceTransactions(company),
    listInvoices(company),
    listContractors(company),
    listBoardMeetings(company),
    listComplianceDeadlines(company),
  ]);

  const monthlyPayroll = Math.round(employees.reduce((s, e) => s + e.annualCtcInr, 0) / 12);
  const totalPayIn = transactions.filter((t) => t.txType === "pay_in").reduce((s, t) => s + t.amountInr, 0);
  const totalPayOut = transactions.filter((t) => t.txType === "pay_out").reduce((s, t) => s + t.amountInr, 0);
  const netProfit = totalPayIn - totalPayOut;
  const openAr = invoices.filter((i) => i.status !== "paid").reduce((s, i) => s + i.totalAmount, 0);
  const pendingCommissions = transactions.filter((t) => t.commissionStatus === "pending");

  const checks = [
    Boolean(activeCompany.companyName && activeCompany.cin),
    documents.some((d) => d.status === "signed"),
    meetings.some((m) => m.status === "minutes_signed"),
    contractors.length === 0 || contractors.every((c) => c.ipAssigned),
    deadlines.filter((d) => d.status === "due_soon").length === 0,
  ];
  const readinessScore = Math.round((checks.filter(Boolean).length / checks.length) * 100);

  return (
    <Suspense fallback={<div className="p-8 text-xs text-zinc-500">Loading workspace…</div>}>
      <ExecutiveDashboard
        key={activeCompany.id}
        userName={session.name}
        activeCompany={activeCompany}
        companies={companies}
        netProfit={netProfit}
        totalPayIn={totalPayIn}
        openAr={openAr}
        monthlyPayroll={monthlyPayroll}
        headcount={employees.length}
        contractorCount={contractors.length}
        readinessScore={readinessScore}
        upcomingDeadlines={deadlines.filter((d) => d.status !== "filed")}
        recentDocs={documents}
        recentInvoices={invoices}
        pendingCommissions={pendingCommissions}
      />
    </Suspense>
  );
}
