import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { requirePermission } from "@/lib/access/guard";
import { serverError } from "@/lib/access/http";
import { companyGrantStatus } from "@/lib/portal/store";

/** For company admins: which option grants are accepted, waiting, or accepted on old terms. */
export async function GET(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await ctx.params;
    const g = await requirePermission(req, "captable:write", { startupSlug: slug }, { skipPlanCheck: true });
    if (!g.ok) return g.response;
    const startup = g.ctx.startup!;
    const db = await getDb();
    const members = await db
      .select({ holderName: schema.companyMemberships.holderName })
      .from(schema.companyMemberships)
      .where(eq(schema.companyMemberships.startupId, startup.id));
    const grants = await companyGrantStatus(
      startup,
      members.flatMap((m) => (m.holderName ? [m.holderName] : [])),
    );
    return NextResponse.json({ grants }, { headers: { "cache-control": "no-store" } });
  } catch (err) {
    return serverError(err, "List grant acceptances");
  }
}
