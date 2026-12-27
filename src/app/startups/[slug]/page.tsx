import { redirect } from "next/navigation";
import { requirePageStartupAccess } from "@/lib/access/server";
import type { Permission } from "@/lib/access/rbac";
import { getDocuments, getDrafts, getInstruments, getLedgerData, getLinks, linkState } from "@/lib/queries";
import { activeProvider } from "@/lib/ai";
import { CAP_TABLE_TABS, hasTab } from "@/lib/tab-groups";
import { StartupWorkspace } from "@/components/workspace/startup-workspace";
import { getCompanyFilings } from "@/lib/filings/queue";
import { auditRequestFromHeaders, recordSensitiveView } from "@/lib/audit/trail";

export const dynamic = "force-dynamic";

/** What each screen reads, where that is more than the cap table. */
const NEEDS: Partial<Record<string, Permission>> = { filings: "filings:read", drafts: "drafts:read", dataroom: "documents:read" };

export default async function StartupPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const { slug } = await params;
  const { tab } = await searchParams;
  const ctx = await requirePageStartupAccess(slug, "company:read", `/startups/${slug}`);
  const startup = ctx.startup!;
  const can = (p: Permission) => ctx.permissions.has(p);
  // People who can only see their own holdings (ESOP holders) get the founder-style view instead.
  if (!can("captable:read")) redirect(`/founder/${slug}`);

  // Ledger first: it backfills opening balances that the instrument read should see alongside.
  const ledger = await getLedgerData(startup);
  const filings = can("filings:read") ? await getCompanyFilings(startup) : { packs: [] };
  const [instruments, drafts, documents, links] = await Promise.all([
    getInstruments(startup.id),
    can("drafts:read") ? getDrafts(startup.id) : Promise.resolve([]),
    can("documents:read") ? getDocuments(startup.id) : Promise.resolve([]),
    can("links:manage") ? getLinks(startup.id) : Promise.resolve([]),
  ]);

  // The workspace shows the full cap table and registers (PAN, addresses): a sensitive view. Repeat
  // opens by the same person within 15 minutes count once, so moving between tabs doesn't flood the trail.
  await recordSensitiveView(
    await auditRequestFromHeaders(),
    ctx,
    { action: "captable.viewed", resourceType: "cap_table", resourceId: startup.id, summary: "Opened the full cap table and registers" },
    15 * 60_000,
  );

  const now = new Date();
  const defaultTab = tab && hasTab(CAP_TABLE_TABS, tab) ? tab : "captable";

  return (
    <StartupWorkspace
      defaultTab={defaultTab}
      canEditCountry={can("company:update")}
      noAccess={Object.entries(NEEDS).flatMap(([id, p]) => (p && !can(p) ? [id] : []))}
      initial={{
        startup,
        instruments,
        drafts,
        documents,
        shareLinks: links.map((l) => ({ ...l, state: linkState(l, now) })),
        aiProvider: activeProvider(),
        events: ledger.events,
        stakeholders: ledger.stakeholders,
        filings: filings.packs,
      }}
    />
  );
}
