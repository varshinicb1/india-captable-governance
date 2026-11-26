import { NextResponse } from "next/server";
import { listAuditEntries, verifyAuditChain } from "@/lib/security/audit-chain";
import { listStartups } from "@/lib/queries";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const limit = Math.min(250, Math.max(1, Number(url.searchParams.get("limit") ?? 100)));
    const [entries, verification, startups] = await Promise.all([
      listAuditEntries(limit),
      verifyAuditChain(),
      listStartups(),
    ]);
    const startupMap = new Map(startups.map((s) => [s.id, { name: s.name, slug: s.slug }]));

    return NextResponse.json({
      verification,
      entries: entries.map((e) => ({
        ...e,
        startupName: e.startupId ? startupMap.get(e.startupId)?.name ?? null : null,
        startupSlug: e.startupId ? startupMap.get(e.startupId)?.slug ?? null : null,
      })),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load audit ledger" },
      { status: 500 },
    );
  }
}
