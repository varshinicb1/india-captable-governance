import { NextResponse } from "next/server";
import { clearSessionCookie, getActiveSessionFromRequest } from "@/lib/security/auth";
import { appendAuditEntry } from "@/lib/security/audit-chain";

export async function POST(req: Request) {
  const session = await getActiveSessionFromRequest(req);
  if (session) {
    await appendAuditEntry({
      actor: `${session.name} (${session.role})`,
      action: "auth.logout",
      resourceType: "workspace_user",
      resourceId: session.userId,
      summary: `Operator ${session.name} signed out`,
      metadata: {},
      silentRealtime: true,
    });
  }
  const res = NextResponse.json({ ok: true });
  res.headers.set("set-cookie", clearSessionCookie());
  return res;
}
