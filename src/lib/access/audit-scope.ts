import { listAuditEntries } from "@/lib/security/audit-chain";
import { getDataScope, type UserMemberships } from "./accounts";

/**
 * Audit entries a user may see: entries for companies where they hold audit:read, entries about
 * organisations they own or administer, and their own account activity.
 */
export async function listVisibleAuditEntries(user: { id: string }, memberships: UserMemberships, limit: number) {
  const scope = await getDataScope(user.id, "audit:read");
  const firmIds = new Set(memberships.orgs.filter((o) => o.role === "owner" || o.role === "admin").map((o) => o.firmId));
  const entries = await listAuditEntries(1000);
  return entries
    .filter((e) =>
      e.startupId
        ? scope.startupIds.has(e.startupId)
        : (e.resourceType === "firm" && firmIds.has(e.resourceId)) || e.resourceId === user.id,
    )
    .slice(0, limit);
}
