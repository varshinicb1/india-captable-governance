import { NextResponse } from "next/server";
import { requireSession } from "@/lib/access/guard";
import { serverError } from "@/lib/access/http";
import { verifyAuditChain } from "@/lib/security/audit-chain";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const g = await requireSession(req);
    if (!g.ok) return g.response;
    const verification = await verifyAuditChain();
    return NextResponse.json({ verification, verifiedAt: new Date().toISOString() });
  } catch (err) {
    return serverError(err, "Verify audit trail");
  }
}
