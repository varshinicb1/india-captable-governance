import { and, eq, isNotNull } from "drizzle-orm";
import { getDb, schema } from "@/db";

/**
 * Complimentary full access for a hand-picked list of people.
 *
 * BILLING_COMP_EMAILS holds the list (comma, semicolon or whitespace separated). An
 * organisation gets the top plan while at least one of its OWNERS has a listed email
 * that they have VERIFIED. Members with other roles never count, so a listed person who
 * is invited into someone else's workspace doesn't unlock it. Removing an email from the
 * list removes the access on the next request; nothing is written to the database.
 */
export const COMP_ALLOWLIST_PLAN = "practice_scale" as const;
export const COMP_ALLOWLIST_COMPANIES = 75;

export function parseCompAllowlist(raw: string | undefined | null): Set<string> {
  const out = new Set<string>();
  for (const part of (raw ?? "").split(/[\s,;]+/)) {
    const email = part.trim().toLowerCase();
    // Only full addresses. A bare domain or wildcard is ignored on purpose.
    if (/^[^\s@*]+@[^\s@*]+\.[^\s@*]+$/.test(email)) out.add(email);
  }
  return out;
}

export function compAllowlist(): Set<string> {
  return parseCompAllowlist(process.env.BILLING_COMP_EMAILS);
}

/** Pure check used by tests and by the DB lookup below. */
export function ownersQualify(owners: { email: string; role: string; emailVerifiedAt: Date | null }[], list: Set<string>): boolean {
  if (list.size === 0) return false;
  return owners.some((o) => o.role === "owner" && o.emailVerifiedAt !== null && list.has(o.email.trim().toLowerCase()));
}

export async function isCompAllowlistedOrg(orgId: string): Promise<boolean> {
  const list = compAllowlist();
  if (list.size === 0) return false;
  const db = await getDb();
  const owners = await db
    .select({ email: schema.workspaceUsers.email, role: schema.orgMemberships.role, emailVerifiedAt: schema.workspaceUsers.emailVerifiedAt })
    .from(schema.orgMemberships)
    .innerJoin(schema.workspaceUsers, eq(schema.workspaceUsers.id, schema.orgMemberships.userId))
    .where(and(eq(schema.orgMemberships.firmId, orgId), eq(schema.orgMemberships.role, "owner"), isNotNull(schema.workspaceUsers.emailVerifiedAt)));
  return ownersQualify(owners, list);
}
