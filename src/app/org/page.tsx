import { Suspense } from "react";
import type { Metadata } from "next";
import { getLetterhead, listCompanies } from "@/lib/ops/store";
import { listOrgMembers } from "@/lib/org/store";
import { OrgManager } from "@/components/org/org-manager";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Org chart · SutraLedger",
  description: "Directors, officers and team: roles, reporting lines and who may sign what. Feeds every template.",
};

export default async function OrgPage({ searchParams }: { searchParams: Promise<{ company?: string }> }) {
  const { company } = await searchParams;
  const [letterhead, companies] = await Promise.all([getLetterhead(company), listCompanies()]);
  const members = await listOrgMembers(letterhead.id);
  return (
    <Suspense fallback={<div className="p-8 text-xs text-fg-muted">Loading org chart…</div>}>
      <OrgManager key={letterhead.id} letterhead={letterhead} companies={companies} initial={members} />
    </Suspense>
  );
}
