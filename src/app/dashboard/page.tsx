import { listAccessibleStartupIds, requirePageOpsAccess } from "@/lib/access/server";
import { Suspense, type ReactNode } from "react";
import { redirect } from "next/navigation";
import { areaFilter } from "@/lib/access/ops-scope";
import { getLetterhead, listHrEmployees, listOpsDocuments } from "@/lib/ops/store";
import { listBoardMeetings, listComplianceDeadlines, listContractors } from "@/lib/ops/extended-store";
import { ExecutiveDashboard } from "@/components/ops/executive-dashboard";
import { listBooksAccess } from "@/lib/books/access";
import { booksDates } from "@/lib/books/date-source";
import { gstNoteFor, ownDates, type DateSource } from "@/lib/books/dates";
import { booksQueueItems, monthName } from "@/lib/books/today";
import { resolveCompany } from "@/lib/ops/company-link";
import { buildTodayQueue, complianceArea, sortToday } from "@/lib/today/actions";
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
  if (!company && access.ctx.memberships.orgs.find((o) => o.firmId === access.ctx.firmId)?.firmKind === "practice") redirect("/practice/today");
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
    match,
  ] = await Promise.all([
    getLetterhead(companyId),
    Promise.resolve(access.companies),
    listHrEmployees(companyId).then((r) => view.only("hr", r)),
    listOpsDocuments(companyId).then((r) => view.documents(r)),
    listContractors(companyId).then((r) => view.only("finance", r)),
    listBoardMeetings(companyId).then((r) => view.only("secretarial", r)),
    listComplianceDeadlines(companyId),
    listAccessibleStartupIds(access.ctx.user.id).then((visible) => listStartups([...visible])),
    resolveCompany(companyId),
  ]);

  // Money on Today is the capital side (rounds, share capital) from the cap table. Bookkeeping lives in the accounting app.
  // The cap table that belongs to the company picked in the switcher, by id (company_letterheads.startup_id).
  // With one company on each side there is nothing to mix up, so its numbers show even before the two are matched.
  const linked = startups.find((st) => st.id === match.startupId);
  const primary = linked ?? (match.startupId === null && !match.several && companies.length <= 1 && startups.length === 1 ? startups[0] : undefined);
  const instruments = primary && access.ctx.permissions.has("captable:read") ? await getInstruments(primary.id) : [];
  const cap = primary ? shareCapital(primary, instruments) : null;

  // A name that fits several cap tables is never guessed: someone who can edit the company says which one it is.
  const mine = new Set(startups.map((st) => st.id));
  const candidates = access.ctx.permissions.has("ops:write") ? match.candidates.filter((c) => mine.has(c.id)) : [];
  const askWhich =
    candidates.length > 0 && (match.several || (await listBooksAccess(access.ctx.user.id, candidates.map((c) => c.id))).length > 0);

  const q = `?company=${encodeURIComponent(activeCompany.id)}`;
  const readinessFor = (dates: typeof deadlines) => [
    { label: "Company kit (letterhead, seal, first documents)", ok: documents.some((d) => d.docType.startsWith("kit:")), href: "/onboarding" },
    { label: "Letterhead and company IDs", ok: Boolean(activeCompany.companyName && activeCompany.cin), href: `/letterhead${q}` },
    { label: "A signed document in the vault", ok: documents.some((d) => d.status === "signed"), href: `/studio${q}` },
    { label: "Signed board minutes", ok: meetings.some((m) => m.status === "minutes_signed"), href: `/boardroom${q}` },
    { label: "IP agreements from contractors", ok: contractors.length === 0 || contractors.every((c) => c.ipAssigned), href: `/contractors${q}` },
    { label: "Filings due this week", ok: dates.filter((d) => d.status === "due_soon").length === 0, href: `/calendar${q}` },
  ];
  const today = new Date().toISOString().slice(0, 10);
  // Invoices and commissions are no longer part of this product; their old records stay stored but don't drive Today.
  const areasFor = (dates: typeof deadlines) => {
    const areaMap = new Map<string, { label: string; done: number; total: number; late: boolean }>();
    for (const d of dates) {
      const label = complianceArea(d.authority);
      const a = areaMap.get(label) ?? { label, done: 0, total: 0, late: false };
      a.total += 1;
      if (d.status === "filed") a.done += 1;
      else if (d.dueDate < today) a.late = true;
      areaMap.set(label, a);
    }
    return [...areaMap.values()].sort((x, y) => Number(y.late) - Number(x.late) || x.label.localeCompare(y.label));
  };

  // Books, when they are switched on, linked and this person's role may see them. Never without a certain match.
  const { access: booksAccess, first, load } = await booksDates(access.ctx, linked?.id ?? null);

  const screen = (source: DateSource) => {
    const books = source.state === "books" ? source.books : null;
    const dates = ownDates(deadlines, source);
    const own = buildTodayQueue({ companyQuery: q, deadlines: dates, invoices: [], transactions: [], documents, meetings, contractors });
    return (
      <ExecutiveDashboard
        key={activeCompany.id}
        userName={access.ctx.name}
        activeCompany={activeCompany}
        companies={companies}
        queue={books && booksAccess ? sortToday([...own, ...booksQueueItems(books, booksAccess.slug)]) : own}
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
        readiness={readinessFor(dates)}
        capTableHref={primary ? `/startups/${primary.slug}` : askWhich || match.several ? null : "/onboarding"}
        areas={areasFor(dates)}
        gstNote={gstNoteFor(source.state)}
        whichCapTable={askWhich ? candidates.map((c) => ({ id: c.id, name: c.name, cin: c.cin })) : []}
        books={
          books && booksAccess
            ? {
                slug: booksAccess.slug,
                mode: books.providerMode ?? null,
                finishSetup: !books.setupComplete && booksAccess.role === "owner",
                bank: books.bank?.amount ?? null,
                receivable: books.receivable ?? null,
                gst: books.gst ? { month: monthName(books.gst.period), toPay: books.gst.toPay, inputCredit: books.gst.inputCredit } : null,
              }
            : null
        }
      />
    );
  };

  if (!load) return <Suspense fallback={LOADING}>{screen(first)}</Suspense>;
  // Today never waits for the books: it shows at once, and says that the GST dates are still on their way.
  return <Suspense fallback={screen(first)}><WithBooks load={load()} screen={screen} /></Suspense>;
}

const LOADING = <div className="p-8 text-xs text-fg-muted">Loading workspace…</div>;

async function WithBooks({ load, screen }: { load: Promise<DateSource>; screen: (source: DateSource) => ReactNode }) {
  return screen(await load);
}
