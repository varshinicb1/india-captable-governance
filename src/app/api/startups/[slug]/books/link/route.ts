import { NextResponse } from "next/server";
import { parseJson, serverError } from "@/lib/access/http";
import { recordAudit } from "@/lib/audit/trail";
import { giveConsent, linkBooks, unlinkBooks } from "@/lib/books/client";
import { mycaNotice } from "@/lib/books/config";
import { booksErrorResponse, noticeMissing, requireBooks } from "@/lib/books/route-access";
import { agreeSchema, refusedField, setupSchema, unfinishedReason } from "@/lib/books/setup";
import { saveBooksLink } from "@/lib/books/store";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ slug: string }> };

/** Creates this company's books in MyCA, or sends the setup answers again for books already connected. */
export async function POST(req: Request, { params }: Params) {
  try {
    const { slug } = await params;
    const g = await requireBooks(req, slug, "ops:write");
    if (!g.ok) return g.response;
    const body = await parseJson(req, setupSchema.and(agreeSchema));
    if (!body.ok) return body.response;
    const notice = mycaNotice();
    if (!notice) return noticeMissing();
    const { agree: _agree, ...answers } = body.data;
    const linked = await linkBooks(g.who, { name: g.access.name, ...answers });
    if (!linked.ok) return booksErrorResponse(linked);
    if (!(await saveBooksLink(g.access.startupId, linked.data.businessId, g.ctx.actor))) {
      return NextResponse.json({ error: "Books were switched off for this company. Ask Stakethread support to turn them on." }, { status: 409 });
    }
    // The link stands even if MyCA can't record the agreement now: the Books page then asks for the tick again.
    const consent = await giveConsent(g.who, { document: notice.document, version: notice.version, adult: true });
    await recordAudit(req, g.ctx, {
      action: g.access.linked ? "books.setup_updated" : "books.linked",
      category: "settings",
      resourceType: "books_link",
      resourceId: g.access.startupId,
      summary: g.access.linked ? `Books setup updated for ${g.access.name}` : `Books connected for ${g.access.name}`,
      startupId: g.access.startupId,
      metadata: { noticeVersion: notice.version, agreed: consent.ok, setupFinished: linked.data.setupComplete !== false },
    });
    const setupProblem = linked.data.setupComplete === false || linked.data.setupError ? unfinishedReason(linked.data.setupError) : null;
    return NextResponse.json({ linked: true, consent: consent.ok, setupProblem, details: setupProblem ? refusedField(linked.data.setupError) : undefined });
  } catch (err) {
    return serverError(err, "Connect books");
  }
}

/**
 * Disconnects the books. MyCA keeps them; only the connection goes. No screen offers this yet: adding books again
 * makes new empty ones, so it waits until MyCA can reconnect the old ones.
 */
export async function DELETE(req: Request, { params }: Params) {
  try {
    const { slug } = await params;
    const g = await requireBooks(req, slug, "ops:write");
    if (!g.ok) return g.response;
    const r = await unlinkBooks(g.who);
    if (!r.ok && r.error !== "COMPANY_NOT_LINKED") return booksErrorResponse(r);
    await saveBooksLink(g.access.startupId, null, g.ctx.actor);
    await recordAudit(req, g.ctx, {
      action: "books.unlinked",
      category: "settings",
      resourceType: "books_link",
      resourceId: g.access.startupId,
      summary: `Books disconnected for ${g.access.name}`,
      startupId: g.access.startupId,
    });
    return NextResponse.json({ linked: false });
  } catch (err) {
    return serverError(err, "Disconnect books");
  }
}
