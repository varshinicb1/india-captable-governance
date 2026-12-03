import { NextResponse } from "next/server";
import { requireSession } from "@/lib/access/guard";
import { serverError } from "@/lib/access/http";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { insertNotifications } from "@/lib/notifications/store";
import { deliver } from "@/lib/notifications/sweep";

export const dynamic = "force-dynamic";

/** Sends the caller a test alert on every channel they have switched on (at most 3 a minute). */
export async function POST(req: Request) {
  try {
    const g = await requireSession(req);
    if (!g.ok) return g.response;
    const rl = checkRateLimit(`notify-test:${g.ctx.user.id}`, { limit: 3, windowMs: 60_000 });
    if (!rl.allowed) return NextResponse.json({ error: "Try again in a minute." }, { status: 429 });
    const fresh = await insertNotifications(g.ctx.user.id, [
      {
        kind: "test",
        dedupeKey: `test:${Date.now()}`,
        title: "Test alert: notifications are working",
        body: "This is what a reminder looks like. You can change channels under Account → Notifications.",
        url: "/account#notifications",
        severity: "info",
      },
    ]);
    await deliver(g.ctx.user.id, fresh);
    return NextResponse.json({ ok: true }, { headers: { "cache-control": "no-store" } });
  } catch (err) {
    return serverError(err, "Failed to send a test alert");
  }
}
