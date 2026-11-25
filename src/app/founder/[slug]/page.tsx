import { notFound } from "next/navigation";
import { getDrafts, getInstruments, getLinks, getStartupBySlug, linkState } from "@/lib/queries";
import { FounderDashboard } from "@/components/founder-dashboard";

export const dynamic = "force-dynamic";

export default async function FounderPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const startup = await getStartupBySlug(slug);
  if (!startup) notFound();

  const [instruments, drafts, links] = await Promise.all([
    getInstruments(startup.id),
    getDrafts(startup.id),
    getLinks(startup.id),
  ]);

  const now = new Date();

  return (
    <FounderDashboard
      startup={startup}
      instruments={instruments}
      drafts={drafts}
      shareLinks={links.map((l) => ({ ...l, state: linkState(l, now) }))}
    />
  );
}
