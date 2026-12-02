import { NextResponse } from "next/server";
import { z } from "zod";
import { requireSession } from "@/lib/access/guard";
import { parseJson, serverError } from "@/lib/access/http";
import { acceptInvitation } from "@/lib/access/invitations";
import { appendAuditEntry } from "@/lib/security/audit-chain";

const bodySchema = z.object({ token: z.string().trim().min(20).max(200) });

/** Accepts an invitation for the signed-in user (their email must match the invited address). */
export async function POST(req: Request) {
  try {
    const g = await requireSession(req);
    if (!g.ok) return g.response;
    const parsed = await parseJson(req, bodySchema);
    if (!parsed.ok) return parsed.response;
    const result = await acceptInvitation(parsed.data.token, g.ctx.user);
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
    await appendAuditEntry({
      startupId: result.startupId,
      actor: g.ctx.user.name,
      action: "org.invitation_accepted",
      resourceType: "firm",
      resourceId: result.firmId,
      summary: `${g.ctx.user.name} accepted an invitation`,
      metadata: { startupId: result.startupId },
      silentRealtime: true,
    });
    return NextResponse.json({ ok: true, organisationId: result.firmId, companyId: result.startupId });
  } catch (err) {
    return serverError(err, "Accept invitation");
  }
}
