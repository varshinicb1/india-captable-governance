import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { encryptUserMfaSecret, getActiveSessionFromRequest } from "@/lib/security/auth";
import { buildOtpAuthUri, generateTotpSecret } from "@/lib/security/totp";
import { appendAuditEntry } from "@/lib/security/audit-chain";

export async function POST(req: Request) {
  try {
    const session = await getActiveSessionFromRequest(req);
    if (!session) {
      return NextResponse.json({ error: "Sign in to enroll RFC 6238 TOTP MFA." }, { status: 401 });
    }

    const secret = generateTotpSecret();
    const encrypted = encryptUserMfaSecret(secret, session.userId);
    const db = await getDb();
    await db
      .update(schema.workspaceUsers)
      .set({ mfaSecretEnc: encrypted, updatedAt: new Date() })
      .where(eq(schema.workspaceUsers.id, session.userId));

    await appendAuditEntry({
      actor: `${session.name} (${session.role})`,
      action: "auth.mfa_enrollment_started",
      resourceType: "workspace_user",
      resourceId: session.userId,
      summary: `Generated 160-bit Base32 TOTP secret (AES-256-GCM encrypted at rest) for ${session.name}`,
      metadata: { algorithm: "RFC6238-SHA1-6digit" },
      silentRealtime: true,
    });

    return NextResponse.json({
      secret,
      otpauthUri: buildOtpAuthUri(session.email, secret),
      hint: "Enter the current 6-digit code from your authenticator app to activate MFA.",
    });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "MFA enrollment failed" }, { status: 500 });
  }
}
