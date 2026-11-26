import { NextResponse } from "next/server";
import { verifyAuditChain } from "@/lib/security/audit-chain";

export const dynamic = "force-dynamic";

export async function POST() {
  try {
    const verification = await verifyAuditChain();
    return NextResponse.json({ verification, verifiedAt: new Date().toISOString() });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Verification failed" },
      { status: 500 },
    );
  }
}
