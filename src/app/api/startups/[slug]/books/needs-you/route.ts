import { NextResponse } from "next/server";
import { serverError } from "@/lib/access/http";
import { loadNeedsYou } from "@/lib/books/needs-you";
import { requireBooks } from "@/lib/books/route-access";

export const dynamic = "force-dynamic";

/** One client's drafts, exceptions and reminders, asked for only when that client is opened. */
export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await params;
    const g = await requireBooks(req, slug);
    if (!g.ok) return g.response;
    return NextResponse.json(await loadNeedsYou(g.who, g.access.slug), { headers: { "cache-control": "no-store" } });
  } catch (err) {
    return serverError(err, "Books needs you");
  }
}
