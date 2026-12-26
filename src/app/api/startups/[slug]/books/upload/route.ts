import { NextResponse } from "next/server";
import { parseJson, serverError } from "@/lib/access/http";
import { uploadSchema } from "@/lib/books/change";
import { uploadFile } from "@/lib/books/daily";
import { changeErrorResponse, requireBooks } from "@/lib/books/route-access";

export const dynamic = "force-dynamic";

/** Passes a text file on to MyCA and answers with its mark. The file isn't kept here. */
export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await params;
    const g = await requireBooks(req, slug);
    if (!g.ok) return g.response;
    const body = await parseJson(req, uploadSchema);
    if (!body.ok) return body.response;
    const r = await uploadFile(g.who, body.data);
    return r.ok ? NextResponse.json({ sha256: r.data.sha256 }) : changeErrorResponse(r);
  } catch (err) {
    return serverError(err, "Books upload");
  }
}
