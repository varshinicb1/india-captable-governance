import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ClientPortalLazy } from "@/components/client-portal/lazy";
import { isClientPortalPath } from "@/lib/client-portal/rules";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ firm: string; client: string }> }): Promise<Metadata> {
  const { firm, client } = await params;
  const path = `/${firm.toLowerCase()}/${client.toLowerCase()}`;
  return {
    title: "Client portal",
    description: "Private documents shared by your CA/CS firm.",
    robots: { index: false, follow: false, nocache: true },
    referrer: "no-referrer",
    // Installing from here opens this portal, not the firm workspace.
    manifest: isClientPortalPath(path) ? `/api/client-portal/manifest?p=${encodeURIComponent(path)}` : undefined,
  };
}

/**
 * A client's private portal: /<firm>/<client>. The page itself loads nothing; the browser asks
 * /api/client-portal, which shows documents only to a portal session for this exact client.
 */
export default async function ClientPortalPage({ params }: { params: Promise<{ firm: string; client: string }> }) {
  const { firm, client } = await params;
  if (!isClientPortalPath(`/${firm}/${client}`)) notFound();
  return <ClientPortalLazy firm={firm.toLowerCase()} client={client.toLowerCase()} />;
}
