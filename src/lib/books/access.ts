import { inArray } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getUserMemberships, listAccessibleStartupIds } from "@/lib/access/accounts";
import type { AccessContext } from "@/lib/access/guard";
import { listMemberAccessForUser, memberMayOpenCompany } from "@/lib/access/member-access";
import { listAssignments } from "@/lib/firm/store";
import { booksConfigured } from "./config";
import { revokePerson } from "./client";
import type { PassPerson } from "./pass";
import { booksRole, type PassRole } from "./roles";
import { listBooksLinks } from "./store";

/** One company whose books this person may open: switched on, and their role gets a pass. */
export interface BooksAccess {
  startupId: string;
  slug: string;
  name: string;
  role: PassRole;
  linked: boolean;
  linkedOn: string | null;
}

/**
 * The companies whose books this person may open, worked out fresh from their current roles, member rules and
 * assignments every time. `only` narrows it to some companies; it never widens it.
 */
export async function listBooksAccess(userId: string, only?: string[]): Promise<BooksAccess[]> {
  if (!booksConfigured()) return [];
  const visible = await listAccessibleStartupIds(userId);
  const links = await listBooksLinks(only ? only.filter((id) => visible.has(id)) : [...visible]);
  if (links.size === 0) return [];
  const db = await getDb();
  const [startups, memberships, rules] = await Promise.all([
    db
      .select({ id: schema.startups.id, slug: schema.startups.slug, name: schema.startups.name, firmId: schema.startups.firmId })
      .from(schema.startups)
      .where(inArray(schema.startups.id, [...links.keys()])),
    getUserMemberships(userId),
    listMemberAccessForUser(userId),
  ]);
  const orgRoleOf = new Map(memberships.orgs.map((o) => [o.firmId, o.role]));
  const companyRoleOf = new Map(memberships.companies.map((c) => [c.startupId, c.role]));
  const proFirms = [...new Set(startups.map((s) => s.firmId))].filter((f) => orgRoleOf.get(f) === "professional");
  const assigned = new Set(
    (await Promise.all(proFirms.map(listAssignments))).flat().filter((a) => a.leadUserId === userId || a.reviewerUserId === userId).map((a) => a.startupId),
  );
  return startups.flatMap((s) => {
    const rule = rules.get(s.firmId);
    const memberRole = orgRoleOf.get(s.firmId) ?? null;
    const role = booksRole({
      orgRole: memberMayOpenCompany(memberRole, rule, s.id) ? memberRole : null,
      companyRole: companyRoleOf.get(s.id) ?? null,
      revoked: rule?.revoked ?? [],
      assigned: assigned.has(s.id) || Boolean(rule?.companyIds?.includes(s.id)),
    });
    return role ? [{ startupId: s.id, slug: s.slug, name: s.name, role, linked: links.get(s.id)!.status === "linked", linkedOn: links.get(s.id)!.linkedOn }] : [];
  });
}

export async function getBooksAccess(userId: string, startupId: string): Promise<BooksAccess | null> {
  return (await listBooksAccess(userId, [startupId]))[0] ?? null;
}

/** Who a pass is for. MFA is claimed only when the person has it set up and this session passed it. */
export function passPerson(ctx: Pick<AccessContext, "user" | "session">): PassPerson {
  return { userId: ctx.user.id, name: ctx.user.name, email: ctx.user.email, mfa: ctx.user.mfaEnabled && ctx.session.mfaVerified };
}

/**
 * Call before changing someone's roles or access, then call the function it returns afterwards. For each linked
 * company where they lost access or their role changed, MyCA is told to end their sessions. The change here never
 * waits long for MyCA or fails because of it: without a new pass, access ends within 15 minutes anyway.
 */
export async function watchBooksAccess(person: { id: string; name: string; email: string }): Promise<() => Promise<void>> {
  const linked = async () => (await listBooksAccess(person.id)).filter((a) => a.linked);
  const before = await linked().catch(() => []);
  return async () => {
    if (before.length === 0) return;
    const now = new Map((await linked().catch(() => [])).map((a) => [a.startupId, a.role]));
    const who = { userId: person.id, name: person.name, email: person.email, mfa: false };
    const ended = before.filter((a) => now.get(a.startupId) !== a.role);
    await Promise.all(ended.map((a) => revokePerson({ person: who, company: a.startupId }, { timeoutMs: 3_000 })));
  };
}

/** The same, for the staff who lead or review these client companies, before that is changed. */
export async function watchAssignedStaff(firmId: string, startupIds: string[]): Promise<() => Promise<void>> {
  if (!booksConfigured()) return async () => {};
  const touched = (await listAssignments(firmId)).filter((a) => startupIds.includes(a.startupId));
  const userIds = [...new Set(touched.flatMap((a) => [a.leadUserId, a.reviewerUserId]).filter((id): id is string => id !== null))];
  if (userIds.length === 0) return async () => {};
  const db = await getDb();
  const people = await db.select().from(schema.workspaceUsers).where(inArray(schema.workspaceUsers.id, userIds));
  const ends = await Promise.all(people.map(watchBooksAccess));
  return async () => void (await Promise.all(ends.map((end) => end())));
}
