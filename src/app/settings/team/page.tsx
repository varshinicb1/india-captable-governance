import type { Metadata } from "next";
import { asc, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { pickActiveFirmId } from "@/lib/access/accounts";
import { listVisibleStartupIds, requirePageOrgSession } from "@/lib/access/server";
import { TeamSettings, type TeamCompany } from "@/components/account/team-settings";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Team & roles" };

export default async function TeamPage() {
  const ctx = await requirePageOrgSession("/settings/team");
  const db = await getDb();
  const firmId = pickActiveFirmId(ctx.user, ctx.memberships);
  const activeOrg = ctx.memberships.orgs.find((o) => o.firmId === firmId) ?? null;

  // Companies whose people this user may see: the organisation's companies they can open, plus companies
  // where they hold a company-admin role through a direct invitation.
  const companies = new Map<string, TeamCompany>();
  if (activeOrg) {
    const visible = await listVisibleStartupIds();
    const rows = await db
      .select({ id: schema.startups.id, name: schema.startups.name, slug: schema.startups.slug })
      .from(schema.startups)
      .where(eq(schema.startups.firmId, activeOrg.firmId))
      .orderBy(asc(schema.startups.name));
    for (const r of rows) if (visible.has(r.id)) companies.set(r.id, { ...r, viaOrg: true });
  }
  for (const c of ctx.memberships.companies) {
    if (c.role === "company_admin" && !companies.has(c.startupId)) {
      companies.set(c.startupId, { id: c.startupId, name: c.startupName, slug: c.startupSlug, viaOrg: false });
    }
  }

  return (
    <TeamSettings
      activeOrg={activeOrg ? { id: activeOrg.firmId, name: activeOrg.firmName, kind: activeOrg.firmKind, role: activeOrg.role } : null}
      organisations={ctx.memberships.orgs.map((o) => ({ id: o.firmId, name: o.firmName, kind: o.firmKind, role: o.role }))}
      companies={[...companies.values()]}
      emailVerified={Boolean(ctx.user.emailVerifiedAt)}
      authProvider={ctx.user.authProvider}
    />
  );
}
