import { NextResponse } from "next/server";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { requirePermission } from "@/lib/access/guard";
import { readJson, serverError } from "@/lib/access/http";
import { getDb, schema } from "@/db";
import { listFiles } from "@/lib/files/vault";
import { listCapitalEntries } from "@/lib/capital/store";
import { buildDdIndex } from "@/lib/dataroom/dd-index";
import { analyticsForStartup, answerQuestion, listAllowDownload, listQuestionsForStartup, setAllowDownload } from "@/lib/dataroom/store";
import { appendAuditEntry } from "@/lib/security/audit-chain";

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

const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("downloads"), linkId: z.string().uuid(), allowDownload: z.boolean() }),
  z.object({ action: z.literal("answer"), questionId: z.string().uuid(), answer: z.string().trim().min(1, "Write an answer").max(4000) }),
]);

/**
 * Company actions: turn downloads on or off for one of its links, or answer a question asked about it.
 * The link or question must belong to this company, checked in the same query that changes it.
 */
export async function POST(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await ctx.params;
    const g = await requirePermission(req, "links:manage", { startupSlug: slug });
    if (!g.ok) return g.response;
    const startup = g.ctx.startup!;
    const read = await readJson(req);
    if (!read.ok) return read.response;
    const parsed = actionSchema.safeParse(read.body);
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Validation failed" }, { status: 400 });
    const body = parsed.data;

    if (body.action === "downloads") {
      const db = await getDb();
      const [link] = await db
        .select()
        .from(schema.shareLinks)
        .where(and(eq(schema.shareLinks.id, body.linkId), eq(schema.shareLinks.startupId, startup.id)))
        .limit(1);
      if (!link) return NextResponse.json({ error: "Share link not found" }, { status: 404 });
      await setAllowDownload(link.id, startup.id, body.allowDownload);
      await appendAuditEntry({
        startupId: startup.id,
        startupSlug: startup.slug,
        actor: g.ctx.actor,
        action: "dataroom.link_downloads",
        resourceType: "share_link",
        resourceId: link.id,
        summary: `${body.allowDownload ? "Allowed" : "Blocked"} downloads on the data-room link for "${link.recipientLabel}"`,
        metadata: { allowDownload: body.allowDownload },
        silentRealtime: true,
      });
      return NextResponse.json({ linkId: link.id, allowDownload: body.allowDownload });
    }

    const q = await answerQuestion({ id: body.questionId, startupId: startup.id, answer: body.answer, answeredBy: g.ctx.name || startup.name });
    if (!q) return NextResponse.json({ error: "Question not found" }, { status: 404 });
    await appendAuditEntry({
      startupId: startup.id,
      startupSlug: startup.slug,
      actor: g.ctx.actor,
      action: "dataroom.question_answered",
      resourceType: "dataroom_question",
      resourceId: q.id,
      summary: `Answered a data-room question from ${q.asker}`,
      metadata: { linkId: q.linkId },
      silentRealtime: true,
    });
    return NextResponse.json({ question: q });
  } catch (err) {
    return serverError(err, "Failed to update the data room");
  }
}
