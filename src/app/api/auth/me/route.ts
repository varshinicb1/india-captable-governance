import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getActiveSessionFromRequest } from "@/lib/security/auth";
import { buildGoogleCallbackUrl, isGoogleOAuthConfigured } from "@/lib/security/google-oauth";
import { getFirmOverview } from "@/lib/queries";
import { verifyAuditChain } from "@/lib/security/audit-chain";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const [session, overview, audit] = await Promise.all([
      getActiveSessionFromRequest(req),
      getFirmOverview(),
      verifyAuditChain(),
    ]);

    const workspaceStats = {
      managedStartups: overview.clients.length,
      pendingDrafts: overview.clients.reduce((a, c) => a + c.pendingReviewDrafts, 0),
      activeLinks: overview.clients.reduce((a, c) => a + c.activeLinksCount, 0),
      auditChainValid: audit.valid,
      auditEntries: audit.totalEntries,
    };

    const googleOAuthConfigured = isGoogleOAuthConfigured();
    const callbackUrl = buildGoogleCallbackUrl(req);

    if (!session) {
      return NextResponse.json({
        authenticated: false,
        mode: "zero-friction-local-demo",
        googleOAuthConfigured,
        callbackUrl,
        workspaceStats,
        user: null,
      });
    }

    const db = await getDb();
    const [user] = await db.select().from(schema.workspaceUsers).where(eq(schema.workspaceUsers.id, session.userId)).limit(1);
    if (!user) {
      return NextResponse.json({
        authenticated: false,
        mode: "zero-friction-local-demo",
        googleOAuthConfigured,
        callbackUrl,
        workspaceStats,
        user: null,
      });
    }

    return NextResponse.json({
      authenticated: true,
      mode: "hardened-session",
      googleOAuthConfigured,
      callbackUrl,
      workspaceStats,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        authProvider: user.authProvider,
        avatarUrl: user.avatarUrl,
        firmName: user.firmName,
        mfaEnabled: user.mfaEnabled,
        mfaVerified: session.mfaVerified,
        sessionVersion: user.sessionVersion,
        createdAt: user.createdAt,
      },
    });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Failed to check session" }, { status: 500 });
  }
}
