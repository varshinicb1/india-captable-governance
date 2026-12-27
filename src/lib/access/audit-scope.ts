import { desc, inArray, or, eq, sql, type SQL } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getDataScope, listFirmIdsWithPermission, type UserMemberships } from "./accounts";

/**
 * Audit entries a user may see: entries for companies where they hold audit:read, entries about
 * organisations they own or administer (including organisation-level documents and exports, filed
 * with the organisation in the entry's trail), and their own account activity.
 *
 * Filtered in SQL so a busy ledger never hides a tenant's entries behind other tenants' newer ones.
 */
export async function listVisibleAuditEntries(user: { id: string }, memberships: UserMemberships, limit: number, blockedFirms: ReadonlySet<string> = new Set()) {
  const scope = await getDataScope(user.id, "audit:read", blockedFirms);
  const mayAudit = new Set(await listFirmIdsWithPermission(user.id, "audit:read"));
  const firmIds = [...new Set(memberships.orgs.filter((o) => (o.role === "owner" || o.role === "admin") && mayAudit.has(o.firmId) && !blockedFirms.has(o.firmId)).map((o) => o.firmId))];
  const startupIds = [...scope.startupIds];
  const t = schema.auditLogs;
  // Own account activity only where it isn't filed under a company (company entries follow company access).
  const clauses: SQL[] = [
    sql`(${t.startupId} IS NULL AND (${eq(t.resourceId, user.id)} OR ${t.metadata}->'trail'->'actor'->>'userId' = ${user.id}))`,
  ];
  if (startupIds.length > 0) clauses.push(inArray(t.startupId, startupIds));
  if (firmIds.length > 0) {
    clauses.push(sql`(${t.startupId} IS NULL AND ${t.resourceType} = 'firm' AND ${inArray(t.resourceId, firmIds)})`);
    // Organisation-level entries (no company) whose trail names one of these organisations.
    clauses.push(sql`(${t.startupId} IS NULL AND ${t.metadata}->'trail'->'account'->>'firmId' IN (${sql.join(firmIds.map((f) => sql`${f}`), sql`, `)}))`);
  }
  const db = await getDb();
  return db
    .select()
    .from(t)
    .where(or(...clauses))
    .orderBy(desc(t.seq))
    .limit(Math.max(1, Math.min(limit, 5000)));
}
