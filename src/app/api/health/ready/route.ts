import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { checkDbHealth } from "@/db";
import { activeProvider } from "@/lib/ai";
import { getEncryptionPosture } from "@/lib/security/crypto";
import { verifyAuditChain } from "@/lib/security/audit-chain";
import { listCircuitSnapshots } from "@/lib/resilience/circuit-breaker";

export const dynamic = "force-dynamic";

function hasOperatorToken(req: Request): boolean {
  const expected = process.env.METRICS_TOKEN?.trim();
  if (!expected || expected.length < 16) return false;
  const a = Buffer.from(req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "");
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function GET(req: Request) {
  try {
    // The full check walks the whole platform audit chain (every tenant's entries), so it is for operators only:
    // it needs "Authorization: Bearer $METRICS_TOKEN". Everyone else (status page, uptime monitor) gets the light
    // database check, as with ?light=1, and never sees platform-wide audit counts or hashes.
    if (new URL(req.url).searchParams.get("light") === "1" || !hasOperatorToken(req)) {
      const db = await checkDbHealth();
      return NextResponse.json(
        { ok: db.primary.ok, status: db.primary.ok ? "ready" : "degraded", ts: new Date().toISOString() },
        { status: db.primary.ok ? 200 : 503, headers: { "cache-control": "no-store" } },
      );
    }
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
