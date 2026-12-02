import { Suspense } from "react";
import type { Metadata } from "next";
import { requirePageOpsAccess } from "@/lib/access/server";
import { getLetterhead} from "@/lib/ops/store";
import { listComplianceDeadlines } from "@/lib/ops/extended-store";
import { ComplianceCalendar } from "@/components/ops/compliance-calendar";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "India & US Statutory Compliance Calendar — SutraLedger OS",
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
  const [activeCompany, companies, deadlines] = await Promise.all([
    getLetterhead(companyId),
    Promise.resolve(access.companies),
    listComplianceDeadlines(companyId),
  ]);

  return (
    <Suspense fallback={<div className="p-8 text-xs text-[#71717a]">Loading Compliance Calendar…</div>}>
      <ComplianceCalendar
        key={activeCompany.id}
        activeCompany={activeCompany}
        companies={companies}
        initialDeadlines={deadlines}
      />
    </Suspense>
  );
}
