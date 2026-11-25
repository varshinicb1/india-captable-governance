import { notFound } from "next/navigation";
import { getDocuments, getDrafts, getInstruments, getLinks, getStartupBySlug, linkState } from "@/lib/queries";
import { activeProvider } from "@/lib/ai";
import { StartupWorkspace } from "@/components/workspace/startup-workspace";

export const dynamic = "force-dynamic";

const VALID_TABS = new Set(["captable", "round", "waterfall", "drafts", "dataroom"]);

export default async function StartupPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const { slug } = await params;
  const { tab } = await searchParams;
  const startup = await getStartupBySlug(slug);
  if (!startup) notFound();

  const [instruments, drafts, documents, links] = await Promise.all([
    getInstruments(startup.id),
    getDrafts(startup.id),
    getDocuments(startup.id),
    getLinks(startup.id),
  ]);

  const now = new Date();
  const defaultTab = tab && VALID_TABS.has(tab) ? tab : "captable";

  return (
    <StartupWorkspace
      defaultTab={defaultTab}
      initial={{
        startup,
        instruments,
        drafts,
        documents,
        shareLinks: links.map((l) => ({ ...l, state: linkState(l, now) })),
        aiProvider: activeProvider(),
      }}
    />
  );
}
