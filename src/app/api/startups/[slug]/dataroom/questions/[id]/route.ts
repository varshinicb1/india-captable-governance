import { NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/lib/access/guard";
import { serverError } from "@/lib/access/http";
import { answerQuestion } from "@/lib/dataroom/store";
import { appendAuditEntry } from "@/lib/security/audit-chain";

const bodySchema = z.object({ answer: z.string().trim().min(1, "Write an answer").max(4000) });

/** Answers a data-room question. Only questions asked about this company can be answered here. */
export async function POST(req: Request, ctx: { params: Promise<{ slug: string; id: string }> }) {
  try {
    const { slug, id } = await ctx.params;
    const g = await requirePermission(req, "links:manage", { startupSlug: slug });
    if (!g.ok) return g.response;
    const startup = g.ctx.startup!;
    const parsed = bodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Validation failed" }, { status: 400 });

    const q = await answerQuestion({ id, startupId: startup.id, answer: parsed.data.answer, answeredBy: g.ctx.name || startup.name });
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
    return serverError(err, "Failed to save the answer");
  }
}
