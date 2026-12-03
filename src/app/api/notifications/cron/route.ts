import { NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { cronToken, timingSafeEqual } from "@/lib/notifications/cron-token";
import { claimSweep, usersDueForSweep } from "@/lib/notifications/store";
import { sweepUser } from "@/lib/notifications/sweep";

export const dynamic = "force-dynamic";

const BATCH = 15;
const DAY_MS = 20 * 3600_000;

/**
 * Daily reminder job, called by the Worker's cron trigger. Processes a small batch of users whose reminders
 * are oldest and reports whether more remain, so each call stays within the free plan's CPU budget.
 */
export async function POST(req: Request) {
  const expected = await cronToken(process.env.SESSION_SECRET);
  const got = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!expected || !timingSafeEqual(got, expected)) {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }
  const users = await usersDueForSweep(DAY_MS, BATCH);
  let sent = 0;
  for (const userId of users) {
    if (!(await claimSweep(userId, DAY_MS))) continue;
    try {
      sent += await sweepUser(userId);
    } catch (err) {
      logger.warn("Cron sweep failed for a user", { error: err instanceof Error ? err.message : String(err) });
    }
  }
  return NextResponse.json({ processed: users.length, newNotifications: sent, more: users.length === BATCH });
}
