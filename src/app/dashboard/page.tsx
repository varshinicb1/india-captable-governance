import { listAccessibleStartupIds, requirePageOpsAccess } from "@/lib/access/server";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { areaFilter } from "@/lib/access/ops-scope";
import { getLetterhead, listHrEmployees, listOpsDocuments } from "@/lib/ops/store";
import { listBoardMeetings, listComplianceDeadlines, listContractors } from "@/lib/ops/extended-store";
import { ExecutiveDashboard } from "@/components/ops/executive-dashboard";
import { buildTodayQueue, complianceArea } from "@/lib/today/actions";
import { getInstruments, listStartups } from "@/lib/queries";
import { fundingRounds, shareCapital } from "@/lib/capital/capital";

export const dynamic = "force-dynamic";

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ company?: string }>;
}) {
  const { company } = await searchParams;
  const access = await requirePageOpsAccess(company, "/dashboard");
  const companyId = access.companyId;
  // CA/CS firms start from all their clients, not from one company's position.
  if (!company && access.ctx.memberships.orgs.find((o) => o.firmId === access.ctx.firmId)?.firmKind === "practice") redirect("/practice");
  // Each role sees only its own areas: HR never gets the books, Finance never gets salaries.
  const view = areaFilter(access.ctx.permissions);
  const [
    activeCompany,
    companies,
    employees,
    documents,
    contractors,
    meetings,
    deadlines,
    startups,
  ] = await Promise.all([
    getLetterhead(companyId),
    Promise.resolve(access.companies),
    listHrEmployees(companyId).then((r) => view.only("hr", r)),
    listOpsDocuments(companyId).then((r) => view.documents(r)),
    listContractors(companyId).then((r) => view.only("finance", r)),
    listBoardMeetings(companyId).then((r) => view.only("secretarial", r)),
    listComplianceDeadlines(companyId),
    listAccessibleStartupIds(access.ctx.user.id).then((visible) => listStartups([...visible])),
  ]);

  // Money on Today is the capital side (rounds, share capital) from the cap table. Bookkeeping lives in the accounting app.
  // The cap table that belongs to the company picked in the switcher (they share a name, as on the firm
  // dashboard). Without this, Today showed the sample company's money under the founder's own company.
  const norm = (n: string) => n.trim().toLowerCase();
  const primary =
    startups.find((st) => norm(st.name) === norm(activeCompany.companyName)) ??
    (companies.length <= 1 ? startups[0] : undefined);
  const instruments = primary && access.ctx.permissions.has("captable:read") ? await getInstruments(primary.id) : [];
  const cap = primary ? shareCapital(primary, instruments) : null;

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
  // Invoices and commissions are no longer part of this product; their old records stay stored but don't drive Today.
  const queue = buildTodayQueue({ companyQuery: q, deadlines, invoices: [], transactions: [], documents, meetings, contractors });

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
        capital={{
          raisedInr: cap?.totalRaisedInr ?? 0,
          rounds: fundingRounds(instruments, []).length,
          paidUpInr: cap?.paidUpCapitalInr ?? 0,
          authorisedInr: cap?.authorisedCapitalInr ?? 0,
          headroomPct: cap?.headroomPct ?? 0,
          href: primary ? `/capital/${primary.slug}` : "/onboarding",
        }}
        headcount={employees.length}
        contractorCount={contractors.length}
        readiness={readiness}
        capTableHref={primary ? `/startups/${primary.slug}` : "/onboarding"}
        areas={areas}
      />
    </Suspense>
  );
}
