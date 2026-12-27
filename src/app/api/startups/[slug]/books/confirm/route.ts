import { NextResponse } from "next/server";
import { parseJson, serverError } from "@/lib/access/http";
import { recordAudit } from "@/lib/audit/trail";
import { confirmSchema } from "@/lib/books/change";
import { confirmChange, openSeal } from "@/lib/books/daily";
import { changeErrorResponse, requireBooks } from "@/lib/books/route-access";

export const dynamic = "force-dynamic";

/** Step three of a change: post what this person was just shown. */
export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await params;
    const g = await requireBooks(req, slug);
    if (!g.ok) return g.response;
    const body = await parseJson(req, confirmSchema);
    if (!body.ok) return body.response;
    const sealed = openSeal(g.who, body.data.seal);
    if (!sealed) return NextResponse.json({ error: "This preview can't be used any more. Go back and check the entry again." }, { status: 400 });
    const r = await confirmChange(g.who, sealed);
    if (!r.ok) {
      if (r.error !== "UNAVAILABLE") return changeErrorResponse(r);
      return NextResponse.json({ error: "We can't tell whether this was posted, because Books didn't answer. Confirm again: it can't be posted twice.", code: "UNSURE" }, { status: 502 });
    }
    // Which kind of change and who, never the details: those stay in MyCA's own change history.
    const { replayed, ...done } = r.data;
    if (done.state === "posted" && !replayed) {
      await recordAudit(req, g.ctx, {
        action: "books.change_confirmed",
        category: "access",
        resourceType: "books_link",
        resourceId: g.access.startupId,
        summary: `${g.ctx.name} confirmed a change in ${g.access.name}'s books`,
        startupId: g.access.startupId,
        metadata: { change: sealed.name },
      });
    }
    return NextResponse.json(done);
  } catch (err) {
    return serverError(err, "Books confirm");
  }
}
