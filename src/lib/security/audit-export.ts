import { NextResponse } from "next/server";
import { listVisibleAuditEntries } from "@/lib/access/audit-scope";
import { requireDataSession } from "@/lib/access/guard";
import { getDataScope } from "@/lib/access/accounts";
import { verifyScopedAuditChain } from "./audit-chain";
import { toCsv } from "./company-export";
import { consumeRateLimit } from "./throttle";
import { readTrail } from "@/lib/audit/trail";

/**
 * GET /api/audit?export=csv|json: the audit entries the caller may see, with each entry's previous and own
 * SHA-256 hash, plus the result of verifying the chain for their companies right now. Anyone can recompute the hashes to
 * prove nothing was changed after the fact.
 */
export async function auditExport(req: Request): Promise<Response> {
  {
    const g = await requireDataSession(req);
    if (!g.ok) return g.response;
    if (!(await consumeRateLimit(`audit-export:${g.ctx.user.id}`, 20, 60 * 60_000)).allowed) {
      return NextResponse.json({ error: "Too many exports. Try again later." }, { status: 429 });
    }
    const format = new URL(req.url).searchParams.get("export") === "json" ? "json" : "csv";
    const scope = await getDataScope(g.ctx.user.id, "audit:read", g.ctx.blockedFirms);
    const [entries, verification] = await Promise.all([listVisibleAuditEntries(g.ctx.user, g.ctx.memberships, 1000, g.ctx.blockedFirms), verifyScopedAuditChain(scope.startupIds)]);
    const rows = entries.map((e) => {
      const t = readTrail(e.metadata);
      return {
        seq: e.seq,
        createdAt: e.createdAt.toISOString(),
        actor: e.actor,
        actorEmail: t?.actor.email ?? "",
        action: e.action,
        resourceType: e.resourceType,
        resourceId: e.resourceId,
        summary: e.summary,
        companyId: e.startupId ?? "",
        organisationId: t?.account.firmId ?? "",
        actorOrganisation: t?.account.actorFirmName ?? "",
        ip: t?.network.ip ?? "",
        country: t?.network.country ?? "",
        network: t?.network.asOrg ? `AS${t.network.asn ?? "?"} ${t.network.asOrg}` : "",
        vpnSuspected: t ? (t.network.vpnSuspected ? "yes" : "no") : "",
        vpnReason: t?.network.reasons.join("; ") ?? "",
        documentSha256: t?.document?.sha256 ?? "",
        prevHash: e.prevHash,
        entryHash: e.entryHash,
      };
    });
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
