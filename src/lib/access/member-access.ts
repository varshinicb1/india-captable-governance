import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { rowsOf } from "@/lib/security/store";
import { isPermission, PERMISSIONS, type Permission } from "./rbac";
import type { MemberAccess } from "./member-access-rules";
export * from "./member-access-rules";

/**
 * Per-member access on top of a role. The primary user (owner, or an admin for members below admin)
 * can, for each team member of a company workspace or CA/CS firm:
 *  - take permissions away from the member's role (`revoked`),
 *  - add permissions the role doesn't have (`granted`), limited to what the granter holds,
 *  - limit the member to some of the organisation's companies (`companyIds`; null = all of them).
 *
 * Owners are never restricted. Stored in `member_access` (created lazily like the other runtime tables).
 */

let ready: Promise<void> | null = null;

export function ensureMemberAccessTable(): Promise<void> {
  if (!ready) {
    ready = (async () => {
      const db = await getDb();
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS "member_access" (
          "firm_id" uuid NOT NULL,
          "user_id" uuid NOT NULL,
          "granted" jsonb NOT NULL DEFAULT '[]'::jsonb,
          "revoked" jsonb NOT NULL DEFAULT '[]'::jsonb,
          "company_ids" jsonb,
          "updated_by" text NOT NULL DEFAULT '',
          "updated_at" timestamptz NOT NULL DEFAULT now(),
          PRIMARY KEY ("firm_id", "user_id")
        )
      `);
    })().catch((err) => {
      ready = null;
      throw err;
    });
  }
  return ready;
}

const permList = (v: unknown): Permission[] => (Array.isArray(v) ? v.filter(isPermission) : []);
const idList = (v: unknown): string[] | null => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : null);

function fromRow(r: Record<string, unknown>): MemberAccess {
  const parse = (v: unknown) => (typeof v === "string" ? JSON.parse(v) : v);
  return {
    firmId: String(r.firm_id),
    userId: String(r.user_id),
    granted: permList(parse(r.granted)),
    revoked: permList(parse(r.revoked)),
    companyIds: idList(parse(r.company_ids)),
    updatedBy: String(r.updated_by ?? ""),
    updatedAt: r.updated_at ? new Date(String(r.updated_at)).toISOString() : null,
  };
}

export async function getMemberAccess(firmId: string, userId: string): Promise<MemberAccess | null> {
  await ensureMemberAccessTable();
  const db = await getDb();
  const rows = rowsOf(await db.execute(sql`SELECT * FROM "member_access" WHERE "firm_id" = ${firmId}::uuid AND "user_id" = ${userId}::uuid LIMIT 1`));
  return rows[0] ? fromRow(rows[0]) : null;
}

export async function listMemberAccess(firmId: string): Promise<MemberAccess[]> {
  await ensureMemberAccessTable();
  const db = await getDb();
  return rowsOf(await db.execute(sql`SELECT * FROM "member_access" WHERE "firm_id" = ${firmId}::uuid`)).map(fromRow);
}

/** All of one user's overrides, keyed by organisation (one query for a whole membership list). */
export async function listMemberAccessForUser(userId: string): Promise<Map<string, MemberAccess>> {
  await ensureMemberAccessTable();
  const db = await getDb();
  const rows = rowsOf(await db.execute(sql`SELECT * FROM "member_access" WHERE "user_id" = ${userId}::uuid`)).map(fromRow);
  return new Map(rows.map((r) => [r.firmId, r]));
}

export async function saveMemberAccess(params: {
  firmId: string;
  userId: string;
  granted: Permission[];
  revoked: Permission[];
  companyIds: string[] | null;
  updatedBy: string;
}): Promise<void> {
  await ensureMemberAccessTable();
  const db = await getDb();
  if (params.granted.length === 0 && params.revoked.length === 0 && params.companyIds === null) {
    await db.execute(sql`DELETE FROM "member_access" WHERE "firm_id" = ${params.firmId}::uuid AND "user_id" = ${params.userId}::uuid`);
    return;
  }
  const companies = params.companyIds === null ? null : JSON.stringify(params.companyIds);
  await db.execute(sql`
    INSERT INTO "member_access" ("firm_id", "user_id", "granted", "revoked", "company_ids", "updated_by", "updated_at")
    VALUES (${params.firmId}::uuid, ${params.userId}::uuid, ${JSON.stringify(params.granted)}::jsonb, ${JSON.stringify(params.revoked)}::jsonb, ${companies}::jsonb, ${params.updatedBy}, now())
    ON CONFLICT ("firm_id", "user_id") DO UPDATE SET
      "granted" = EXCLUDED."granted", "revoked" = EXCLUDED."revoked", "company_ids" = EXCLUDED."company_ids",
      "updated_by" = EXCLUDED."updated_by", "updated_at" = now()
  `);
}

export async function deleteMemberAccess(firmId: string, userId: string): Promise<void> {
  await ensureMemberAccessTable();
  const db = await getDb();
  await db.execute(sql`DELETE FROM "member_access" WHERE "firm_id" = ${firmId}::uuid AND "user_id" = ${userId}::uuid`);
}

export const ALL_PERMISSIONS = PERMISSIONS;
