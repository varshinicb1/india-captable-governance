import { NextResponse } from "next/server";
import { requireSession } from "@/lib/access/guard";
import { serverError } from "@/lib/access/http";
import { sendVerificationEmail } from "@/lib/access/tokens";
import { checkRateLimit } from "@/lib/security/rate-limit";

export async function POST(req: Request) {
  try {
    const g = await requireSession(req);
    if (!g.ok) return g.response;
    const { user } = g.ctx;
    if (user.emailVerifiedAt) return NextResponse.json({ ok: true, alreadyVerified: true });
    const rl = checkRateLimit(`verify-resend:${user.id}`, { limit: 3, windowMs: 15 * 60_000 });
    if (!rl.allowed) return NextResponse.json({ error: "We've sent a few already. Please check your inbox or try again in 15 minutes." }, { status: 429 });
    const { delivered } = await sendVerificationEmail(req, user);
    return NextResponse.json({ ok: true, delivered });
  } catch (err) {
    return serverError(err, "Resend verification");
  }
}
