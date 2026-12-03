import { NextResponse } from "next/server";
import { and, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { parseJson, serverError } from "@/lib/access/http";
import { consumeAuthToken, sendSecurityNotice } from "@/lib/access/tokens";
import { revokeAllUserSessions } from "@/lib/security/auth";
import { appendAuditEntry } from "@/lib/security/audit-chain";

const bodySchema = z.object({ token: z.string().trim().min(20).max(200), kind: z.enum(["verify", "email_change"]).default("verify") });

/** Confirms an email address (new account) or a change of sign-in email. */
export async function POST(req: Request) {
  try {
    const parsed = await parseJson(req, bodySchema);
    if (!parsed.ok) return parsed.response;
    const db = await getDb();

    if (parsed.data.kind === "email_change") {
      const token = await consumeAuthToken(parsed.data.token, "email_change");
      const newEmail = token?.payload?.newEmail?.toLowerCase();
      if (!token || !newEmail) return NextResponse.json({ error: "This link is invalid or has expired." }, { status: 400 });
      const [taken] = await db
        .select({ id: schema.workspaceUsers.id })
        .from(schema.workspaceUsers)
        .where(and(eq(schema.workspaceUsers.email, newEmail), ne(schema.workspaceUsers.id, token.userId)))
        .limit(1);
      if (taken) return NextResponse.json({ error: "That email address is already in use." }, { status: 409 });
      const [before] = await db.select().from(schema.workspaceUsers).where(eq(schema.workspaceUsers.id, token.userId)).limit(1);
      if (!before || before.deletedAt) return NextResponse.json({ error: "This link is invalid or has expired." }, { status: 400 });
      await db
        .update(schema.workspaceUsers)
        .set({ email: newEmail, emailVerifiedAt: new Date(), googleSub: null, updatedAt: new Date() })
        .where(eq(schema.workspaceUsers.id, token.userId));
      await revokeAllUserSessions(token.userId);
      await sendSecurityNotice(before, `Your sign-in email was changed to ${newEmail}`);
      await appendAuditEntry({
        actor: before.name,
        action: "auth.email_changed",
        resourceType: "workspace_user",
        resourceId: before.id,
        summary: `${before.name} changed their sign-in email; all sessions were signed out`,
        metadata: {},
        silentRealtime: true,
      });
      return NextResponse.json({ ok: true, message: "Email updated. Sign in with your new address." });
    }

    const token = await consumeAuthToken(parsed.data.token, "email_verify");
    if (!token) return NextResponse.json({ error: "This link is invalid or has expired. Request a new one from Account settings." }, { status: 400 });
    await db
      .update(schema.workspaceUsers)
      .set({ emailVerifiedAt: new Date(), updatedAt: new Date() })
      .where(eq(schema.workspaceUsers.id, token.userId));
    await appendAuditEntry({
      actor: "system",
      action: "auth.email_verified",
      resourceType: "workspace_user",
      resourceId: token.userId,
      summary: "Email address confirmed",
      metadata: {},
      silentRealtime: true,
    });
    return NextResponse.json({ ok: true, message: "Thanks, your email is confirmed." });
  } catch (err) {
    return serverError(err, "Email verification");
  }
}
