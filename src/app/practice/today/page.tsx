import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requirePageOrgSession } from "@/lib/access/server";
import { FirmTodayLazy } from "@/components/firm/lazy";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Today" };

/** What needs doing across every client of the firm. */
export default async function PracticeTodayPage() {
  const { memberships } = await requirePageOrgSession("/practice/today");
  if (!memberships.orgs.some((o) => o.firmKind === "practice")) redirect("/dashboard");
  return <FirmTodayLazy />;
}
