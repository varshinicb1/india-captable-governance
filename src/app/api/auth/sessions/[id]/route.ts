import { NextResponse } from "next/server";
import { z } from "zod";
import { requireSession } from "@/lib/access/guard";
import { serverError } from "@/lib/access/http";
import { clearSessionCookie, revokeSession } from "@/lib/security/auth";
import { appendAuditEntry } from "@/lib/security/audit-chain";

/** Signs out one device. Users can only revoke their own sessions. */
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const g = await requireSession(req);
    if (!g.ok) return g.response;
    const { id } = await params;
    if (!z.string().uuid().safeParse(id).success) return NextResponse.json({ error: "Session not found." }, { status: 404 });
    const revoked = await revokeSession(id, g.ctx.user.id);
    if (!revoked) return NextResponse.json({ error: "Session not found." }, { status: 404 });
    await appendAuditEntry({
      actor: g.ctx.user.name,
      action: "auth.session_revoked",
      resourceType: "workspace_user",
      resourceId: g.ctx.user.id,
      summary: `${g.ctx.user.name} signed out a device`,
      metadata: { sessionId: id },
      silentRealtime: true,
    });
    const res = NextResponse.json({ ok: true });
    if (id === g.ctx.session.sid) res.headers.set("set-cookie", clearSessionCookie());
    return res;
  } catch (err) {
    return serverError(err, "Revoke session");
  }
}
