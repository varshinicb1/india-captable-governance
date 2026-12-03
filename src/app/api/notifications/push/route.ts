import { NextResponse } from "next/server";
import { z } from "zod";
import { requireSession } from "@/lib/access/guard";
import { parseJson, serverError } from "@/lib/access/http";
import { addPushSubscription, isAllowedPushEndpoint, removePushSubscription } from "@/lib/notifications/store";
import { isPushConfigured } from "@/lib/notifications/webpush";

export const dynamic = "force-dynamic";
const NO_STORE = { "cache-control": "no-store" };

const subSchema = z.object({
  endpoint: z.string().url().max(1000),
  label: z.string().max(80).optional(),
});

/** Registers this browser for push. Pushes carry no payload, so the encryption keys aren't stored. */
export async function POST(req: Request) {
  try {
    const g = await requireSession(req);
    if (!g.ok) return g.response;
    if (!isPushConfigured()) {
      return NextResponse.json({ error: "Push notifications aren't switched on for this site yet." }, { status: 503, headers: NO_STORE });
    }
    const parsed = await parseJson(req, subSchema);
    if (!parsed.ok) return parsed.response;
    if (!isAllowedPushEndpoint(parsed.data.endpoint)) {
      return NextResponse.json({ error: "That browser's push service isn't supported." }, { status: 400, headers: NO_STORE });
    }
    await addPushSubscription(g.ctx.user.id, parsed.data.endpoint, parsed.data.label ?? "");
    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  } catch (err) {
    return serverError(err, "Failed to turn on push notifications");
  }
}

export async function DELETE(req: Request) {
  try {
    const g = await requireSession(req);
    if (!g.ok) return g.response;
    const parsed = await parseJson(req, subSchema.pick({ endpoint: true }));
    if (!parsed.ok) return parsed.response;
    await removePushSubscription(g.ctx.user.id, parsed.data.endpoint);
    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  } catch (err) {
    return serverError(err, "Failed to turn off push notifications");
  }
}
