import { NextResponse } from "next/server";
import { z } from "zod";
import { serverError } from "@/lib/access/http";
import { recordAudit } from "@/lib/audit/trail";
import { DOWNLOADS, fetchDownload } from "@/lib/books/downloads";
import { booksErrorResponse, requireBooks } from "@/lib/books/route-access";

export const dynamic = "force-dynamic";

const day = z.iso.date();
const querySchema = z.object({ file: z.enum(DOWNLOADS), from: day.optional(), to: day.optional(), for: z.string().max(60).optional() });

/** One of MyCA's own files, passed on as it came. */
export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await params;
    const g = await requireBooks(req, slug);
    if (!g.ok) return g.response;
    const q = querySchema.safeParse(Object.fromEntries(new URL(req.url).searchParams));
    if (!q.success) return NextResponse.json({ error: "That file can't be downloaded. Check the dates and try again." }, { status: 400 });
    const r = await fetchDownload(g.who, q.data);
    if (!r.ok) return booksErrorResponse(r);
    await recordAudit(req, g.ctx, {
      action: "books.file_downloaded",
      category: "export",
      resourceType: "books_link",
      resourceId: g.access.startupId,
      summary: `${g.ctx.name} downloaded a file from ${g.access.name}'s books`,
      startupId: g.access.startupId,
      metadata: { file: q.data.file },
    });
    return new Response(r.data.body, {
      headers: {
        "content-type": r.data.type,
        "content-disposition": `attachment; filename="${r.data.name}"`,
        "x-content-type-options": "nosniff",
        "cache-control": "no-store",
      },
    });
  } catch (err) {
    return serverError(err, "Books download");
  }
}
