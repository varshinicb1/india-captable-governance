import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import {
  buildSessionCookie,
  decryptUserMfaSecret,
  getActiveSessionFromRequest,
  signSessionToken,
} from "@/lib/security/auth";
import { verifyTotpCode } from "@/lib/security/totp";
import { appendAuditEntry } from "@/lib/security/audit-chain";

const disableSchema = z.object({
  code: z.string().trim().min(6).max(8),
});

export async function POST(req: Request) {
  try {
    const session = await getActiveSessionFromRequest(req);
    if (!session) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

    const body = await req.json();
    const parsed = disableSchema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: "Enter your current 6-digit TOTP code to disable MFA." }, { status: 400 });

    const db = await getDb();
    const [user] = await db.select().from(schema.workspaceUsers).where(eq(schema.workspaceUsers.id, session.userId)).limit(1);
    if (!user?.mfaEnabled || !user.mfaSecretEnc) {
      return NextResponse.json({ error: "MFA is not currently enabled on this account." }, { status: 400 });
    }

    const secret = decryptUserMfaSecret(user.mfaSecretEnc, user.id);
    if (!verifyTotpCode(secret, parsed.data.code)) {
      return NextResponse.json({ error: "Invalid 6-digit TOTP code." }, { status: 400 });
    }

    await db
      .update(schema.workspaceUsers)
      .set({ mfaEnabled: false, mfaSecretEnc: null, updatedAt: new Date() })
      .where(eq(schema.workspaceUsers.id, user.id));

    const refreshedToken = signSessionToken({
      userId: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      mfaVerified: true,
      sessionVersion: user.sessionVersion,
    });

    await appendAuditEntry({
      actor: `${user.name} (${user.role})`,
      action: "auth.mfa_disabled",
      resourceType: "workspace_user",
      resourceId: user.id,
      summary: `Disabled RFC 6238 TOTP MFA for ${user.name}`,
      metadata: { mfaEnabled: false },
      silentRealtime: true,
    });

    const res = NextResponse.json({ ok: true, mfaEnabled: false });
    res.headers.set("set-cookie", buildSessionCookie(refreshedToken));
    return res;
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Failed to disable MFA" }, { status: 500 });
  }
}
