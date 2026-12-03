import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { requireSession } from "@/lib/access/guard";
import { parseJson, serverError } from "@/lib/access/http";
import { sendSecurityNotice } from "@/lib/access/tokens";
import { verifyPassword, verifySecondFactor } from "@/lib/security/auth";
import { appendAuditEntry } from "@/lib/security/audit-chain";

const bodySchema = z.object({
  code: z.string().trim().min(6).max(16),
  password: z.string().max(128).optional(),
});

/** Turns two-factor off. Needs a current code (or recovery code) and, for password accounts, the password. */
export async function POST(req: Request) {
  try {
    const g = await requireSession(req);
    if (!g.ok) return g.response;
    const { user } = g.ctx;
    const parsed = await parseJson(req, bodySchema);
    if (!parsed.ok) return parsed.response;
    if (!user.mfaEnabled) return NextResponse.json({ error: "Two-factor authentication is not on." }, { status: 400 });
    const hasPassword = user.authProvider === "password" || user.authProvider === "google+password";
    if (hasPassword && (!parsed.data.password || !verifyPassword(parsed.data.password, user.passwordHash))) {
      return NextResponse.json({ error: "Your password is incorrect." }, { status: 403 });
    }
    if (!(await verifySecondFactor(user, parsed.data.code))) {
      return NextResponse.json({ error: "That code didn't work." }, { status: 400 });
    }
    const db = await getDb();
    await db
      .update(schema.workspaceUsers)
      .set({ mfaEnabled: false, mfaSecretEnc: null, mfaRecoveryCodes: [], updatedAt: new Date() })
      .where(eq(schema.workspaceUsers.id, user.id));
    await sendSecurityNotice(user, "Two-factor authentication was turned off");
    await appendAuditEntry({
      actor: user.name,
      action: "auth.mfa_disabled",
      resourceType: "workspace_user",
      resourceId: user.id,
      summary: `${user.name} turned off two-factor authentication`,
      metadata: {},
      silentRealtime: true,
    });
    return NextResponse.json({ ok: true, mfaEnabled: false });
  } catch (err) {
    return serverError(err, "Turn off two-factor");
  }
}
