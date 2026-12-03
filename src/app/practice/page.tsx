import type { Metadata } from "next";
import { requirePageSession } from "@/lib/access/server";
import { PracticeWorkspaceLazy } from "@/components/firm/lazy";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Practice · Stakethread",
  description: "For CA/CS firms: every client, who owns it, document requests, UDIN log and bulk actions.",
};

export default async function PracticePage() {
  // Access to the data itself is checked by /api/firm against the active organisation.
  await requirePageSession("/practice");
  return <PracticeWorkspaceLazy />;
}
