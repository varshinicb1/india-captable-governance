import type { Metadata } from "next";
import { requirePageSession, requirePageStartupAccess } from "@/lib/access/server";
import { loadHolderView } from "@/lib/portal/store";
import { EquityPortal } from "@/components/portal/equity-portal";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "My equity — Stakethread",
  description: "Your option grants, vesting timeline and an estimate of what your equity is worth.",
};

/**
 * Employee equity portal. Lists only the companies where the signed-in person has a membership linked
 * to a cap-table holder name, and shows only that holder's own grants and shares.
 */
export default async function MyEquityPage({ searchParams }: { searchParams: Promise<{ company?: string }> }) {
  const ctx = await requirePageSession("/me");
  const { company } = await searchParams;
  const linked = ctx.memberships.companies.filter((c) => c.holderName?.trim());
  const companies = linked.map((c) => ({ slug: c.startupSlug, name: c.startupName, role: c.role }));
  const selected = linked.find((c) => c.startupSlug === company) ?? linked[0];
  if (!selected) {
    return <EquityPortal view={null} companies={[]} userName={ctx.user.name} />;
  }
  const access = await requirePageStartupAccess(selected.startupSlug, "holdings:read_own", "/me");
  const view = await loadHolderView(access);
  return <EquityPortal view={view} companies={companies} userName={ctx.user.name} />;
}
