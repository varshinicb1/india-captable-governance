import { NextResponse } from "next/server";
import { parseJson, serverError } from "@/lib/access/http";
import { recordAudit } from "@/lib/audit/trail";
import { dropSchema } from "@/lib/books/change";
import { dropDraft } from "@/lib/books/daily";
import { changeErrorResponse, requireBooks } from "@/lib/books/route-access";

export const dynamic = "force-dynamic";

/** Drops a saved draft, with a reason. MyCA decides whether this person may, and keeps the reason. */
export async function DELETE(req: Request, { params }: { params: Promise<{ slug: string; id: string }> }) {
  try {
    const { slug, id } = await params;
    const g = await requireBooks(req, slug);
    if (!g.ok) return g.response;
    const body = await parseJson(req, dropSchema);
    if (!body.ok) return body.response;
    const r = await dropDraft(g.who, id, body.data.reason);
    if (!r.ok) return changeErrorResponse(r);
    if (r.data.state === "dropped") {
      await recordAudit(req, g.ctx, {
        action: "books.draft_dropped",
        category: "access",
        resourceType: "books_link",
        resourceId: g.access.startupId,
        summary: `${g.ctx.name} dropped a saved draft in ${g.access.name}'s books`,
        startupId: g.access.startupId,
      });
    }
    return NextResponse.json(r.data);
  } catch (err) {
    return serverError(err, "Books draft drop");
  }
}
