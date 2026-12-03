import { NextResponse } from "next/server";
import { requireSession } from "@/lib/access/guard";
import { serverError } from "@/lib/access/http";
import { clearSessionCookie, revokeAllUserSessions } from "@/lib/security/auth";
import { appendAuditEntry } from "@/lib/security/audit-chain";

/** Signs the user out on every device, including this one. */
export async function POST(req: Request) {
  try {
    const g = await requireSession(req);
    if (!g.ok) return g.response;
    await revokeAllUserSessions(g.ctx.user.id);
    await appendAuditEntry({
      actor: g.ctx.user.name,
      action: "auth.sessions_revoked_all",
      resourceType: "workspace_user",
      resourceId: g.ctx.user.id,
      summary: `${g.ctx.user.name} signed out on all devices`,
      metadata: {},
      silentRealtime: true,
    });
    const res = NextResponse.json({ ok: true });
    res.headers.set("set-cookie", clearSessionCookie());
    return res;
  } catch (err) {
    return serverError(err, "Sign out everywhere");
  }
}
