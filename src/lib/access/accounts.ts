import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { applyMemberAccess, getMemberAccess, listMemberAccessForUser, memberMayOpenCompany } from "./member-access";
import {
  companyPermissions,
  effectivePermissions,
  isCompanyRole,
  isOrgRole,
  orgPermissions,
  type CompanyRole,
  type OrgRole,
  type Permission,
} from "./rbac";

export type FirmRow = typeof schema.firms.$inferSelect;
export type StartupRow = typeof schema.startups.$inferSelect;
export type UserRow = typeof schema.workspaceUsers.$inferSelect;

export interface OrgMembershipView {
  firmId: string;
  firmName: string;
  firmKind: string;
  role: OrgRole;
}

export interface CompanyMembershipView {
  startupId: string;
  startupSlug: string;
  startupName: string;
  firmId: string;
  role: CompanyRole;
  holderName: string | null;
}

export interface UserMemberships {
  orgs: OrgMembershipView[];
  companies: CompanyMembershipView[];
}

export async function getUserMemberships(userId: string): Promise<UserMemberships> {
  const db = await getDb();
  const orgRows = await db
    .select({ m: schema.orgMemberships, f: schema.firms })
    .from(schema.orgMemberships)
    .innerJoin(schema.firms, eq(schema.firms.id, schema.orgMemberships.firmId))
    .where(and(eq(schema.orgMemberships.userId, userId), isNull(schema.firms.deletedAt)))
    .orderBy(asc(schema.firms.name));
  const companyRows = await db
    .select({ m: schema.companyMemberships, s: schema.startups, f: schema.firms })
    .from(schema.companyMemberships)
    .innerJoin(schema.startups, eq(schema.startups.id, schema.companyMemberships.startupId))
    .innerJoin(schema.firms, eq(schema.firms.id, schema.startups.firmId))
    .where(and(eq(schema.companyMemberships.userId, userId), isNull(schema.firms.deletedAt)))
    .orderBy(asc(schema.startups.name));
  return {
    orgs: orgRows
      .filter((r) => isOrgRole(r.m.role))
      .map((r) => ({ firmId: r.f.id, firmName: r.f.name, firmKind: r.f.kind, role: r.m.role as OrgRole })),
    companies: companyRows
      .filter((r) => isCompanyRole(r.m.role))
      .map((r) => ({
        startupId: r.s.id,
        startupSlug: r.s.slug,
        startupName: r.s.name,
        firmId: r.s.firmId,
        role: r.m.role as CompanyRole,
        holderName: r.m.holderName,
      })),
  };
}

/** Picks the organisation a user is working in: their saved choice if still valid, else their first one. */
export function pickActiveFirmId(user: Pick<UserRow, "activeFirmId">, memberships: UserMemberships): string | null {
  if (user.activeFirmId) {
    if (memberships.orgs.some((o) => o.firmId === user.activeFirmId)) return user.activeFirmId;
    if (memberships.companies.some((c) => c.firmId === user.activeFirmId)) return user.activeFirmId;
  }
  return memberships.orgs[0]?.firmId ?? memberships.companies[0]?.firmId ?? null;
}

export async function getOrgRole(userId: string, firmId: string): Promise<OrgRole | null> {
  const db = await getDb();
  const [row] = await db
    .select({ role: schema.orgMemberships.role, deletedAt: schema.firms.deletedAt })
    .from(schema.orgMemberships)
    .innerJoin(schema.firms, eq(schema.firms.id, schema.orgMemberships.firmId))
    .where(and(eq(schema.orgMemberships.userId, userId), eq(schema.orgMemberships.firmId, firmId)))
    .limit(1);
  if (!row || row.deletedAt || !isOrgRole(row.role)) return null;
  return row.role;
}

export interface StartupAccess {
  startup: StartupRow;
  orgRole: OrgRole | null;
  companyRole: CompanyRole | null;
  holderName: string | null;
  permissions: Set<Permission>;
}

/** Resolves a user's effective access to one company. Returns null when they have no access at all. */
export async function getStartupAccess(
  userId: string,
  ref: { startupId?: string; startupSlug?: string },
): Promise<StartupAccess | null> {
  const db = await getDb();
  const where = ref.startupId
    ? eq(schema.startups.id, ref.startupId)
    : ref.startupSlug
      ? eq(schema.startups.slug, ref.startupSlug)
      : null;
  if (!where) return null;
  const [row] = await db
    .select({ s: schema.startups, f: schema.firms })
    .from(schema.startups)
    .innerJoin(schema.firms, eq(schema.firms.id, schema.startups.firmId))
    .where(where)
    .limit(1);
  if (!row || row.f.deletedAt) return null;
  const memberRole = await getOrgRole(userId, row.s.firmId);
  const access = memberRole && memberRole !== "owner" ? await getMemberAccess(row.s.firmId, userId) : null;
  // A member limited to some of the organisation's companies has no organisation access to the others.
  const orgRole = memberMayOpenCompany(memberRole, access, row.s.id) ? memberRole : null;
  const [cm] = await db
    .select()
    .from(schema.companyMemberships)
    .where(and(eq(schema.companyMemberships.userId, userId), eq(schema.companyMemberships.startupId, row.s.id)))
    .limit(1);
  const companyRole = cm && isCompanyRole(cm.role) ? cm.role : null;
  const permissions = applyMemberAccess(orgRole, access);
  for (const p of companyPermissions(companyRole)) permissions.add(p);
  if (permissions.size === 0) return null;
  return { startup: row.s, orgRole, companyRole, holderName: cm?.holderName ?? null, permissions };
}

const NO_FIRMS: ReadonlySet<string> = new Set();

/**
 * All companies the user may see with `perm` (default company:read), across every organisation. Leaves out
 * `blockedFirms`: organisations whose sign-in rules this request doesn't meet (see requireDataSession).
 */
export async function listAccessibleStartupIds(
  userId: string,
  perm: Permission = "company:read",
  blockedFirms: ReadonlySet<string> = NO_FIRMS,
): Promise<Set<string>> {
  const memberships = await getUserMemberships(userId);
  const overrides = memberships.orgs.length > 0 ? await listMemberAccessForUser(userId) : new Map();
  const orgs = memberships.orgs.filter((o) => !blockedFirms.has(o.firmId) && applyMemberAccess(o.role, overrides.get(o.firmId)).has(perm));
  const firmIds = orgs.map((o) => o.firmId);
  const ids = new Set<string>();
  if (firmIds.length > 0) {
    const db = await getDb();
    const rows = await db
      .select({ id: schema.startups.id, firmId: schema.startups.firmId })
      .from(schema.startups)
      .where(inArray(schema.startups.firmId, firmIds));
    const roleOf = new Map(orgs.map((o) => [o.firmId, o.role]));
    for (const r of rows) {
      if (memberMayOpenCompany(roleOf.get(r.firmId) ?? null, overrides.get(r.firmId), r.id)) ids.add(r.id);
    }
  }
  for (const c of memberships.companies) {
    if (!blockedFirms.has(c.firmId) && effectivePermissions({ companyRole: c.role }).has(perm)) ids.add(c.startupId);
  }
  return ids;
}

/** Firms whose organisation-level role grants `perm`. */
export async function listFirmIdsWithPermission(userId: string, perm: Permission): Promise<string[]> {
  const memberships = await getUserMemberships(userId);
  const overrides = memberships.orgs.length > 0 ? await listMemberAccessForUser(userId) : new Map();
  return memberships.orgs.filter((o) => applyMemberAccess(o.role, overrides.get(o.firmId)).has(perm)).map((o) => o.firmId);
}

/** Creates an organisation and makes `ownerId` its owner. */
export async function createOrganisation(params: {
  name: string;
  kind: "practice" | "company";
  city?: string;
  /** ISO country picked at sign-up; default for the companies this organisation adds. */
  country?: string;
  ownerId: string;
}): Promise<FirmRow> {
  const db = await getDb();
  const [firm] = await db
    .insert(schema.firms)
    .values({
      name: params.name,
      city: params.city ?? "",
      kind: params.kind,
      country: params.country ?? "IN",
      registrationNote: "",
    })
    .returning();
  await db.insert(schema.orgMemberships).values({ firmId: firm!.id, userId: params.ownerId, role: "owner" });
  await db
    .update(schema.workspaceUsers)
    .set({ activeFirmId: firm!.id, updatedAt: new Date() })
    .where(eq(schema.workspaceUsers.id, params.ownerId));
  return firm!;
}

/**
 * Every signed-in user needs somewhere to work. Users with no organisation and no company access
 * (e.g. older accounts, or Google sign-ups) get their own empty workspace as owner.
 */
export async function ensureUserHasWorkspace(user: Pick<UserRow, "id" | "name" | "activeFirmId"> & { role?: string | null }): Promise<UserMemberships> {
  const memberships = await getUserMemberships(user.id);
  if (memberships.orgs.length > 0 || memberships.companies.length > 0) return memberships;
  // Investor accounts have no workspace of their own; they only see companies that link them.
  if (user.role === "investor") return memberships;
  const label = user.name?.trim() ? `${user.name.trim().split(/\s+/)[0]}'s workspace` : "My workspace";
  await createOrganisation({ name: label, kind: "practice", ownerId: user.id });
  return getUserMemberships(user.id);
}

export async function countOwners(firmId: string): Promise<number> {
  const db = await getDb();
  const rows = await db
    .select({ id: schema.orgMemberships.id })
    .from(schema.orgMemberships)
    .where(and(eq(schema.orgMemberships.firmId, firmId), eq(schema.orgMemberships.role, "owner")));
  return rows.length;
}

/** Organisations where this user is the only owner. They must transfer or delete these before leaving. */
export async function listSoleOwnedFirms(userId: string): Promise<{ firmId: string; firmName: string }[]> {
  const memberships = await getUserMemberships(userId);
  const out: { firmId: string; firmName: string }[] = [];
  for (const o of memberships.orgs) {
    if (o.role === "owner" && (await countOwners(o.firmId)) <= 1) out.push({ firmId: o.firmId, firmName: o.firmName });
  }
  return out;
}

/**
 * Demo (sandbox) accounts must never block or be inherited by a real person with the same email.
 * Retires the sandbox account so the real sign-up starts clean.
 */
export async function retireSandboxAccount(email: string): Promise<void> {
  const db = await getDb();
  const [u] = await db.select().from(schema.workspaceUsers).where(eq(schema.workspaceUsers.email, email.toLowerCase())).limit(1);
  if (!u || u.authProvider !== "google-sandbox") return;
  await db.delete(schema.orgMemberships).where(eq(schema.orgMemberships.userId, u.id));
  await db.delete(schema.companyMemberships).where(eq(schema.companyMemberships.userId, u.id));
  await db
    .update(schema.workspaceUsers)
    .set({
      email: `sandbox+${u.id}@deleted.invalid`,
      googleSub: null,
      deletedAt: new Date(),
      sessionVersion: u.sessionVersion + 1,
      updatedAt: new Date(),
    })
    .where(eq(schema.workspaceUsers.id, u.id));
}

/** Data scope for portfolio-wide views: companies the user can read and the members of their organisations. */
export async function getDataScope(userId: string, perm: Permission = "company:read", blockedFirms: ReadonlySet<string> = NO_FIRMS) {
  const startupIds = await listAccessibleStartupIds(userId, perm, blockedFirms);
  const memberships = await getUserMemberships(userId);
  const firmIds = memberships.orgs.map((o) => o.firmId).filter((id) => !blockedFirms.has(id));
  const userIds = new Set<string>([userId]);
  if (firmIds.length > 0) {
    const db = await getDb();
    const rows = await db
      .select({ userId: schema.orgMemberships.userId })
      .from(schema.orgMemberships)
      .where(inArray(schema.orgMemberships.firmId, firmIds));
    for (const r of rows) userIds.add(r.userId);
  }
  return { startupIds, userIds, firmIds };
}
