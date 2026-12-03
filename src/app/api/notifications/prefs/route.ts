import { NextResponse } from "next/server";
import { z } from "zod";
import { requireSession } from "@/lib/access/guard";
import { parseJson, serverError } from "@/lib/access/http";
import { isEmailConfigured } from "@/lib/email/mailer";
import { getPrefs, listPushSubscriptions, savePrefs } from "@/lib/notifications/store";
import { isPushConfigured, vapidPublicKey } from "@/lib/notifications/webpush";

export const dynamic = "force-dynamic";
const NO_STORE = { "cache-control": "no-store" };

export async function GET(req: Request) {
  try {
    const g = await requireSession(req);
    if (!g.ok) return g.response;
    const [prefs, subs] = await Promise.all([getPrefs(g.ctx.user.id), listPushSubscriptions(g.ctx.user.id)]);
    return NextResponse.json(
      {
        prefs: { inApp: prefs.inApp, email: prefs.email, push: prefs.push, leadDays: prefs.leadDays },
        channels: {
          email: isEmailConfigured(),
          emailVerified: Boolean(g.ctx.user.emailVerifiedAt),
          push: isPushConfigured(),
          vapidPublicKey: vapidPublicKey(),
          devices: subs.length,
        },
      },
      { headers: NO_STORE },
    );
  } catch (err) {
    return serverError(err, "Failed to load notification settings");
  }
}

const prefsSchema = z.object({
  inApp: z.boolean(),
  email: z.boolean(),
  push: z.boolean(),
  leadDays: z.number().int().min(1).max(30),
});

export async function PUT(req: Request) {
  try {
    const g = await requireSession(req);
    if (!g.ok) return g.response;
    const parsed = await parseJson(req, prefsSchema);
    if (!parsed.ok) return parsed.response;
    await savePrefs(g.ctx.user.id, parsed.data);
    return NextResponse.json({ ok: true, prefs: parsed.data }, { headers: NO_STORE });
  } catch (err) {
    return serverError(err, "Failed to save notification settings");
  }
}
