import { NextResponse } from "next/server";
import { clearSessionCookie, getActiveSessionFromRequest, revokeSession } from "@/lib/security/auth";
import { appendAuditEntry } from "@/lib/security/audit-chain";

export async function POST(req: Request) {
  const session = await getActiveSessionFromRequest(req);
  if (session?.sid) {
    await revokeSession(session.sid, session.userId);
    await appendAuditEntry({
      actor: session.name,
      action: "auth.logout",
      resourceType: "workspace_user",
      resourceId: session.userId,
      summary: `${session.name} signed out`,
      metadata: {},
      silentRealtime: true,
    });
  }
  const res = NextResponse.json({ ok: true });
  res.headers.set("set-cookie", clearSessionCookie());
  res.headers.set("cache-control", "no-store");
  return res;
}
