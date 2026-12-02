import { NextResponse } from "next/server";
import { getDb, schema } from "@/db";
import { getStartupBySlug } from "@/lib/queries";
import { filingStatusSchema } from "@/lib/validation";
import { appendAuditEntry } from "@/lib/security/audit-chain";
import { getActiveSessionFromRequest } from "@/lib/security/auth";
import { publishGovernanceEvent } from "@/lib/realtime/bus";
import { getCompanyFilings } from "@/lib/filings/queue";

export async function GET(_req: Request, ctx: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await ctx.params;
    const startup = await getStartupBySlug(slug);
    if (!startup) return NextResponse.json({ error: "Company not found" }, { status: 404 });
    return NextResponse.json(await getCompanyFilings(startup));
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Failed to build filing packs" }, { status: 500 });
  }
}

/** Records where a pack is in review: to prepare, prepared, or filed (with the SRN / FIRMS reference). */
export async function PUT(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await ctx.params;
    const startup = await getStartupBySlug(slug);
    if (!startup) return NextResponse.json({ error: "Company not found" }, { status: 404 });
    const parsed = filingStatusSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Validation failed" }, { status: 400 });
    }
    const d = parsed.data;
    const session = await getActiveSessionFromRequest(req);
    const actor = session ? `${session.name} (${session.role})` : "demo-workspace";
    const db = await getDb();
    const t = schema.filingStatuses;
    const values = {
      startupId: startup.id,
      packKey: d.packKey,
      form: d.form,
      status: d.status,
      srn: d.status === "filed" ? d.srn : null,
      filedOn: d.status === "filed" ? (d.filedOn ?? new Date().toISOString().slice(0, 10)) : null,
      reviewer: session?.name ?? null,
      updatedBy: actor,
      updatedAt: new Date(),
    };
    const [saved] = await db
      .insert(t)
      .values(values)
      .onConflictDoUpdate({ target: [t.startupId, t.packKey], set: values })
      .returning();

    const label = d.status === "filed" ? `filed${d.srn ? ` (SRN ${d.srn})` : ""}` : d.status === "prepared" ? "prepared for review" : "reopened";
    await appendAuditEntry({
      startupId: startup.id,
      startupSlug: startup.slug,
      actor,
      action: "filing.status_changed",
      resourceType: "filing_pack",
      resourceId: d.packKey,
      summary: `${d.form} pack ${d.packKey.split(":")[1] ?? ""} marked ${label} for ${startup.name}`,
      metadata: { form: d.form, status: d.status, srn: d.srn ?? null },
      silentRealtime: true,
    });
    publishGovernanceEvent({ type: "filing.updated", startupSlug: startup.slug, summary: `${d.form} ${label}`, actor });
    return NextResponse.json({ status: saved });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Failed to update filing" }, { status: 500 });
  }
}
