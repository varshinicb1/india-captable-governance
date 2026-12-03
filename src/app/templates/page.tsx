import { Suspense } from "react";
import type { Metadata } from "next";
import { requirePageOpsAccess } from "@/lib/access/server";
import { getLetterhead } from "@/lib/ops/store";
import { listOrgMembers } from "@/lib/org/store";
import { TemplateLibrary } from "@/components/templates/template-library";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Templates · SutraLedger",
  description:
    "Ready-to-sign documents for Indian companies: NDAs, MoUs, advisor, commission and revenue share agreements, offer letters, board and shareholder resolutions, notices, minutes and policies.",
};

export default async function TemplatesPage({ searchParams }: { searchParams: Promise<{ company?: string }> }) {
  const { company } = await searchParams;
  const access = await requirePageOpsAccess(company, "/templates");
  const [letterhead, companies] = await Promise.all([getLetterhead(access.companyId), Promise.resolve(access.companies)]);
  const org = await listOrgMembers(letterhead.id).catch(() => []);
  return (
    <Suspense fallback={<div className="p-8 text-xs text-fg-muted">Loading templates…</div>}>
      <TemplateLibrary key={letterhead.id} letterhead={letterhead} companies={companies} org={org} />
    </Suspense>
  );
}
