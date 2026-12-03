import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { DEMO_SEED_EMAIL } from "@/db/access-ddl";
import { parseJson, respondWithNewSession, serverError } from "@/lib/access/http";
import { DEMO_GOOGLE_PROFILES, isDemoSignInEnabled, upsertGoogleUser } from "@/lib/security/google-oauth";
import { appendAuditEntry } from "@/lib/security/audit-chain";

const demoSchema = z.object({
  profileId: z.string().trim().max(60).optional(),
  email: z.string().trim().email().max(160).optional(),
  name: z.string().trim().min(2).max(120).optional(),
});

/**
 * Demo sign-in for exploring the sample workspace without a Google account. Disabled in production unless
 * ENABLE_DEMO_SIGNIN=true. Demo accounts only ever join the sample organisation, can't take over a real
 * account with the same email, and stop working the moment demo sign-in is switched off.
 */
export async function POST(req: Request) {
  try {
    if (!isDemoSignInEnabled()) return NextResponse.json({ error: "Demo sign-in is turned off." }, { status: 404 });
    const parsed = await parseJson(req, demoSchema);
    if (!parsed.ok) return parsed.response;
    const preset = parsed.data.profileId ? DEMO_GOOGLE_PROFILES.find((p) => p.id === parsed.data.profileId) : undefined;
    const email = (parsed.data.email || preset?.email || "").trim().toLowerCase();
    const name = (parsed.data.name || preset?.name || "").trim();
    if (!email || !name) return NextResponse.json({ error: "Pick a demo profile or enter a name and email." }, { status: 400 });

    let result;
    try {
      result = await upsertGoogleUser({
        email,
        name,
        googleSub: `sandbox-${crypto.createHash("sha256").update(email).digest("hex").slice(0, 24)}`,
        avatarUrl: null,
        authProvider: "google-sandbox",
      });
    } catch (e) {
      return NextResponse.json({ error: e instanceof Error ? e.message : "Demo sign-in failed." }, { status: 409 });
    }
    const { user, created } = result;
    if (user.mfaEnabled) return NextResponse.json({ error: "This demo account uses two-factor; sign in with its password." }, { status: 409 });

    // Join the sample organisation (owned by the seeded demo operator) as a CA/CS professional.
    const db = await getDb();
    const [demoFirm] = await db
      .select({ firmId: schema.orgMemberships.firmId })
      .from(schema.orgMemberships)
      .innerJoin(schema.workspaceUsers, eq(schema.workspaceUsers.id, schema.orgMemberships.userId))
      .where(and(eq(schema.workspaceUsers.email, DEMO_SEED_EMAIL), eq(schema.orgMemberships.role, "owner")))
      .limit(1);
    if (demoFirm) {
      await db
        .insert(schema.orgMemberships)
        .values({ firmId: demoFirm.firmId, userId: user.id, role: "professional" })
        .onConflictDoNothing();
      await db.update(schema.workspaceUsers).set({ activeFirmId: demoFirm.firmId }).where(eq(schema.workspaceUsers.id, user.id));
    }

    await appendAuditEntry({
      actor: user.name,
      action: created ? "auth.demo_signup" : "auth.demo_login",
      resourceType: "workspace_user",
      resourceId: user.id,
      summary: `${user.name} ${created ? "started" : "resumed"} a demo session`,
      metadata: {},
      silentRealtime: true,
    });
    return respondWithNewSession(req, user, { mfaVerified: true, authMethod: "demo", body: { ok: true, mode: "google-sandbox" } });
  } catch (err) {
    return serverError(err, "Demo sign-in");
  }
}
