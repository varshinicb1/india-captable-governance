import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requirePageOrgSession } from "@/lib/access/server";
import { PracticeWorkspaceLazy } from "@/components/firm/lazy";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Clients",
  description: "For CA/CS firms: every client, who owns it, document requests, UDIN log and bulk actions.",
};

export default async function PracticePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  // Access to the data itself is checked by /api/firm against the active organisation.
  await requirePageOrgSession("/practice");
  // Links sent before Today had its own page: hire requests, one company's status, the old first tab.
  const query = await searchParams;
  if (query.tab === "home" || query.invite || query.view || query.company) {
    const keep = Object.entries(query).flatMap(([k, v]) => (k !== "tab" && typeof v === "string" ? [[k, v]] : []));
    redirect(`/practice/today${keep.length ? `?${new URLSearchParams(keep)}` : ""}`);
  }
  return <PracticeWorkspaceLazy />;
}
