import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/access/guard";
import { parseJson, serverError } from "@/lib/access/http";
import { appendAuditEntry } from "@/lib/security/audit-chain";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { notifyUsers } from "@/lib/portal/requests";
import { archiveUpdate, createUpdate, listUpdates, updateInputSchema } from "@/lib/portal/updates";

const noStore = { "cache-control": "no-store" };

/** Investor updates for one company. Read: anyone who may see the cap table (investors, admins). Write: cap-table editors. */
export async function GET(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await ctx.params;
    const g = await requirePermission(req, "company:read", { startupSlug: slug });
    if (!g.ok) return g.response;
    // Investors read updates without the full cap table (they don't hold captable:read); employees don't.
    if (!g.ctx.permissions.has("captable:read") && g.ctx.companyRole !== "investor") {
      return NextResponse.json({ error: "Your role doesn't allow this action for this company." }, { status: 403 });
    }
    return NextResponse.json({ updates: await listUpdates(g.ctx.startup!.id) }, { headers: noStore });
  } catch (err) {
    return serverError(err, "List investor updates");
  }
}

export async function POST(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await ctx.params;
    const g = await requirePermission(req, "captable:write", { startupSlug: slug });
    if (!g.ok) return g.response;
    const parsed = await parseJson(req, updateInputSchema);
    if (!parsed.ok) return parsed.response;
    const startup = g.ctx.startup!;
    const update = await createUpdate(startup.id, parsed.data, g.ctx.name);
    await appendAuditEntry({
      startupId: startup.id,
      startupSlug: startup.slug,
      actor: g.ctx.actor,
      action: "investor_update.published",
      resourceType: "investor_update",
      resourceId: update.id,
      summary: `Investor update published: ${update.title}`,
    });
    const db = await getDb();
    const investors = await db
      .select({ userId: schema.companyMemberships.userId })
      .from(schema.companyMemberships)
      .where(and(eq(schema.companyMemberships.startupId, startup.id), eq(schema.companyMemberships.role, "investor")));
    await notifyUsers(
      investors.map((i) => i.userId),
      { kind: "investor_update", dedupeKey: `investor_update:${update.id}`, title: `${startup.name}: ${update.title}`, body: update.period, url: "/investor", severity: "info" },
    );
    return NextResponse.json({ update }, { status: 201, headers: noStore });
  } catch (err) {
    return serverError(err, "Publish investor update");
  }
}

export async function DELETE(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await ctx.params;
    const g = await requirePermission(req, "captable:write", { startupSlug: slug });
    if (!g.ok) return g.response;
    const id = new URL(req.url).searchParams.get("id") ?? "";
    if (!(await archiveUpdate(g.ctx.startup!.id, id))) return NextResponse.json({ error: "Update not found." }, { status: 404 });
    return NextResponse.json({ ok: true }, { headers: noStore });
  } catch (err) {
    return serverError(err, "Remove investor update");
  }
}
