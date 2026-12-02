import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { requireSession } from "@/lib/access/guard";
import { parseJson, serverError } from "@/lib/access/http";
import { sendSecurityNotice } from "@/lib/access/tokens";
import { decryptUserMfaSecret, generateRecoveryCodes, revokeAllUserSessions } from "@/lib/security/auth";
import { verifyTotpCode } from "@/lib/security/totp";
import { appendAuditEntry } from "@/lib/security/audit-chain";

const bodySchema = z.object({ code: z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit code from your app.") });

/** Confirms the authenticator app, turns two-factor on and returns one-time recovery codes. */
export async function POST(req: Request) {
  try {
    const g = await requireSession(req);
    if (!g.ok) return g.response;
    const { user, session } = g.ctx;
    const parsed = await parseJson(req, bodySchema);
    if (!parsed.ok) return parsed.response;
    if (user.mfaEnabled) return NextResponse.json({ error: "Two-factor authentication is already on." }, { status: 409 });
    if (!user.mfaSecretEnc) return NextResponse.json({ error: "Start setup first." }, { status: 400 });
    if (!verifyTotpCode(decryptUserMfaSecret(user.mfaSecretEnc, user.id), parsed.data.code)) {
      return NextResponse.json({ error: "That code didn't work. Check the time on your phone and try again." }, { status: 400 });
    }
    const { plain, hashes } = generateRecoveryCodes();
    const db = await getDb();
    await db
      .update(schema.workspaceUsers)
      .set({ mfaEnabled: true, mfaRecoveryCodes: hashes, updatedAt: new Date() })
      .where(eq(schema.workspaceUsers.id, user.id));
    // This session just proved the second factor; mark it, and sign out every other device.
    await db.update(schema.userSessions).set({ mfaVerified: true }).where(eq(schema.userSessions.id, session.sid!));
    await revokeAllUserSessions(user.id, session.sid);
    await sendSecurityNotice(user, "Two-factor authentication was turned on");
    await appendAuditEntry({
      actor: user.name,
      action: "auth.mfa_enabled",
      resourceType: "workspace_user",
      resourceId: user.id,
      summary: `${user.name} turned on two-factor authentication`,
      metadata: {},
      silentRealtime: true,
    });
    return NextResponse.json({ ok: true, mfaEnabled: true, recoveryCodes: plain }, { headers: { "cache-control": "no-store" } });
  } catch (err) {
    return serverError(err, "Two-factor confirmation");
  }
}
