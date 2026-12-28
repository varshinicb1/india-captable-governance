import { NextResponse } from "next/server";
import { listAccessibleStartupIds } from "@/lib/access/accounts";
import { requireDataSession } from "@/lib/access/guard";
import { serverError } from "@/lib/access/http";
import { listBooksAccess, passPerson } from "@/lib/books/access";
import { fetchNeedsCounts } from "@/lib/books/client";

export const dynamic = "force-dynamic";

/**
 * The firm's clients whose books this person may open, with how much waits in each. Apart from /api/firm, so the
 * firm's own page never waits for MyCA. `needsYou` is null while MyCA sends no counts, and the screen then shows none.
 */
export async function GET(req: Request) {
  try {
    const g = await requireDataSession(req);
    if (!g.ok) return g.response;
    const { user, blockedFirms } = g.ctx;
    const linked = (await listBooksAccess(user.id, [...(await listAccessibleStartupIds(user.id, "company:read", blockedFirms))])).filter((a) => a.linked);
    const counts = linked.length > 0 ? await fetchNeedsCounts(passPerson(g.ctx), linked.map((a) => ({ id: a.startupId, role: a.role }))) : new Map();
    return NextResponse.json({ clients: linked.map((a) => ({ startupId: a.startupId, slug: a.slug, needsYou: counts.get(a.startupId) ?? null })) }, { headers: { "cache-control": "no-store" } });
  } catch (err) {
    return serverError(err, "Firm books");
  }
}
