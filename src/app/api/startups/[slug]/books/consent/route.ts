import { NextResponse } from "next/server";
import { parseJson, serverError } from "@/lib/access/http";
import { recordAudit } from "@/lib/audit/trail";
import { giveConsent } from "@/lib/books/client";
import { mycaNotice } from "@/lib/books/config";
import { booksErrorResponse, noticeMissing, requireBooks } from "@/lib/books/route-access";
import { agreeSchema } from "@/lib/books/setup";

export const dynamic = "force-dynamic";

/** One person agrees to MyCA's privacy notice, before MyCA shows them this company's books. */
export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await params;
    const g = await requireBooks(req, slug);
    if (!g.ok) return g.response;
    const body = await parseJson(req, agreeSchema);
    if (!body.ok) return body.response;
    const notice = mycaNotice();
    if (!notice) return noticeMissing();
    const r = await giveConsent(g.who, { document: notice.document, version: notice.version, adult: true });
    if (!r.ok) return booksErrorResponse(r.error);
    await recordAudit(req, g.ctx, {
      action: "books.notice_agreed",
      category: "access",
      resourceType: "books_link",
      resourceId: g.access.startupId,
      summary: `${g.ctx.name} agreed to MyCA's privacy notice for ${g.access.name}`,
      startupId: g.access.startupId,
      metadata: { noticeVersion: notice.version },
    });
    return NextResponse.json({ consent: true });
  } catch (err) {
    return serverError(err, "Privacy notice");
  }
}
