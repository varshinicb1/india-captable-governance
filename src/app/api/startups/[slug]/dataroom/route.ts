import { NextResponse } from "next/server";
import { and, eq, sql } from "drizzle-orm";
import { requirePermission } from "@/lib/access/guard";
import { serverError } from "@/lib/access/http";
import { getDb, schema } from "@/db";
import { listFiles } from "@/lib/files/vault";
import { listCapitalEntries } from "@/lib/capital/store";
import { buildDdIndex } from "@/lib/dataroom/dd-index";
import { analyticsForStartup, listAllowDownload, listQuestionsForStartup } from "@/lib/dataroom/store";

export const dynamic = "force-dynamic";

/** The company's view of its data room: per-link activity, Q&A inbox, download settings and the DD index. */
export async function GET(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await ctx.params;
    const g = await requirePermission(req, "links:manage", { startupSlug: slug }, { skipPlanCheck: true });
    if (!g.ok) return g.response;
    const startup = g.ctx.startup!;
    const db = await getDb();

    const [files, analytics, questions, allow, capital, instCount, eventCount, esopCount] = await Promise.all([
      listFiles(startup.id),
      analyticsForStartup(startup.id),
      listQuestionsForStartup(startup.id),
      listAllowDownload(startup.id),
      listCapitalEntries(startup.id).catch(() => []),
      db.select({ n: sql<number>`count(*)::int` }).from(schema.instruments).where(eq(schema.instruments.startupId, startup.id)),
      db.select({ n: sql<number>`count(*)::int` }).from(schema.securitiesEvents).where(eq(schema.securitiesEvents.startupId, startup.id)),
      db
        .select({ n: sql<number>`count(*)::int` })
        .from(schema.instruments)
        .where(and(eq(schema.instruments.startupId, startup.id), sql`${schema.instruments.kind} in ('esop_grant', 'esop_pool')`)),
    ]);

    const ddIndex = buildDdIndex(
      files.map((f) => ({ id: f.id, name: f.name, category: f.category })),
      {
        capTable: Number(instCount[0]?.n ?? 0) > 0,
        registers: Number(eventCount[0]?.n ?? 0) > 0,
        esop: Number(esopCount[0]?.n ?? 0) > 0,
        valuation: capital.some((c) => c.kind === "valuation"),
      },
    );

    return NextResponse.json({
      analytics: Object.fromEntries(analytics),
      questions,
      allowDownload: Object.fromEntries(allow),
      ddIndex,
    });
  } catch (err) {
    return serverError(err, "Failed to load data room activity");
  }
}
