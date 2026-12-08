import { NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { cronToken, timingSafeEqual } from "@/lib/notifications/cron-token";
import { claimSweep, markDeliveryTried, pendingDeliveries, usersDueForSweep } from "@/lib/notifications/store";
import { deliver, sweepUser } from "@/lib/notifications/sweep";
import { sendDueReports } from "@/lib/reports/store";
import { runFirmAutomations } from "@/lib/firm/automation-run";
import { todayInIndia } from "@/lib/filings/auto-calendar";

export const dynamic = "force-dynamic";

const BATCH = 15;
/** Kept small: on Workers every database query and email is a subrequest (50 per call on the free plan). */
const CATCH_UP = 4;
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
  // Monthly cap table reports people turned on in the Reports tab (a small batch per run).
  const reports = await sendDueReports().catch((err) => {
    logger.warn("Monthly reports failed", { error: err instanceof Error ? err.message : String(err) });
    return 0;
  });
  // CA/CS firm automations (recurring requests, chasers, fee reminders, staff digest), a few firms per call.
  // Run before the catch-up so their queued alerts go out in this same call.
  const firms = await runFirmAutomations(todayInIndia()).catch((err) => {
    logger.warn("Firm automations failed", { error: err instanceof Error ? err.message : String(err) });
    return { firms: [], more: false };
  });
  // Alerts that couldn't go out at the time (big investor lists, budget held back yesterday).
  let caughtUp = 0;
  try {
    for (const p of await pendingDeliveries(CATCH_UP)) {
      await markDeliveryTried(p.userId, p.rows.map((r) => r.id));
      await deliver(p.userId, p.rows);
      caughtUp++;
    }
  } catch (err) {
    logger.warn("Pending alert delivery failed", { error: err instanceof Error ? err.message : String(err) });
  }
  return NextResponse.json({
    processed: users.length,
    newNotifications: sent,
    reports,
    firms: firms.firms.length,
    caughtUp,
    more: users.length === BATCH || caughtUp === CATCH_UP || firms.more,
  });
}
