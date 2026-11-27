import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { buildSessionCookie, getActiveSessionFromRequest, signSessionToken } from "@/lib/security/auth";
import { appendAuditEntry } from "@/lib/security/audit-chain";
import { publishGovernanceEvent } from "@/lib/realtime/bus";

const profilePatchSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(120),
  role: z.enum(["ca_cs", "founder"]),
  firmName: z.string().trim().min(2, "Organization / Firm name is required").max(160),
});

export async function PATCH(req: Request) {
  try {
    const session = await getActiveSessionFromRequest(req);
    if (!session) {
      return NextResponse.json({ error: "Sign in to update your profile." }, { status: 401 });
    }

    const body = await req.json();
    const parsed = profilePatchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten().fieldErrors },
        { status: 400 },
      );
    }

    const db = await getDb();
    const [updated] = await db
      .update(schema.workspaceUsers)
      .set({
        name: parsed.data.name,
        role: parsed.data.role,
        firmName: parsed.data.firmName,
        updatedAt: new Date(),
      })
      .where(eq(schema.workspaceUsers.id, session.userId))
      .returning();

    if (!updated) {
      return NextResponse.json({ error: "Account not found." }, { status: 404 });
    }

    const refreshedToken = signSessionToken({
      userId: updated.id,
      email: updated.email,
      name: updated.name,
      role: updated.role,
      mfaVerified: session.mfaVerified,
      sessionVersion: updated.sessionVersion,
    });

    await appendAuditEntry({
      actor: `${updated.name} (${updated.role})`,
      action: "auth.profile_updated",
      resourceType: "workspace_user",
      resourceId: updated.id,
      summary: `Updated profile for "${updated.name}" (persona=${updated.role}, org="${updated.firmName}")`,
      metadata: { role: updated.role },
      silentRealtime: true,
    });
    publishGovernanceEvent({
      type: "auth.event",
      summary: `${updated.name} updated portal profile`,
      actor: updated.name,
    });

    const res = NextResponse.json({
      ok: true,
      user: {
        id: updated.id,
        email: updated.email,
        name: updated.name,
        role: updated.role,
        authProvider: updated.authProvider,
        avatarUrl: updated.avatarUrl,
        firmName: updated.firmName,
        mfaEnabled: updated.mfaEnabled,
        sessionVersion: updated.sessionVersion,
      },
    });
    res.headers.set("set-cookie", buildSessionCookie(refreshedToken));
    return res;
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Failed to update profile" }, { status: 500 });
  }
}
