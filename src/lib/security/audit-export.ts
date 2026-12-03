import { NextResponse } from "next/server";
import { listVisibleAuditEntries } from "@/lib/access/audit-scope";
import { requireSession } from "@/lib/access/guard";
import { verifyAuditChain } from "./audit-chain";
import { toCsv } from "./company-export";
import { consumeRateLimit } from "./throttle";

/**
 * GET /api/audit?export=csv|json: the audit entries the caller may see, with each entry's previous and own
 * SHA-256 hash, plus the result of verifying the whole chain right now. Anyone can recompute the hashes to
 * prove nothing was changed after the fact.
 */
export async function auditExport(req: Request): Promise<Response> {
  {
    const g = await requireSession(req);
    if (!g.ok) return g.response;
    if (!(await consumeRateLimit(`audit-export:${g.ctx.user.id}`, 20, 60 * 60_000)).allowed) {
      return NextResponse.json({ error: "Too many exports. Try again later." }, { status: 429 });
    }
    const format = new URL(req.url).searchParams.get("export") === "json" ? "json" : "csv";
    const [entries, verification] = await Promise.all([listVisibleAuditEntries(g.ctx.user, g.ctx.memberships, 1000), verifyAuditChain()]);
    const rows = entries.map((e) => ({
      seq: e.seq,
      createdAt: e.createdAt.toISOString(),
      actor: e.actor,
      action: e.action,
      resourceType: e.resourceType,
      resourceId: e.resourceId,
      summary: e.summary,
      prevHash: e.prevHash,
      entryHash: e.entryHash,
    }));
    const stamp = new Date().toISOString();
    const headers = { "cache-control": "no-store" };
    if (format === "json") {
      return new NextResponse(
        JSON.stringify(
          {
            exportedAt: stamp,
            algorithm: "SHA-256 over prevHash + '|' + canonical JSON of {seq, startupId, actor, action, resourceType, resourceId, summary, metadata, createdAtIso}",
            verification,
            entries: entries.map((e) => ({ ...e, createdAt: e.createdAt.toISOString() })),
          },
          null,
          2,
        ),
        { headers: { ...headers, "content-type": "application/json", "content-disposition": `attachment; filename="stakethread-audit-${stamp.slice(0, 10)}.json"` } },
      );
    }
    const csv =
      `# Chain check at ${stamp}: ${verification.valid ? "intact" : `BROKEN at entry ${verification.brokenAtSeq}`} · ${verification.totalEntries} entries · head ${verification.headHash}\r\n` +
      toCsv(rows).replace(/^﻿/, "");
    return new NextResponse("﻿" + csv, {
      headers: { ...headers, "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="stakethread-audit-${stamp.slice(0, 10)}.csv"` },
    });
  }
}
