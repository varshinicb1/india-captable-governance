import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { and, eq, inArray, isNull, ne } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { listSoleOwnedFirms } from "@/lib/access/accounts";
import { requireSession } from "@/lib/access/guard";
import { parseJson, serverError } from "@/lib/access/http";
import { sendEmail } from "@/lib/email/mailer";
import { clearSessionCookie, hashPassword, revokeAllUserSessions, verifyPassword } from "@/lib/security/auth";
import { watchBooksAccess } from "@/lib/books/access";
import { appendAuditEntry } from "@/lib/security/audit-chain";

const bodySchema = z.object({
  password: z.string().max(512).optional(),
  confirm: z.literal("DELETE", { error: 'Type DELETE to confirm.' }),
});

/**
 * Deletes the signed-in user's account (DPDP Act 2023 right to erasure). Personal details are erased and
 * memberships removed; audit entries keep only an opaque id so statutory records stay intact.
 * Blocked while the user is the only owner of an organisation that has companies or other members;
 * an empty organisation they alone own is deleted with the account.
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
    // An empty organisation the user alone owns (no companies, no other members) goes with the account.
    // Signed-in users always get a personal workspace, so without this a sole owner could never delete
    // their account: deleting the last organisation just creates a fresh empty one on the next request.
    const db = await getDb();
    const soleOwned = await listSoleOwnedFirms(user.id);
    const disposable: string[] = [];
    const sole: typeof soleOwned = [];
    for (const f of soleOwned) {
      const [company] = await db
        .select({ id: schema.startups.id })
        .from(schema.startups)
        .where(eq(schema.startups.firmId, f.firmId))
        .limit(1);
      const [otherMember] = await db
        .select({ id: schema.orgMemberships.id })
        .from(schema.orgMemberships)
        .where(and(eq(schema.orgMemberships.firmId, f.firmId), ne(schema.orgMemberships.userId, user.id)))
        .limit(1);
      if (!company && !otherMember) disposable.push(f.firmId);
      else sole.push(f);
    }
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

    if (disposable.length > 0) {
      await db
        .update(schema.firms)
        .set({ deletedAt: new Date() })
        .where(and(inArray(schema.firms.id, disposable), isNull(schema.firms.deletedAt)));
      await db
        .update(schema.invitations)
        .set({ revokedAt: new Date() })
        .where(
          and(
            inArray(schema.invitations.firmId, disposable),
            isNull(schema.invitations.acceptedAt),
            isNull(schema.invitations.revokedAt),
          ),
        );
    }
    const originalEmail = user.email;
    const originalName = user.name;
    const endBooks = await watchBooksAccess(user);
    await db.delete(schema.orgMemberships).where(eq(schema.orgMemberships.userId, user.id));
    await db.delete(schema.companyMemberships).where(eq(schema.companyMemberships.userId, user.id));
    await endBooks();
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
