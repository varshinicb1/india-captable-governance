import { sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { requirePermission, type GuardResult } from "@/lib/access/guard";
import { requireOpsAccess, type OpsContext } from "@/lib/access/ops-guard";
import { opsAreaPermissions } from "@/lib/access/rbac";
import { ensureEsignTables } from "@/lib/esign/store";
import { ensureBoardTables } from "./store";

/**
 * Access to a board or e-sign record: find the ops company that owns it, then check the caller's
 * company-secretarial access to that company. A record in another organisation answers 404, exactly like
 * a record that doesn't exist.
 */
const OWNER_TABLES = {
  envelope: "esign_envelopes",
  meeting: "ops_board_meetings",
  director: "board_directors",
  action: "board_action_items",
  committee: "board_committees",
} as const;

export type BoardRecordKind = keyof typeof OWNER_TABLES;

export async function requireBoardRecordAccess(req: Request, mode: "read" | "write", kind: BoardRecordKind, id: string): Promise<GuardResult<OpsContext>> {
  await ensureEsignTables();
  await ensureBoardTables();
  const db = await getDb();
  const res = await db.execute(sql`SELECT "company_id" FROM ${sql.identifier(OWNER_TABLES[kind])} WHERE "id" = ${String(id).slice(0, 100)} LIMIT 1`);
  const row = ((res as { rows?: Array<Record<string, unknown>> }).rows ?? [])[0];
  if (!row?.company_id) {
    const base = await requirePermission(req, opsAreaPermissions(mode, "secretarial"), {}, { anyOf: true });
    if (!base.ok) return base;
    return { ok: false, response: NextResponse.json({ error: "Not found.", code: "not_found" }, { status: 404 }) };
  }
  return requireOpsAccess(req, mode, String(row.company_id), "secretarial");
}

export { EMAIL_RE } from "@/lib/esign/input";
