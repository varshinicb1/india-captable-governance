import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/access/guard";
import { serverError } from "@/lib/access/http";
import { loadHolderView } from "@/lib/portal/store";

/**
 * The signed-in person's own equity at one company: grants, vesting, value and acceptance status.
 * Holder identity comes from their company membership, never from the request.
 */
export async function GET(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await ctx.params;
    const g = await requirePermission(req, "holdings:read_own", { startupSlug: slug });
    if (!g.ok) return g.response;
    const view = await loadHolderView(g.ctx);
    return NextResponse.json({ view }, { headers: { "cache-control": "no-store" } });
  } catch (err) {
    return serverError(err, "Load equity portal");
  }
}
