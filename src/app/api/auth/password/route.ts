import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { getActiveSessionFromRequest, hashPassword, verifyPassword } from "@/lib/security/auth";
import { appendAuditEntry } from "@/lib/security/audit-chain";

const passwordChangeSchema = z.object({
  currentPassword: z.string().max(128).optional(),
  newPassword: z
    .string()
    .min(10, "Password must be at least 10 characters")
    .max(128)
    .regex(/[A-Z]/, "Include at least one uppercase letter")
    .regex(/[a-z]/, "Include at least one lowercase letter")
    .regex(/[0-9]/, "Include at least one digit"),
});

export async function POST(req: Request) {
  try {
    const session = await getActiveSessionFromRequest(req);
    if (!session) {
      return NextResponse.json({ error: "Sign in to manage your password." }, { status: 401 });
    }

    const body = await req.json();
    const parsed = passwordChangeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Password does not meet strength requirements.", details: parsed.error.flatten().fieldErrors },
        { status: 400 },
      );
    }

    const db = await getDb();
    const [user] = await db.select().from(schema.workspaceUsers).where(eq(schema.workspaceUsers.id, session.userId)).limit(1);
    if (!user) return NextResponse.json({ error: "Account not found." }, { status: 404 });

    const isOAuthAccount = user.authProvider === "google" || user.authProvider === "google-sandbox";
    if (!isOAuthAccount) {
      if (!parsed.data.currentPassword) {
        return NextResponse.json({ error: "Current password is required to change password." }, { status: 400 });
      }
      if (!verifyPassword(parsed.data.currentPassword, user.passwordHash)) {
        return NextResponse.json({ error: "Current password is incorrect." }, { status: 400 });
      }
    }

    await db
      .update(schema.workspaceUsers)
      .set({
        passwordHash: hashPassword(parsed.data.newPassword),
        updatedAt: new Date(),
      })
      .where(eq(schema.workspaceUsers.id, user.id));

    await appendAuditEntry({
      actor: `${user.name} (${user.role})`,
      action: isOAuthAccount ? "auth.backup_password_set" : "auth.password_changed",
      resourceType: "workspace_user",
      resourceId: user.id,
      summary: `${isOAuthAccount ? "Configured backup scrypt password" : "Rotated scrypt password"} for ${user.name}`,
      metadata: { authProvider: user.authProvider },
      silentRealtime: true,
    });

    return NextResponse.json({
      ok: true,
      message: isOAuthAccount
        ? "Backup password set with salted scrypt. You can now sign in with Google or email/password."
        : "Password updated securely with salted scrypt.",
    });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Failed to update password" }, { status: 500 });
  }
}
