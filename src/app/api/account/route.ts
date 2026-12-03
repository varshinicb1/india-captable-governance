import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { listSoleOwnedFirms } from "@/lib/access/accounts";
import { requireSession } from "@/lib/access/guard";
import { parseJson, serverError } from "@/lib/access/http";
import { sendEmail } from "@/lib/email/mailer";
import { clearSessionCookie, hashPassword, revokeAllUserSessions, verifyPassword } from "@/lib/security/auth";
import { appendAuditEntry } from "@/lib/security/audit-chain";

const bodySchema = z.object({
  password: z.string().max(512).optional(),
  confirm: z.literal("DELETE", { error: 'Type DELETE to confirm.' }),
});

/**
 * Deletes the signed-in user's account (DPDP Act 2023 right to erasure). Personal details are erased and
 * memberships removed; audit entries keep only an opaque id so statutory records stay intact.
 * Blocked while the user is the only owner of an organisation.
 */
export async function DELETE(req: Request) {
  try {
    const g = await requireSession(req);
    if (!g.ok) return g.response;
    const { user } = g.ctx;
    const parsed = await parseJson(req, bodySchema);
    if (!parsed.ok) return parsed.response;
    const hasPassword = user.authProvider === "password" || user.authProvider === "google+password";
    if (hasPassword && (!parsed.data.password || !verifyPassword(parsed.data.password, user.passwordHash))) {
      return NextResponse.json({ error: "Your password is incorrect." }, { status: 403 });
    }
    const sole = await listSoleOwnedFirms(user.id);
    if (sole.length > 0) {
      return NextResponse.json(
        {
          error: `You're the only owner of ${sole.map((s) => s.firmName).join(", ")}. Transfer ownership or delete the organisation first.`,
          code: "sole_owner",
          organisations: sole,
        },
        { status: 409 },
      );
    }

    const db = await getDb();
    const originalEmail = user.email;
    const originalName = user.name;
    await db.delete(schema.orgMemberships).where(eq(schema.orgMemberships.userId, user.id));
    await db.delete(schema.companyMemberships).where(eq(schema.companyMemberships.userId, user.id));
    await db.delete(schema.authTokens).where(eq(schema.authTokens.userId, user.id));
    await revokeAllUserSessions(user.id);
    await db
      .update(schema.workspaceUsers)
      .set({
        email: `deleted+${user.id}@deleted.invalid`,
        name: "Deleted user",
        title: null,
        phone: null,
        avatarUrl: null,
        googleSub: null,
        passwordHash: hashPassword(crypto.randomBytes(32).toString("base64url")),
        mfaEnabled: false,
        mfaSecretEnc: null,
        mfaRecoveryCodes: [],
        activeFirmId: null,
        deletedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(schema.workspaceUsers.id, user.id));
    await appendAuditEntry({
      actor: `user:${user.id}`,
      action: "account.deleted",
      resourceType: "workspace_user",
      resourceId: user.id,
      summary: "A user deleted their account; personal details were erased",
      metadata: {},
      silentRealtime: true,
    });
    await sendEmail({
      kind: "account",
      to: originalEmail,
      subject: "Your Stakethread account was deleted",
      text: `Hi ${originalName},\n\nYour Stakethread account and personal details have been deleted. Company records you contributed to (such as statutory registers) stay with those companies as the law requires.`,
    });
    const res = NextResponse.json({ ok: true });
    res.headers.set("set-cookie", clearSessionCookie());
    return res;
  } catch (err) {
    return serverError(err, "Account deletion");
  }
}
