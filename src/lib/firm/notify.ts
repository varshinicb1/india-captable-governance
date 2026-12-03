import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { companyPermissions, isCompanyRole } from "@/lib/access/rbac";
import { logger } from "@/lib/logger";
import { deliver } from "@/lib/notifications/sweep";
import { insertNotifications, type NewNotification } from "@/lib/notifications/store";
import { rowsOf } from "./store";

/**
 * Notifies the client company's own users (founders, company admins, client users) — never the firm's
 * staff and never investors or employees. Never throws.
 */
export async function notifyClientUsers(startupId: string, notification: NewNotification): Promise<number> {
  try {
    const db = await getDb();
    const rows = rowsOf(await db.execute(sql`SELECT "user_id", "role" FROM "company_memberships" WHERE "startup_id" = ${startupId}::uuid`));
    const to = rows
      .filter((r) => isCompanyRole(String(r.role)) && companyPermissions(String(r.role) as never).has("documents:write"))
      .map((r) => String(r.user_id))
      .slice(0, 10);
    for (const uid of to) await deliver(uid, await insertNotifications(uid, [notification]));
    return to.length;
  } catch (err) {
    logger.warn("Client notification failed", { error: err instanceof Error ? err.message : String(err) });
    return 0;
  }
}
