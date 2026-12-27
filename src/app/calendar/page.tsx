import { Suspense, type ReactNode } from "react";
import type { Metadata } from "next";
import { requirePageOpsAccess } from "@/lib/access/server";
import { getLetterhead} from "@/lib/ops/store";
import { listComplianceDeadlines } from "@/lib/ops/extended-store";
import { booksDates } from "@/lib/books/date-source";
import { gstNoteFor, showDates, type DateSource } from "@/lib/books/dates";
import { resolveCompany } from "@/lib/ops/company-link";
import { ComplianceCalendar } from "@/components/ops/compliance-calendar";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "India & US Statutory Compliance Calendar",
  description:
    "Track India ROC/GST/EPF/TDS/POSH and US IRS 83(b)/Delaware Franchise/1120/1099-NEC filing deadlines with penalty alerts.",
};

export default async function CalendarPage({
  searchParams,
}: {
  searchParams: Promise<{ company?: string }>;
}) {
  const { company } = await searchParams;
  const access = await requirePageOpsAccess(company, "/calendar");
  const companyId = access.companyId;
  const [activeCompany, companies, deadlines, match] = await Promise.all([
    getLetterhead(companyId),
    Promise.resolve(access.companies),
    listComplianceDeadlines(companyId),
    resolveCompany(companyId),
  ]);
  const { first, load } = await booksDates(access.ctx, match.startupId);

  const screen = (source: DateSource) => (
    <ComplianceCalendar
      key={`${activeCompany.id}:${source.state}`}
      activeCompany={activeCompany}
      companies={companies}
      initialDeadlines={showDates(deadlines, source)}
      gstNote={gstNoteFor(source.state)}
    />
  );
  if (!load) return <Suspense fallback={LOADING}>{screen(first)}</Suspense>;
  return <Suspense fallback={screen(first)}><WithBooks load={load()} screen={screen} /></Suspense>;
}

const LOADING = <div className="p-8 text-xs text-fg-muted">Loading your deadlines…</div>;

async function WithBooks({ load, screen }: { load: Promise<DateSource>; screen: (source: DateSource) => ReactNode }) {
  return screen(await load);
}
