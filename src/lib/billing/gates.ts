import { and, count, countDistinct, eq, gt, isNull } from "drizzle-orm";
import type { NextResponse } from "next/server";
import { getDb, schema } from "@/db";
import type { FeatureKey } from "./catalog";
import { checkFeature, checkLimit, checkWritable, getEntitlementsReadOnly, planBlockedResponse } from "./entitlements";

/**
 * Plan checks for API routes. Each returns a ready 402 response when the
 * organisation's plan doesn't allow the action, or null when it does.
 * Existing data is never hidden or deleted; only new additions are blocked.
 */

type StartupRef = { id: string; firmId: string };

export async function gateNewCompany(firmId: string): Promise<NextResponse | null> {
  const db = await getDb();
  const [{ n }] = (await db.select({ n: count() }).from(schema.startups).where(eq(schema.startups.firmId, firmId))) as [{ n: number }];
  const block = checkLimit(await getEntitlementsReadOnly(firmId), "companies", Number(n));
  return block ? planBlockedResponse(block) : null;
}

export async function gateNewStakeholder(startup: StartupRef, holder: string): Promise<NextResponse | null> {
  const db = await getDb();
  const existing = await db
    .select({ id: schema.instruments.id })
    .from(schema.instruments)
    .where(and(eq(schema.instruments.startupId, startup.id), eq(schema.instruments.holder, holder)))
    .limit(1);
  if (existing.length > 0) return null; // another instrument for a holder already on the cap table
  const [{ n }] = (await db
    .select({ n: countDistinct(schema.instruments.holder) })
    .from(schema.instruments)
    .where(eq(schema.instruments.startupId, startup.id))) as [{ n: number }];
  const block = checkLimit(await getEntitlementsReadOnly(startup.firmId), "stakeholdersPerCompany", Number(n));
  return block ? planBlockedResponse(block) : null;
}

export async function gateNewDataRoomLink(startup: StartupRef): Promise<NextResponse | null> {
  const db = await getDb();
  const [{ n }] = (await db
    .select({ n: count() })
    .from(schema.shareLinks)
    .where(and(eq(schema.shareLinks.startupId, startup.id), isNull(schema.shareLinks.revokedAt), gt(schema.shareLinks.expiresAt, new Date())))) as [
    { n: number },
  ];
  const block = checkLimit(await getEntitlementsReadOnly(startup.firmId), "dataRoomLinksPerCompany", Number(n));
  return block ? planBlockedResponse(block) : null;
}

export async function gateFeature(firmId: string, feature: FeatureKey): Promise<NextResponse | null> {
  const block = checkFeature(await getEntitlementsReadOnly(firmId), feature);
  return block ? planBlockedResponse(block) : null;
}

/** For bulk imports: blocks when the resulting number of distinct stakeholders would exceed the plan. */
export async function gateStakeholderTotal(startup: StartupRef, incoming: string[], replace: boolean): Promise<NextResponse | null> {
  const names = new Set(incoming);
  if (!replace) {
    const db = await getDb();
    const rows = await db
      .selectDistinct({ holder: schema.instruments.holder })
      .from(schema.instruments)
      .where(eq(schema.instruments.startupId, startup.id));
    for (const r of rows) names.add(r.holder);
  }
  const ent = await getEntitlementsReadOnly(startup.firmId);
  const limit = ent.limits.stakeholdersPerCompany;
  if (limit === null || names.size <= limit) return null;
  const block = checkLimit(ent, "stakeholdersPerCompany", names.size);
  return block ? planBlockedResponse({ ...block, error: `This import has ${names.size} stakeholders. ${block.error}` }) : null;
}

/**
 * Organisation seats: members plus open invitations. Company-only roles (founders,
 * investors, employees, auditors on one company) are free and never count.
 */
export async function gateNewTeamMember(firmId: string): Promise<NextResponse | null> {
  const db = await getDb();
  const [[{ members }], [{ pending }]] = (await Promise.all([
    db.select({ members: count() }).from(schema.orgMemberships).where(eq(schema.orgMemberships.firmId, firmId)),
    db
      .select({ pending: count() })
      .from(schema.invitations)
      .where(
        and(
          eq(schema.invitations.firmId, firmId),
          isNull(schema.invitations.startupId),
          isNull(schema.invitations.acceptedAt),
          isNull(schema.invitations.revokedAt),
          gt(schema.invitations.expiresAt, new Date()),
        ),
      ),
  ])) as [[{ members: number }], [{ pending: number }]];
  const block = checkLimit(await getEntitlementsReadOnly(firmId), "teamMembers", Number(members) + Number(pending));
  return block ? planBlockedResponse(block) : null;
}

/** Any change while the trial is over and no plan is active. The access guard already does this for writes. */
export async function gateWritable(firmId: string): Promise<NextResponse | null> {
  const block = checkWritable(await getEntitlementsReadOnly(firmId));
  return block ? planBlockedResponse(block) : null;
}
