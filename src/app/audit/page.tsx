import { verifyScopedAuditChain } from "@/lib/security/audit-chain";
import { getDataScope } from "@/lib/access/accounts";
import { listVisibleAuditEntries } from "@/lib/access/audit-scope";
import { requirePageSession } from "@/lib/access/server";
import { listStartups } from "@/lib/queries";
import { AuditLedgerView } from "@/components/audit-ledger-view";
import { auditWhereFields } from "@/lib/audit/view";

export const dynamic = "force-dynamic";

export default async function AuditPage() {
  const ctx = await requirePageSession("/audit");
  const scope = await getDataScope(ctx.user.id, "audit:read");
  const [verification, entries, startups] = await Promise.all([
    verifyScopedAuditChain(scope.startupIds),
    listVisibleAuditEntries(ctx.user, ctx.memberships, 120),
    listStartups([...scope.startupIds]),
  ]);
  const byId = new Map(startups.map((s) => [s.id, { name: s.name, slug: s.slug }]));

  return (
    <AuditLedgerView
      initialVerification={verification}
      initialEntries={entries.map((e) => ({
        id: e.id,
        seq: e.seq,
        startupId: e.startupId,
        startupName: e.startupId ? byId.get(e.startupId)?.name ?? null : null,
        startupSlug: e.startupId ? byId.get(e.startupId)?.slug ?? null : null,
        actor: e.actor,
        action: e.action,
        resourceType: e.resourceType,
        resourceId: e.resourceId,
        summary: e.summary,
        prevHash: e.prevHash,
        entryHash: e.entryHash,
        createdAt: e.createdAt.toISOString(),
        ...auditWhereFields(e.metadata),
      }))}
    />
  );
}
