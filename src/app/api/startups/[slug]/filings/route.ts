import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/access/guard";
import { readJson, serverError } from "@/lib/access/http";
import { getDb, schema } from "@/db";
import { filingStatusSchema } from "@/lib/validation";
import { appendAuditEntry } from "@/lib/security/audit-chain";
import { publishGovernanceEvent } from "@/lib/realtime/bus";
import { getCompanyFilings } from "@/lib/filings/queue";
import { gateFeature } from "@/lib/billing/gates";
import { notifyCompanyMembers } from "@/lib/notifications/sweep";

export async function GET(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await ctx.params;
    const g = await requirePermission(req, "filings:read", { startupSlug: slug });
    if (!g.ok) return g.response;
    const startup = g.ctx.startup!;
    return NextResponse.json(await getCompanyFilings(startup));
  } catch (err) {
    return serverError(err, "Failed to build filing packs");
  }
}

/** Records where a pack is in review: to prepare, prepared, or filed (with the SRN / FIRMS reference). */
export async function PUT(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await ctx.params;
    const g = await requirePermission(req, "filings:write", { startupSlug: slug });
    if (!g.ok) return g.response;
    const startup = g.ctx.startup!;
    const read = await readJson(req);
    if (!read.ok) return read.response;
    const parsed = filingStatusSchema.safeParse(read.body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Validation failed" }, { status: 400 });
    }
    const d = parsed.data;
    // FEMA reporting (RBI FIRMS forms) is a Growth feature; MCA packs are in every plan.
    if (/^(FC-|FLA|ODI|ECB|FC_)/i.test(d.form)) {
      const blocked = await gateFeature(startup.firmId, "femaWorkflows");
      if (blocked) return blocked;
    }
    const actor = g.ctx.actor;
    const db = await getDb();
    const t = schema.filingStatuses;
    const values = {
      startupId: startup.id,
      packKey: d.packKey,
      form: d.form,
      status: d.status,
      srn: d.status === "filed" ? d.srn : null,
      filedOn: d.status === "filed" ? (d.filedOn ?? new Date().toISOString().slice(0, 10)) : null,
      reviewer: g.ctx.name,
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
    if (d.status !== "to_prepare") {
      await notifyCompanyMembers({
        startupId: startup.id,
        exceptUserId: g.ctx.userId,
        perm: "filings:read",
        notification: {
          kind: "activity",
          dedupeKey: `filing:${startup.id}:${d.packKey}:${d.status}`,
          title: `${d.form} ${label}`,
          body: `${startup.name} · by ${g.ctx.name}`,
          url: `/startups/${encodeURIComponent(startup.slug)}?tab=filings`,
          severity: "info",
        },
      });
    }
    return NextResponse.json({ status: saved });
  } catch (err) {
    return serverError(err, "Failed to update filing");
  }
}
