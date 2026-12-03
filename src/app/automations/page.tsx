import { Suspense } from "react";
import type { Metadata } from "next";
import { requirePageOpsAccess } from "@/lib/access/server";
import { areaFilter } from "@/lib/access/ops-scope";
import { getLetterhead, listOpsDocuments } from "@/lib/ops/store";
import {
  listBoardMeetings,
  listComplianceDeadlines,
  listContractors,
} from "@/lib/ops/extended-store";
import { AutomationsHub } from "@/components/ops/automations-hub";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Automations · Stakethread",
  description:
    "Run new-hire onboarding, US–India transfer pricing, month-end close and diligence fixes in a few clicks.",
};

export default async function AutomationsPage({
  searchParams,
}: {
  searchParams: Promise<{ company?: string }>;
}) {
  const { company } = await searchParams;
  const access = await requirePageOpsAccess(company, "/automations");
  const companyId = access.companyId;
  const [activeCompany, companies, documents, contractors, meetings, deadlines] = await Promise.all([
    getLetterhead(companyId),
    Promise.resolve(access.companies),
    listOpsDocuments(companyId).then((r) => areaFilter(access.ctx.permissions).documents(r)),
    listContractors(companyId).then((r) => areaFilter(access.ctx.permissions).only("finance", r)),
    listBoardMeetings(companyId).then((r) => areaFilter(access.ctx.permissions).only("secretarial", r)),
    listComplianceDeadlines(companyId),
  ]);

  const allIpSigned = contractors.length === 0 || contractors.every((c) => c.ipAssigned);
  const hasSignedMinutes = meetings.some((m) => m.status === "minutes_signed");
  const hasSignedDocs = documents.some((d) => d.status === "signed");
  const hasNoDueSoon = deadlines.filter((d) => d.status === "due_soon").length === 0;
  const hasLetterhead = Boolean(activeCompany.companyName && activeCompany.cin);

  const checks = [
    { label: "Official Letterhead & Tax IDs", passed: hasLetterhead, detail: activeCompany.cin },
    { label: "Signed Vault Artifacts", passed: hasSignedDocs, detail: `${documents.length} docs` },
    { label: "Signed Board Minutes", passed: hasSignedMinutes, detail: `${meetings.length} entries` },
    { label: "100% Contractor PIIA / IP", passed: allIpSigned, detail: `${contractors.length} contractors` },
    { label: "Statutory Deadlines Clear", passed: hasNoDueSoon, detail: `${deadlines.length} tracked` },
  ];
  const readinessScore = Math.round((checks.filter((c) => c.passed).length / checks.length) * 100);

  return (
    <Suspense fallback={<div className="p-8 text-xs text-fg-muted">Loading Automations…</div>}>
      <AutomationsHub
        key={activeCompany.id}
        activeCompany={activeCompany}
        companies={companies}
        readinessScore={readinessScore}
        diligenceChecks={checks}
      />
    </Suspense>
  );
}
