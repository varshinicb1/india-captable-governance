import { NextResponse } from "next/server";
import { requireDataSession } from "@/lib/access/guard";
import { serverError } from "@/lib/access/http";
import { verifyScopedAuditChain } from "@/lib/security/audit-chain";
import { getDataScope } from "@/lib/access/accounts";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const g = await requireDataSession(req);
    if (!g.ok) return g.response;
    const verification = await verifyScopedAuditChain((await getDataScope(g.ctx.user.id, "audit:read", g.ctx.blockedFirms)).startupIds);
    return NextResponse.json({ verification, verifiedAt: new Date().toISOString() });
  } catch (err) {
    return serverError(err, "Verify audit trail");
  }
}
