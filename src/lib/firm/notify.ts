import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { companyPermissions, isCompanyRole } from "@/lib/access/rbac";
import { logger } from "@/lib/logger";
import { deliver } from "@/lib/notifications/sweep";
import { insertNotifications, markDeliveryTried, type NewNotification } from "@/lib/notifications/store";
import { meetingTwoStep } from "@/lib/security/org-policy";
import { rowsOf } from "./store";

/**
 * Notifies the client company's own users (founders, company admins, client users) — never the firm's
 * staff, never investors or employees, and never someone the two-step rule keeps out. Never throws.
 */
export async function notifyClientUsers(startupId: string, notification: NewNotification, opts: { deliverNow?: boolean } = {}): Promise<number> {
  const deliverNow = opts.deliverNow ?? true;
  try {
    const db = await getDb();
    const rows = rowsOf(await db.execute(sql`
      SELECT m."user_id", m."role", s."firm_id" FROM "company_memberships" m JOIN "startups" s ON s."id" = m."startup_id" WHERE m."startup_id" = ${startupId}::uuid`));
    const mayOpen = rows[0] ? await meetingTwoStep(String(rows[0].firm_id), rows.map((r) => String(r.user_id))) : new Set<string>();
    const to = rows
      .filter((r) => isCompanyRole(String(r.role)) && companyPermissions(String(r.role) as never).has("documents:write"))
      .map((r) => String(r.user_id))
      .filter((uid) => mayOpen.has(uid))
      .slice(0, 10);
    let n = 0;
    for (const uid of to) {
      const fresh = await insertNotifications(uid, [notification]);
      // First few now; the daily job emails the rest (Workers subrequest limit).
      if (deliverNow && fresh.length && n++ < 3) {
        await markDeliveryTried(uid, fresh.map((f) => f.id));
        await deliver(uid, fresh);
      }
    }
    return to.length;
  } catch (err) {
    logger.warn("Client notification failed", { error: err instanceof Error ? err.message : String(err) });
    return 0;
  }
}
