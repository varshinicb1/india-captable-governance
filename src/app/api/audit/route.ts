import { NextResponse } from "next/server";
import { listVisibleAuditEntries } from "@/lib/access/audit-scope";
import { requireDataSession } from "@/lib/access/guard";
import { serverError } from "@/lib/access/http";
import { verifyScopedAuditChain } from "@/lib/security/audit-chain";
import { getDataScope } from "@/lib/access/accounts";
import { auditExport } from "@/lib/security/audit-export";
import { listStartups } from "@/lib/queries";
import { auditWhereFields } from "@/lib/audit/view";

export const dynamic = "force-dynamic";

/**
 * Audit trail entries the caller may see: entries for companies where they hold audit:read, entries about
 * their organisations, and their own account activity. Chain verification covers the companies they may audit.
 */
export async function GET(req: Request) {
  try {
    if (new URL(req.url).searchParams.has("export")) return await auditExport(req);
    const g = await requireDataSession(req);
    if (!g.ok) return g.response;
    const url = new URL(req.url);
    const limit = Math.min(250, Math.max(1, Number(url.searchParams.get("limit") ?? 100) || 100));
    const scope = await getDataScope(g.ctx.user.id, "audit:read", g.ctx.blockedFirms);
    const [visible, verification, startups] = await Promise.all([
      listVisibleAuditEntries(g.ctx.user, g.ctx.memberships, limit, g.ctx.blockedFirms),
      verifyScopedAuditChain(scope.startupIds),
      listStartups([...scope.startupIds]),
    ]);
    const startupMap = new Map(startups.map((s) => [s.id, { name: s.name, slug: s.slug }]));
    return NextResponse.json({
      verification,
      entries: visible.map((e) => ({
        ...e,
        ...auditWhereFields(e.metadata),
        startupName: e.startupId ? (startupMap.get(e.startupId)?.name ?? null) : null,
        startupSlug: e.startupId ? (startupMap.get(e.startupId)?.slug ?? null) : null,
      })),
    });
  } catch (err) {
    return serverError(err, "Load audit trail");
  }
}
