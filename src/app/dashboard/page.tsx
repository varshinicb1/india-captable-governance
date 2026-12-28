import { listVisibleStartupIds, requirePageOpsAccess } from "@/lib/access/server";
import { Suspense, type ReactNode } from "react";
import { redirect } from "next/navigation";
import { areaFilter } from "@/lib/access/ops-scope";
import { getLetterhead, listOpsDocuments } from "@/lib/ops/store";
import { listBoardMeetings, listComplianceDeadlines, listContractors } from "@/lib/ops/extended-store";
import { ExecutiveDashboard } from "@/components/ops/executive-dashboard";
import { listBooksAccess, passPerson } from "@/lib/books/access";
import { booksDates } from "@/lib/books/date-source";
import { gstNoteFor, ownDates, type DateSource } from "@/lib/books/dates";
import { loadNeedsYou, type NeedsYou } from "@/lib/books/needs-you";
import { NeedsYouToday } from "@/components/books/needs-list";
import { booksQueueItems, hasNoGst } from "@/lib/books/today";
import { resolveCompany } from "@/lib/ops/company-link";
import { mayOpen } from "@/lib/nav";
import { buildTodayQueue, sortToday } from "@/lib/today/actions";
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
  // CA/CS firms start from all their clients, not from one company's position.
  if (!company && access.ctx.memberships.orgs.find((o) => o.firmId === access.ctx.firmId)?.firmKind === "practice") redirect("/practice/today");
  // Each role sees only its own areas.
  const view = areaFilter(access.ctx.permissions);
  const [
    activeCompany,
    companies,
    documents,
    contractors,
    meetings,
    deadlines,
    startups,
    match,
  ] = await Promise.all([
    getLetterhead(companyId),
    Promise.resolve(access.companies),
    listOpsDocuments(companyId).then((r) => view.documents(r)),
    listContractors(companyId).then((r) => view.only("finance", r)),
    listBoardMeetings(companyId).then((r) => view.only("secretarial", r)),
    listComplianceDeadlines(companyId),
    listVisibleStartupIds().then((visible) => listStartups([...visible])),
    resolveCompany(companyId),
  ]);

  // The cap table that belongs to the company picked in the switcher, by id (company_letterheads.startup_id).
  // With one company on each side there is nothing to mix up, so its link shows even before the two are matched.
  const linked = startups.find((st) => st.id === match.startupId);
  const primary = linked ?? (match.startupId === null && !match.several && companies.length <= 1 && startups.length === 1 ? startups[0] : undefined);

  // A name that fits several cap tables is never guessed: someone who can edit every company says which one it is.
  const mine = new Set(startups.map((st) => st.id));
  const candidates = access.ctx.permissions.has("ops:write") && !access.ctx.allowedStartupIds ? match.candidates.filter((c) => mine.has(c.id)) : [];
  const askWhich =
    candidates.length > 0 && (match.several || (await listBooksAccess(access.ctx.user.id, candidates.map((c) => c.id))).length > 0);

  const q = `?company=${encodeURIComponent(activeCompany.id)}`;
  // What an investor's lawyer asks for first. Only what this person may open, since they can't fix the rest.
  const nav = { orgKind: null, hasCompany: false, perms: [...access.ctx.permissions] };
  const readiness = [
    { label: "Company kit (letterhead, seal, first documents)", ok: documents.some((d) => d.docType.startsWith("kit:")), href: "/onboarding" },
    { label: "Letterhead and company IDs", ok: Boolean(activeCompany.companyName && activeCompany.cin), href: `/letterhead${q}` },
    { label: "A signed document in the vault", ok: documents.some((d) => d.status === "signed"), href: `/studio${q}` },
    { label: "Signed board minutes", ok: meetings.some((m) => m.status === "minutes_signed"), href: `/boardroom${q}` },
    { label: "IP agreements from contractors", ok: contractors.length === 0 || contractors.every((c) => c.ipAssigned), href: `/contractors${q}` },
  ].filter((r) => mayOpen(r.href, nav));

  // Books, when they are switched on, linked and this person's role may see them. Never without a certain match.
  const { access: booksAccess, first, load } = await booksDates(access.ctx, linked?.id ?? null);

  // Asked for once and shown when it comes, in both the first and the final version of the page.
  const needs = booksAccess?.linked ? loadNeedsYou({ person: passPerson(access.ctx), company: booksAccess.startupId, role: booksAccess.role }, booksAccess.slug).catch((): NeedsYou => ({ state: "down" })) : null;
  const needsYou = needs && booksAccess ? <Suspense fallback={null}><NeedsYouWhenReady slug={booksAccess.slug} needs={needs} /></Suspense> : null;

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
        readiness={readiness}
        capTableHref={primary ? `/startups/${primary.slug}` : askWhich || match.several ? null : "/onboarding"}
        gstNote={gstNoteFor(source.state)}
        whichCapTable={askWhich ? candidates.map((c) => ({ id: c.id, name: c.name, cin: c.cin })) : []}
        needsYou={needsYou}
        books={
          books && booksAccess
            ? {
                slug: booksAccess.slug,
                registered: !hasNoGst(books),
                finishSetup: !books.setupComplete && booksAccess.role === "owner",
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

async function NeedsYouWhenReady({ slug, needs }: { slug: string; needs: Promise<NeedsYou> }) {
  return <NeedsYouToday slug={slug} needs={await needs} />;
}

async function WithBooks({ load, screen }: { load: Promise<DateSource>; screen: (source: DateSource) => ReactNode }) {
  return screen(await load);
}
