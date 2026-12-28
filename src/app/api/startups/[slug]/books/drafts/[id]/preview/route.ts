import { NextResponse } from "next/server";
import { serverError } from "@/lib/access/http";
import { checkDraft } from "@/lib/books/daily";
import { changeErrorResponse, requireBooks } from "@/lib/books/route-access";

export const dynamic = "force-dynamic";

/** Opens a saved draft with a preview MyCA works out on today's books. Nothing is posted. */
export async function POST(req: Request, { params }: { params: Promise<{ slug: string; id: string }> }) {
  try {
    const { slug, id } = await params;
    const g = await requireBooks(req, slug);
    if (!g.ok) return g.response;
    const r = await checkDraft(g.who, id);
    return r.ok ? NextResponse.json(r.data) : changeErrorResponse(r);
  } catch (err) {
    return serverError(err, "Books draft preview");
  }
}
