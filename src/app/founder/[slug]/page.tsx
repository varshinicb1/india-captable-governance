import { redirect } from "next/navigation";
import { requirePageStartupAccess } from "@/lib/access/server";
import type { Permission } from "@/lib/access/rbac";
import { getDrafts, getInstruments, getLinks, linkState } from "@/lib/queries";
import { FounderDashboard } from "@/components/founder-dashboard";
import { JurisdictionProvider } from "@/jurisdictions/react";

export const dynamic = "force-dynamic";

export default async function FounderPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await requirePageStartupAccess(slug, "company:read", `/founder/${slug}`);
  const startup = ctx.startup!;
  const can = (p: Permission) => ctx.permissions.has(p);
  // ESOP holders get their own equity portal instead of the founder view of their one row.
  if (!can("captable:read") && ctx.holderName?.trim()) redirect(`/me?company=${encodeURIComponent(slug)}`);
  const [allInstruments, drafts, links] = await Promise.all([
    can("captable:read") || can("holdings:read_own") ? getInstruments(startup.id) : Promise.resolve([]),
    can("drafts:read") ? getDrafts(startup.id) : Promise.resolve([]),
    can("links:manage") ? getLinks(startup.id) : Promise.resolve([]),
  ]);
  const holder = ctx.holderName?.trim().toLowerCase();
  const instruments = can("captable:read")
    ? allInstruments
    : allInstruments.filter((i) => holder && i.holder.trim().toLowerCase() === holder);

  const now = new Date();

  return (
    <JurisdictionProvider company={{ jurisdiction: startup.jurisdiction, country: startup.country, currency: startup.currency }}>
    <FounderDashboard
      startup={startup}
      instruments={instruments}
      drafts={drafts}
      canOpenWorkspace={can("captable:read")}
      shareLinks={links.map((l) => ({ ...l, state: linkState(l, now) }))}
    />
    </JurisdictionProvider>
  );
}
