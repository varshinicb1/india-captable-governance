import { NextResponse } from "next/server";
import { z } from "zod";
import { requireSession } from "@/lib/access/guard";
import { parseJson, serverError } from "@/lib/access/http";
import { logger } from "@/lib/logger";
import { claimSweep, getPrefs, listNotifications, markRead } from "@/lib/notifications/store";
import { sweepUser } from "@/lib/notifications/sweep";

export const dynamic = "force-dynamic";

const NO_STORE = { "cache-control": "no-store" };
/** Reminders are rebuilt at most this often per user from page loads (the daily cron covers idle users). */
const SWEEP_EVERY_MS = 30 * 60_000;

/** The signed-in user's notifications, newest first. Also refreshes deadline reminders when they're stale. */
export async function GET(req: Request) {
  try {
    const g = await requireSession(req);
    if (!g.ok) return g.response;
    const userId = g.ctx.user.id;
    if (await claimSweep(userId, SWEEP_EVERY_MS)) {
      await sweepUser(userId).catch((err) =>
        logger.warn("Notification sweep failed", { error: err instanceof Error ? err.message : String(err) }),
      );
    }
    const limit = Number(new URL(req.url).searchParams.get("limit") ?? 30) || 30;
    const [{ items, unread }, prefs] = await Promise.all([listNotifications(userId, limit), getPrefs(userId)]);
    return NextResponse.json({ items, unread, popups: prefs.inApp }, { headers: NO_STORE });
  } catch (err) {
    return serverError(err, "Failed to load notifications");
  }
}

const markSchema = z.union([
  z.object({ all: z.literal(true) }),
  z.object({ ids: z.array(z.string().uuid()).min(1).max(100) }),
]);

/** Marks notifications read: `{ all: true }` or `{ ids: [...] }`. Only the caller's own rows change. */
export async function PATCH(req: Request) {
  try {
    const g = await requireSession(req);
    if (!g.ok) return g.response;
    const parsed = await parseJson(req, markSchema);
    if (!parsed.ok) return parsed.response;
    await markRead(g.ctx.user.id, "all" in parsed.data ? "all" : parsed.data.ids);
    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  } catch (err) {
    return serverError(err, "Failed to update notifications");
  }
}
