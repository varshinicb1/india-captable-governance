import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { requireSession } from "@/lib/access/guard";
import { parseJson, serverError } from "@/lib/access/http";
import { sendEmailChangeConfirmation } from "@/lib/access/tokens";
import { verifyPassword } from "@/lib/security/auth";
import { checkRateLimit } from "@/lib/security/rate-limit";

const bodySchema = z.object({
  newEmail: z.string().trim().toLowerCase().email("Enter a valid email address.").max(160),
  password: z.string().min(1, "Enter your password.").max(128),
});

/** Starts a change of sign-in email. Nothing changes until the link sent to the new address is clicked. */
export async function POST(req: Request) {
  try {
    const g = await requireSession(req);
    if (!g.ok) return g.response;
    const { user } = g.ctx;
    const parsed = await parseJson(req, bodySchema);
    if (!parsed.ok) return parsed.response;
    if (!verifyPassword(parsed.data.password, user.passwordHash)) {
      return NextResponse.json({ error: "Your password is incorrect." }, { status: 403 });
    }
    if (parsed.data.newEmail === user.email) return NextResponse.json({ error: "That's already your email." }, { status: 400 });
    const rl = checkRateLimit(`email-change:${user.id}`, { limit: 3, windowMs: 60 * 60_000 });
    if (!rl.allowed) return NextResponse.json({ error: "Too many requests. Try again later." }, { status: 429 });
    const db = await getDb();
    const [taken] = await db
      .select({ id: schema.workspaceUsers.id })
      .from(schema.workspaceUsers)
      .where(eq(schema.workspaceUsers.email, parsed.data.newEmail))
      .limit(1);
    // Same answer either way, so this can't be used to check whether someone has an account.
    if (!taken) await sendEmailChangeConfirmation(req, user, parsed.data.newEmail);
    return NextResponse.json({ ok: true, message: `We've sent a confirmation link to ${parsed.data.newEmail}. Your email changes once you click it.` });
  } catch (err) {
    return serverError(err, "Email change");
  }
}
