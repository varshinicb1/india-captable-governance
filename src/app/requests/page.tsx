import type { Metadata } from "next";
import { inArray } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { requirePageOrgSession } from "@/lib/access/server";
import { companyPermissions, isCompanyRole } from "@/lib/access/rbac";
import { ClientRequestsLazy } from "@/components/firm/lazy";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Document requests",
  description: "What your CA or CS has asked your company for, and a place to send it.",
};

export default async function RequestsPage({ searchParams }: { searchParams: Promise<{ company?: string }> }) {
  const { company } = await searchParams;
  const ctx = await requirePageOrgSession("/requests");
  // Only companies where the user is a member of the company itself (founder, admin, client user).
  const ids = ctx.memberships.companies
    .filter((c) => !ctx.blockedFirms.has(c.firmId) && isCompanyRole(c.role) && companyPermissions(c.role).has("documents:write"))
    .map((c) => c.startupId);
  const db = await getDb();
  const rows = ids.length
    ? await db.select({ id: schema.startups.id, slug: schema.startups.slug, name: schema.startups.name }).from(schema.startups).where(inArray(schema.startups.id, ids))
    : [];
  return <ClientRequestsLazy companies={rows} initialSlug={company ?? null} />;
}
