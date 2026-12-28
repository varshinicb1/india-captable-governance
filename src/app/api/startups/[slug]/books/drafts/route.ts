import { NextResponse } from "next/server";
import { parseJson, serverError } from "@/lib/access/http";
import { draftSchema } from "@/lib/books/change";
import { saveDraft } from "@/lib/books/daily";
import { changeErrorResponse, requireBooks } from "@/lib/books/route-access";

export const dynamic = "force-dynamic";

/** "Save for later": keeps the filled-in change as a draft in MyCA. No figure in the books changes. */
export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await params;
    const g = await requireBooks(req, slug);
    if (!g.ok) return g.response;
    const body = await parseJson(req, draftSchema);
    if (!body.ok) return body.response;
    const { page, ...draft } = body.data;
    const r = await saveDraft(g.who, page, draft);
    return r.ok ? NextResponse.json({ saved: true }) : changeErrorResponse(r);
  } catch (err) {
    return serverError(err, "Books draft");
  }
}
