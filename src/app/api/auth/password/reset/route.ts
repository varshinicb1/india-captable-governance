import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { parseJson, serverError } from "@/lib/access/http";
import { consumeAuthToken, peekAuthToken, sendSecurityNotice } from "@/lib/access/tokens";
import { hashPassword, passwordPolicyErrors, revokeAllUserSessions } from "@/lib/security/auth";
import { BREACHED_PASSWORD_MESSAGE, isBreachedPassword } from "@/lib/security/breached-password";
import { PASSWORD_TOO_LONG_MESSAGE } from "@/lib/security/password-policy";
import { revokeAllGrantsForUser } from "@/lib/agent/oauth";
import { revokeAllTokensForUser } from "@/lib/security/tokens";
import { appendAuditEntry } from "@/lib/security/audit-chain";

const bodySchema = z.object({
  token: z.string().trim().min(20).max(200),
  password: z.string().min(1, "Choose a password.").max(512, PASSWORD_TOO_LONG_MESSAGE),
});

/** Sets a new password from an emailed link, then signs the account out everywhere. */
export async function POST(req: Request) {
  try {
    const parsed = await parseJson(req, bodySchema);
    if (!parsed.ok) return parsed.response;

    const db = await getDb();
    // Validate the password before burning the token so a typo doesn't cost the user their link.
    // This includes the "don't use your email address" rule: it used to run only after the link was used up,
    // so tripping it left the person with a dead link.
    const preview = parsed.data.password;
    const pending = await peekAuthToken(parsed.data.token, "password_reset");
    const [owner] = pending
      ? await db.select().from(schema.workspaceUsers).where(eq(schema.workspaceUsers.id, pending.userId)).limit(1)
      : [];
    const policy = passwordPolicyErrors(preview, owner ? { email: owner.email, name: owner.name } : {});
    if (policy.length) return NextResponse.json({ error: policy[0], details: { password: policy } }, { status: 400 });
    if (await isBreachedPassword(preview)) return NextResponse.json({ error: BREACHED_PASSWORD_MESSAGE }, { status: 400 });

    const token = await consumeAuthToken(parsed.data.token, "password_reset");
    if (!token) {
      return NextResponse.json({ error: "This reset link is invalid or has expired. Request a new one." }, { status: 400 });
    }
    const [user] = await db.select().from(schema.workspaceUsers).where(eq(schema.workspaceUsers.id, token.userId)).limit(1);
    if (!user || user.deletedAt) {
      return NextResponse.json({ error: "This reset link is invalid or has expired. Request a new one." }, { status: 400 });
    }
    const emailPolicy = passwordPolicyErrors(preview, { email: user.email, name: user.name });
    if (emailPolicy.length) return NextResponse.json({ error: emailPolicy[0] }, { status: 400 });

    await db
      .update(schema.workspaceUsers)
      .set({
        passwordHash: hashPassword(preview),
        // Clicking the emailed link proves the mailbox, so the address is verified too.
        emailVerifiedAt: user.emailVerifiedAt ?? new Date(),
        updatedAt: new Date(),
      })
      .where(eq(schema.workspaceUsers.id, user.id));
    await revokeAllUserSessions(user.id);
    // Whoever had the old password may have made keys, calendar links or AI connections with it.
    await revokeAllTokensForUser(user.id);
    await revokeAllGrantsForUser(user.id, "password_reset");
    await sendSecurityNotice(user, "Your password was reset");
    await appendAuditEntry({
      actor: user.name,
      action: "auth.password_reset",
      resourceType: "workspace_user",
      resourceId: user.id,
      summary: `${user.name} reset their password from an emailed link; all sessions, API keys and connections were ended`,
      metadata: {},
      silentRealtime: true,
    });
    return NextResponse.json({ ok: true, message: "Password updated. Sign in with your new password." });
  } catch (err) {
    return serverError(err, "Password reset");
  }
}
