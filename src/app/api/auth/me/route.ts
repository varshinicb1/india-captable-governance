import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getActiveSessionFromRequest } from "@/lib/security/auth";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const session = await getActiveSessionFromRequest(req);
    if (!session) {
      return NextResponse.json({
        authenticated: false,
        mode: "zero-friction-local-demo",
        user: null,
      });
    }
    const db = await getDb();
    const [user] = await db.select().from(schema.workspaceUsers).where(eq(schema.workspaceUsers.id, session.userId)).limit(1);
    if (!user) {
      return NextResponse.json({ authenticated: false, mode: "zero-friction-local-demo", user: null });
    }
    return NextResponse.json({
      authenticated: true,
      mode: "hardened-session",
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        mfaEnabled: user.mfaEnabled,
        mfaVerified: session.mfaVerified,
        sessionVersion: user.sessionVersion,
      },
    });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Failed to check session" }, { status: 500 });
  }
}
