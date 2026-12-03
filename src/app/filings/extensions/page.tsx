import type { Metadata } from "next";
import { requirePageSession } from "@/lib/access/server";
import { pickActiveFirmId } from "@/lib/access/accounts";
import { listOverrides } from "@/lib/registers/g2-store";
import { isPlatformAdmin } from "@/lib/filings/platform-admin";
import { DueDateExtensionsLazy as DueDateExtensions } from "@/components/filings/lazy";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Due-date extensions — Stakethread",
  description: "Move a statutory due date once when the MCA or CBDT extends it, and every company's calendar follows.",
};

export default async function ExtensionsPage() {
  const ctx = await requirePageSession("/filings/extensions");
  const firmId = pickActiveFirmId(ctx.user, ctx.memberships);
  const overrides = await listOverrides(firmId);
  return <DueDateExtensions initial={overrides} platformAdmin={isPlatformAdmin(ctx.user)} />;
}
