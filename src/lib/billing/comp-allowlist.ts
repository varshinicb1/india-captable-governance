import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";

/**
 * Complimentary full access for a hand-picked list of people.
 *
 * BILLING_COMP_EMAILS holds the list (comma, semicolon or whitespace separated). An
 * organisation gets the top plan while at least one of its OWNERS has a listed email
 * that they have VERIFIED. Members with other roles never count, so a listed person who
 * is invited into someone else's workspace doesn't unlock it. Removing an email from the
 * list removes the access on the next request; nothing is written to the database.
 *
 * BILLING_COMP_GRANDFATHER_BEFORE (an ISO timestamp) lets accounts that already existed
 * before that moment qualify without a verified email. Emails are unique, so nobody can
 * take over an address that was registered before the cutoff. Accounts created later
 * still need to verify their email.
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

export function grandfatherCutoff(raw = process.env.BILLING_COMP_GRANDFATHER_BEFORE): Date | null {
  if (!raw?.trim()) return null;
  const d = new Date(raw.trim());
  return Number.isNaN(d.getTime()) ? null : d;
}

type OwnerRow = { email: string; role: string; emailVerifiedAt: Date | null; createdAt?: Date | null };

/** Pure check used by tests and by the DB lookup below. */
export function ownersQualify(owners: OwnerRow[], list: Set<string>, cutoff: Date | null = null): boolean {
  if (list.size === 0) return false;
  return owners.some((o) => {
    if (o.role !== "owner" || !list.has(o.email.trim().toLowerCase())) return false;
    if (o.emailVerifiedAt !== null) return true;
    return Boolean(cutoff && o.createdAt && new Date(o.createdAt) < cutoff);
  });
}

export async function isCompAllowlistedOrg(orgId: string): Promise<boolean> {
  const list = compAllowlist();
  if (list.size === 0) return false;
  const db = await getDb();
  const owners = await db
    .select({
      email: schema.workspaceUsers.email,
      role: schema.orgMemberships.role,
      emailVerifiedAt: schema.workspaceUsers.emailVerifiedAt,
      createdAt: schema.workspaceUsers.createdAt,
    })
    .from(schema.orgMemberships)
    .innerJoin(schema.workspaceUsers, eq(schema.workspaceUsers.id, schema.orgMemberships.userId))
    .where(and(eq(schema.orgMemberships.firmId, orgId), eq(schema.orgMemberships.role, "owner")));
  return ownersQualify(owners, list, grandfatherCutoff());
}
