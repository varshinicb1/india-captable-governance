import { Suspense } from "react";
import type { Metadata } from "next";
import { listAccessibleStartupIds, requirePageOpsAccess } from "@/lib/access/server";
import { listStartups } from "@/lib/queries";
import { getLetterhead } from "@/lib/ops/store";
import { listOrgMembers } from "@/lib/org/store";
import { TemplateLibrary, type CompanyProfile } from "@/components/templates/template-library";

/** Cap-table companies this user can see, as a fallback source of name, CIN and city for drafts. */
async function loadProfiles(userId: string): Promise<CompanyProfile[]> {
  try {
    const ids = await listAccessibleStartupIds(userId);
    if (!ids.size) return [];
    return (await listStartups())
      .filter((s) => ids.has(s.id))
      .map((s) => ({ id: s.id, name: s.name, cin: s.cin, city: s.city, state: s.state, founderName: s.founderName }));
  } catch {
    return [];
  }
}

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Templates · Stakethread",
  description:
    "Ready-to-sign documents for Indian companies: NDAs, MoUs, advisor, commission and revenue share agreements, offer letters, board and shareholder resolutions, notices, minutes and policies.",
};

export default async function TemplatesPage({ searchParams }: { searchParams: Promise<{ company?: string }> }) {
  const { company } = await searchParams;
  const access = await requirePageOpsAccess(company, "/templates");
  const [letterhead, companies] = await Promise.all([getLetterhead(access.companyId), Promise.resolve(access.companies)]);
  const [org, profiles] = await Promise.all([
    listOrgMembers(letterhead.id).catch(() => []),
    loadProfiles(access.ctx.user.id),
  ]);
  return (
    <Suspense fallback={<div className="p-8 text-xs text-fg-muted">Loading templates…</div>}>
      <TemplateLibrary key={letterhead.id} letterhead={letterhead} companies={companies} org={org} profiles={profiles} />
    </Suspense>
  );
}
