import { NextResponse } from "next/server";
import { parseJson, serverError } from "@/lib/access/http";
import { changeSchema } from "@/lib/books/change";
import { previewChange } from "@/lib/books/daily";
import { changeErrorResponse, requireBooks } from "@/lib/books/route-access";

export const dynamic = "force-dynamic";

/** Step two of a change: what MyCA will post. Nothing is posted yet. */
export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await params;
    const g = await requireBooks(req, slug);
    if (!g.ok) return g.response;
    const body = await parseJson(req, changeSchema);
    if (!body.ok) return body.response;
    const r = await previewChange(g.who, body.data.page, body.data.name, body.data.args);
    return r.ok ? NextResponse.json(r.data) : changeErrorResponse(r);
  } catch (err) {
    return serverError(err, "Books preview");
  }
}
