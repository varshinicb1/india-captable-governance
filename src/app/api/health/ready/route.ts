import { NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { checkDbHealth } from "@/db";
import { activeProvider } from "@/lib/ai";
import { getEncryptionPosture } from "@/lib/security/crypto";
import { verifyAuditChain } from "@/lib/security/audit-chain";
import { listCircuitSnapshots } from "@/lib/resilience/circuit-breaker";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const [db, audit] = await Promise.all([checkDbHealth(), verifyAuditChain()]);
    return NextResponse.json({
      ok: db.primary.ok,
      status: db.primary.ok ? "ready" : "degraded",
      db,
      aiMode: activeProvider() ?? "local-template",
      encryption: getEncryptionPosture(),
      auditChain: {
        valid: audit.valid,
        totalEntries: audit.totalEntries,
        latestSeq: audit.latestSeq,
        headHash: audit.headHash,
      },
      circuits: listCircuitSnapshots(),
      ts: new Date().toISOString(),
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        status: "not_ready",
        error: (logger.error("Readiness check failed", { error: err instanceof Error ? err.message : String(err) }), "Readiness check failed"),
        circuits: listCircuitSnapshots(),
      },
      { status: 503 },
    );
  }
}
