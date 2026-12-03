import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { requireSession } from "@/lib/access/guard";
import { parseJson, serverError } from "@/lib/access/http";
import { decryptUserMfaSecret, generateRecoveryCodes } from "@/lib/security/auth";
import { verifyTotpCode } from "@/lib/security/totp";
import { appendAuditEntry } from "@/lib/security/audit-chain";

const bodySchema = z.object({ code: z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit code from your app.") });

/** Replaces all recovery codes. Old codes stop working. */
export async function POST(req: Request) {
  try {
    const g = await requireSession(req);
    if (!g.ok) return g.response;
    const { user } = g.ctx;
    const parsed = await parseJson(req, bodySchema);
    if (!parsed.ok) return parsed.response;
    if (!user.mfaEnabled || !user.mfaSecretEnc) return NextResponse.json({ error: "Turn on two-factor first." }, { status: 400 });
    if (!verifyTotpCode(decryptUserMfaSecret(user.mfaSecretEnc, user.id), parsed.data.code)) {
      return NextResponse.json({ error: "That code didn't work." }, { status: 400 });
    }
    const { plain, hashes } = generateRecoveryCodes();
    const db = await getDb();
    await db.update(schema.workspaceUsers).set({ mfaRecoveryCodes: hashes, updatedAt: new Date() }).where(eq(schema.workspaceUsers.id, user.id));
    await appendAuditEntry({
      actor: user.name,
      action: "auth.mfa_recovery_regenerated",
      resourceType: "workspace_user",
      resourceId: user.id,
      summary: `${user.name} generated new two-factor recovery codes`,
      metadata: {},
      silentRealtime: true,
    });
    return NextResponse.json({ ok: true, recoveryCodes: plain }, { headers: { "cache-control": "no-store" } });
  } catch (err) {
    return serverError(err, "Recovery codes");
  }
}
