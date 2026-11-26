import { listAuditEntries, verifyAuditChain } from "@/lib/security/audit-chain";
import { listStartups } from "@/lib/queries";
import { AuditLedgerView } from "@/components/audit-ledger-view";

export const dynamic = "force-dynamic";

export default async function AuditPage() {
  const [verification, entries, startups] = await Promise.all([
    verifyAuditChain(),
    listAuditEntries(120),
    listStartups(),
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
      }))}
    />
  );
}
