import { NextResponse } from "next/server";
import { getDataScope } from "@/lib/access/accounts";
import { requireDataSession } from "@/lib/access/guard";
import { serverError } from "@/lib/access/http";
import { getComplianceSnapshot } from "@/lib/queries";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const g = await requireDataSession(req);
    if (!g.ok) return g.response;
    const snapshot = await getComplianceSnapshot(await getDataScope(g.ctx.user.id, "compliance:read", g.ctx.blockedFirms));
    return NextResponse.json(snapshot);
  } catch (err) {
    return serverError(err, "Load compliance status");
  }
}
