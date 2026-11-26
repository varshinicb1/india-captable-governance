import { NextResponse } from "next/server";
import { clearSessionCookie, getActiveSessionFromRequest, revokeAllUserSessions } from "@/lib/security/auth";
import { appendAuditEntry } from "@/lib/security/audit-chain";
import { publishGovernanceEvent } from "@/lib/realtime/bus";

export async function POST(req: Request) {
  try {
    const session = await getActiveSessionFromRequest(req);
    if (!session) return NextResponse.json({ error: "Sign in first to revoke sessions." }, { status: 401 });

    const nextVersion = await revokeAllUserSessions(session.userId);
    if (nextVersion === null) return NextResponse.json({ error: "Account not found." }, { status: 404 });

    await appendAuditEntry({
      actor: `${session.name} (${session.role})`,
      action: "auth.sessions_revoked_all",
      resourceType: "workspace_user",
      resourceId: session.userId,
      summary: `Globally revoked all active sessions for ${session.name} (sessionVersion → ${nextVersion})`,
      metadata: { sessionVersion: nextVersion },
      silentRealtime: true,
    });
    publishGovernanceEvent({
      type: "auth.event",
      summary: `Revoked all active sessions for ${session.name}`,
      actor: session.name,
    });

    const res = NextResponse.json({ ok: true, sessionVersion: nextVersion });
    res.headers.set("set-cookie", clearSessionCookie());
    return res;
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Revocation failed" }, { status: 500 });
  }
}
