import { NextResponse } from "next/server";
import { z } from "zod";
import { activeShare, UUID_RE } from "@/lib/dataroom/share-access";
import { askQuestion, listQuestionsForLink } from "@/lib/dataroom/store";
import { getFile } from "@/lib/files/vault";
import { appendAuditEntry } from "@/lib/security/audit-chain";

export const dynamic = "force-dynamic";

const askSchema = z.object({
  question: z.string().trim().min(3, "Write a question").max(2000),
  fileId: z.string().regex(UUID_RE).nullable().optional(),
});

/** Questions asked through this link only; other recipients' questions are never returned. */
export async function GET(_req: Request, ctx: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await ctx.params;
    const data = await activeShare(token);
    if (!data) return NextResponse.json({ error: "This link is no longer active." }, { status: 403 });
    const questions = await listQuestionsForLink(data.link.id);
    return NextResponse.json({ questions: questions.map(({ linkId: _l, ...q }) => q) });
  } catch {
    return NextResponse.json({ error: "Could not load questions." }, { status: 500 });
  }
}

export async function POST(req: Request, ctx: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await ctx.params;
    const data = await activeShare(token);
    if (!data) return NextResponse.json({ error: "This link is no longer active." }, { status: 403 });
    const parsed = askSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Bad request." }, { status: 400 });
    }
    let fileName: string | null = null;
    const fileId = parsed.data.fileId ?? null;
    if (fileId) {
      const found = await getFile(fileId);
      if (!found || found.file.deletedAt || found.file.startupId !== data.startup.id) {
        return NextResponse.json({ error: "File not found." }, { status: 404 });
      }
      fileName = found.file.name;
    }
    const q = await askQuestion({
      linkId: data.link.id,
      startupId: data.startup.id,
      asker: data.link.recipientLabel,
      question: parsed.data.question,
      fileId,
      fileName,
    });
    if (!q) return NextResponse.json({ error: "This link has reached its question limit. Contact the company directly." }, { status: 429 });
    await appendAuditEntry({
      startupId: data.startup.id,
      startupSlug: data.startup.slug,
      actor: `share-link:${data.link.recipientLabel}`,
      action: "dataroom.question_asked",
      resourceType: "dataroom_question",
      resourceId: q.id,
      summary: `${data.link.recipientLabel} asked a question in the data room`,
      metadata: { linkId: data.link.id, fileId },
      silentRealtime: true,
    }).catch(() => {});
    const { linkId: _l, ...out } = q;
    return NextResponse.json({ question: out }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Could not send the question." }, { status: 500 });
  }
}
