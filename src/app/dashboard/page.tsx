import { listAccessibleStartupIds, requirePageOpsAccess } from "@/lib/access/server";
import { Suspense } from "react";
import { areaFilter } from "@/lib/access/ops-scope";
import {
  getLetterhead,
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
import { buildTodayQueue, complianceArea } from "@/lib/today/actions";
import { listStartups } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ company?: string }>;
}) {
  const { company } = await searchParams;
  const access = await requirePageOpsAccess(company, "/dashboard");
  const companyId = access.companyId;
  // Each role sees only its own areas: HR never gets the books, Finance never gets salaries.
  const view = areaFilter(access.ctx.permissions);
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
    startups,
  ] = await Promise.all([
    getLetterhead(companyId),
    Promise.resolve(access.companies),
    listHrEmployees(companyId).then((r) => view.only("hr", r)),
    listOpsDocuments(companyId).then((r) => view.documents(r)),
    listFinanceTransactions(companyId).then((r) => view.only("finance", r)),
    listInvoices(companyId).then((r) => view.only("finance", r)),
    listContractors(companyId).then((r) => view.only("finance", r)),
    listBoardMeetings(companyId).then((r) => view.only("secretarial", r)),
    listComplianceDeadlines(companyId),
    listStartups().then(async (all) => {
      const visible = await listAccessibleStartupIds(access.ctx.user.id);
      return all.filter((st) => visible.has(st.id));
    }),
  ]);

  const monthlyPayroll = Math.round(employees.reduce((s, e) => s + e.annualCtcInr, 0) / 12);
  const totalPayIn = transactions.filter((t) => t.txType === "pay_in").reduce((s, t) => s + t.amountInr, 0);
  const totalPayOut = transactions.filter((t) => t.txType === "pay_out").reduce((s, t) => s + t.amountInr, 0);
  const netProfit = totalPayIn - totalPayOut;
  const openAr = invoices.filter((i) => i.status !== "paid").reduce((s, i) => s + i.totalAmount, 0);

  const q = `?company=${encodeURIComponent(activeCompany.id)}`;
  const readiness = [
    { label: "Company kit (letterhead, seal, first documents)", ok: documents.some((d) => d.docType.startsWith("kit:")), href: "/onboarding" },
    { label: "Letterhead and company IDs", ok: Boolean(activeCompany.companyName && activeCompany.cin), href: `/letterhead${q}` },
    { label: "A signed document in the vault", ok: documents.some((d) => d.status === "signed"), href: `/studio${q}` },
    { label: "Signed board minutes", ok: meetings.some((m) => m.status === "minutes_signed"), href: `/boardroom${q}` },
    { label: "IP agreements from contractors", ok: contractors.length === 0 || contractors.every((c) => c.ipAssigned), href: `/contractors${q}` },
    { label: "Filings due this week", ok: deadlines.filter((d) => d.status === "due_soon").length === 0, href: `/calendar${q}` },
  ];
  const today = new Date().toISOString().slice(0, 10);
  const unpaid = invoices.filter((i) => i.status !== "paid");
  const queue = buildTodayQueue({ companyQuery: q, deadlines, invoices, transactions, documents, meetings, contractors });

  const areaMap = new Map<string, { label: string; done: number; total: number; late: boolean }>();
  for (const d of deadlines) {
    const label = complianceArea(d.authority);
    const a = areaMap.get(label) ?? { label, done: 0, total: 0, late: false };
    a.total += 1;
    if (d.status === "filed") a.done += 1;
    else if (d.dueDate < today) a.late = true;
    areaMap.set(label, a);
  }
  const areas = [...areaMap.values()].sort((x, y) => Number(y.late) - Number(x.late) || x.label.localeCompare(y.label));

  return (
    <Suspense fallback={<div className="p-8 text-xs text-fg-muted">Loading workspace…</div>}>
      <ExecutiveDashboard
        key={activeCompany.id}
        userName={access.ctx.name}
        activeCompany={activeCompany}
        companies={companies}
        queue={queue}
        netProfit={netProfit}
        totalPayIn={totalPayIn}
        totalPayOut={totalPayOut}
        openAr={openAr}
        unpaidInvoices={unpaid.length}
        overdueInvoices={unpaid.filter((i) => i.dueDate < today).length}
        monthlyPayroll={monthlyPayroll}
        headcount={employees.length}
        contractorCount={contractors.length}
        readiness={readiness}
        capTableHref={`/startups/${startups[0]?.slug ?? "dhanu-climate"}`}
        areas={areas}
      />
    </Suspense>
  );
}
