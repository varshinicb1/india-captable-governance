import { NextResponse } from "next/server";
import { readJson } from "@/lib/access/http";
import { z } from "zod";
import { activeShare, UUID_RE } from "@/lib/dataroom/share-access";
import { askQuestion, deviceLabel, listQuestionsForLink, SESSION_ID_RE, touchSession } from "@/lib/dataroom/store";
import { requireSession } from "@/lib/access/guard";
import { getStartupAccess } from "@/lib/access/accounts";
import { getFile } from "@/lib/files/vault";
import { appendAuditEntry } from "@/lib/security/audit-chain";

export const dynamic = "force-dynamic";

const bodySchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("beat"), sessionId: z.string().regex(SESSION_ID_RE) }),
  z.object({
    type: z.literal("ask"),
    question: z.string().trim().min(3, "Write a question").max(2000),
    fileId: z.string().regex(UUID_RE).nullable().optional(),
  }),
]);

const gone = () => NextResponse.json({ error: "This link is no longer active." }, { status: 403 });

/** Questions asked through this link only; other recipients' questions are never returned. */
export async function GET(_req: Request, ctx: { params: Promise<{ token: string }> }) {
  try {
    const data = await activeShare((await ctx.params).token);
    if (!data) return gone();
    const questions = await listQuestionsForLink(data.link.id);
    return NextResponse.json({ questions: questions.map(({ linkId: _l, ...q }) => q) });
  } catch {
    return NextResponse.json({ error: "Could not load questions." }, { status: 500 });
  }
}

/**
 * Recipient actions on a share link:
 *  - `beat`: visit heartbeat, sent on open and every 30 seconds while visible (time capped per beat).
 *  - `ask`: a question to the company, optionally about one file.
 */
export async function POST(req: Request, ctx: { params: Promise<{ token: string }> }) {
  try {
    const data = await activeShare((await ctx.params).token);
    if (!data) return gone();
    const read = await readJson(req);
    if (!read.ok) return read.response;
    const parsed = bodySchema.safeParse(read.body);
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Bad request." }, { status: 400 });
    const body = parsed.data;

    if (body.type === "beat") {
      // The company's own team previewing a link is not a visit by the recipient.
      const me = await requireSession(req).catch(() => null);
      if (me?.ok && (await getStartupAccess(me.ctx.user.id, { startupId: data.startup.id }))) {
        return NextResponse.json({ ok: true, counted: false });
      }
      const counted = await touchSession({
        linkId: data.link.id,
        startupId: data.startup.id,
        sessionId: body.sessionId,
        device: deviceLabel(req.headers.get("user-agent")),
      });
      return NextResponse.json({ ok: true, counted });
    }

    let fileName: string | null = null;
    const fileId = body.fileId ?? null;
    if (fileId) {
      if (data.link.documentId) return NextResponse.json({ error: "This link covers one document only." }, { status: 403 });
      const found = await getFile(fileId);
      if (!found || found.file.deletedAt || found.file.startupId !== data.startup.id) {
        return NextResponse.json({ error: "File not found." }, { status: 404 });
      }
      fileName = found.file.name;
    }
    const q = await askQuestion({ linkId: data.link.id, startupId: data.startup.id, asker: data.link.recipientLabel, question: body.question, fileId, fileName });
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
    return NextResponse.json({ error: "Could not complete that." }, { status: 500 });
  }
}
