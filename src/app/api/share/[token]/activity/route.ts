import { NextResponse } from "next/server";
import { z } from "zod";
import { activeShare } from "@/lib/dataroom/share-access";
import { deviceLabel, SESSION_ID_RE, touchSession } from "@/lib/dataroom/store";
import { requireSession } from "@/lib/access/guard";
import { getStartupAccess } from "@/lib/access/accounts";

export const dynamic = "force-dynamic";

const bodySchema = z.object({ sessionId: z.string().regex(SESSION_ID_RE) });

/**
 * Viewer heartbeat from the shared data-room page: one call when it opens, then one every 30 seconds
 * while the tab is visible. Time on page is capped per beat, so an idle tab can't add hours.
 */
export async function POST(req: Request, ctx: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await ctx.params;
    const data = await activeShare(token);
    if (!data) return NextResponse.json({ error: "This link is no longer active." }, { status: 403 });
    const parsed = bodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "Bad request." }, { status: 400 });
    // The company's own team previewing a link is not a visit by the recipient.
    const me = await requireSession(req).catch(() => null);
    if (me?.ok && (await getStartupAccess(me.ctx.user.id, { startupId: data.startup.id }))) {
      return NextResponse.json({ ok: true, counted: false });
    }
    const counted = await touchSession({
      linkId: data.link.id,
      startupId: data.startup.id,
      sessionId: parsed.data.sessionId,
      device: deviceLabel(req.headers.get("user-agent")),
    });
    return NextResponse.json({ ok: true, counted });
  } catch {
    return NextResponse.json({ error: "Could not record activity." }, { status: 500 });
  }
}
