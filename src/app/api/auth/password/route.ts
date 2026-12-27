import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { requireSession } from "@/lib/access/guard";
import { parseJson, serverError } from "@/lib/access/http";
import { sendSecurityNotice } from "@/lib/access/tokens";
import { revokeAllGrantsForUser } from "@/lib/agent/oauth";
import { hashPassword, passwordPolicyErrors, revokeAllUserSessions, verifyPassword } from "@/lib/security/auth";
import { BREACHED_PASSWORD_MESSAGE, isBreachedPassword } from "@/lib/security/breached-password";
import { revokeAllTokensForUser } from "@/lib/security/tokens";
import { PASSWORD_TOO_LONG_MESSAGE } from "@/lib/security/password-policy";
import { appendAuditEntry } from "@/lib/security/audit-chain";

const bodySchema = z.object({
  currentPassword: z.string().max(512).optional(),
  newPassword: z.string().min(1, "Choose a password.").max(512, PASSWORD_TOO_LONG_MESSAGE),
});

/**
 * Changes the password. Other devices are signed out; this one stays signed in. API keys, the calendar link and
 * AI connections end too, since someone who knew the old password could have made them.
 */
export async function POST(req: Request) {
  try {
    const g = await requireSession(req);
    if (!g.ok) return g.response;
    const { user, session } = g.ctx;
    const parsed = await parseJson(req, bodySchema);
    if (!parsed.ok) return parsed.response;

    // Accounts created with Google have a random password nobody knows. They may set one only from a
    // session that's less than 15 minutes old, so a stolen long-lived session can't add a password.
    const neverSetPassword = user.authProvider === "google" || user.authProvider === "google-sandbox";
    if (neverSetPassword && !parsed.data.currentPassword) {
      const db = await getDb();
      const [s] = await db.select().from(schema.userSessions).where(eq(schema.userSessions.id, session.sid!)).limit(1);
      if (!s || Date.now() - s.createdAt.getTime() > 15 * 60_000) {
        return NextResponse.json(
          { error: "For your security, sign out and sign in again with Google, then set your password within 15 minutes.", code: "reauth_required" },
          { status: 403 },
        );
      }
    } else if (!parsed.data.currentPassword || !verifyPassword(parsed.data.currentPassword, user.passwordHash)) {
      return NextResponse.json({ error: "Your current password is incorrect." }, { status: 400 });
    }

    const policy = passwordPolicyErrors(parsed.data.newPassword, { email: user.email, name: user.name });
    if (policy.length) return NextResponse.json({ error: policy[0], details: { newPassword: policy } }, { status: 400 });
    if (await isBreachedPassword(parsed.data.newPassword)) {
      return NextResponse.json({ error: BREACHED_PASSWORD_MESSAGE, details: { newPassword: [BREACHED_PASSWORD_MESSAGE] } }, { status: 400 });
    }

    const db = await getDb();
    await db
      .update(schema.workspaceUsers)
      .set({
        passwordHash: hashPassword(parsed.data.newPassword),
        authProvider: user.authProvider === "google-sandbox" ? user.authProvider : neverSetPassword ? "google+password" : user.authProvider,
        updatedAt: new Date(),
      })
      .where(eq(schema.workspaceUsers.id, user.id));
    await revokeAllUserSessions(user.id, session.sid);
    if (!neverSetPassword) {
      await revokeAllTokensForUser(user.id);
      await revokeAllGrantsForUser(user.id, "password_changed");
    }
    await sendSecurityNotice(user, neverSetPassword ? "A password was added" : "Your password was changed");
    await appendAuditEntry({
      actor: user.name,
      action: neverSetPassword ? "auth.password_set" : "auth.password_changed",
      resourceType: "workspace_user",
      resourceId: user.id,
      summary: `${user.name} ${neverSetPassword ? "added a password" : "changed their password"}; other devices were signed out${neverSetPassword ? "" : ", and API keys and connections were ended"}`,
      metadata: {},
      silentRealtime: true,
    });
    return NextResponse.json({ ok: true, message: neverSetPassword ? "Password updated. Other devices have been signed out." : "Password updated. Other devices are signed out, and your API keys, calendar link and AI connections have ended." });
  } catch (err) {
    return serverError(err, "Password change");
  }
}
