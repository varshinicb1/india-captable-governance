import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { parseJson, serverError } from "@/lib/access/http";
import { sendPasswordResetEmail } from "@/lib/access/tokens";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { clientIpFromRequest } from "@/lib/security/auth";

const bodySchema = z.object({ email: z.string().trim().toLowerCase().email("Enter a valid email address.").max(160) });

const GENERIC = {
  ok: true,
  message: "If an account exists for that email, we've sent a link to reset the password. It works for 30 minutes.",
};

/** Always answers the same way so it can't be used to find out who has an account. */
export async function POST(req: Request) {
  try {
    const parsed = await parseJson(req, bodySchema);
    if (!parsed.ok) return parsed.response;
    const email = parsed.data.email;

    // Per-address throttle on top of the per-IP auth limit, so nobody can flood someone's inbox.
    const perEmail = checkRateLimit(`pwreset:${email}`, { limit: 3, windowMs: 15 * 60_000 });
    const perIp = checkRateLimit(`pwreset-ip:${clientIpFromRequest(req)}`, { limit: 10, windowMs: 15 * 60_000 });
    if (!perEmail.allowed || !perIp.allowed) return NextResponse.json(GENERIC);

    const db = await getDb();
    const [user] = await db.select().from(schema.workspaceUsers).where(eq(schema.workspaceUsers.email, email)).limit(1);
    if (user && !user.deletedAt) await sendPasswordResetEmail(req, user);
    return NextResponse.json(GENERIC);
  } catch (err) {
    return serverError(err, "Password reset request");
  }
}
