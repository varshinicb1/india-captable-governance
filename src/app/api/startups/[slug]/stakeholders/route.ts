import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/access/guard";
import { readJson, serverError } from "@/lib/access/http";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { stakeholderProfileSchema } from "@/lib/validation";
import { appendAuditEntry } from "@/lib/security/audit-chain";
import { publishGovernanceEvent } from "@/lib/realtime/bus";
import { openStakeholder, sealPii } from "@/lib/registers/ledger";

/** Saves the register details (PAN, address, residency…) for one stakeholder. Explicit edits overwrite. */
export async function PUT(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await ctx.params;
    const g = await requirePermission(req, "captable:write", { startupSlug: slug });
    if (!g.ok) return g.response;
    const startup = g.ctx.startup!;
    const read = await readJson(req);
    if (!read.ok) return read.response;
    const parsed = stakeholderProfileSchema.safeParse(read.body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Validation failed" }, { status: 400 });
    }
    const d = parsed.data;
    const db = await getDb();
    const values = {
      email: d.email ?? null,
      pan: sealPii(d.pan, startup.id, d.name, "pan"),
      address: sealPii(d.address, startup.id, d.name, "address"),
      nationality: d.nationality ?? null,
      residentStatus: d.residentStatus ?? "unknown",
      fatherOrSpouseName: d.fatherOrSpouseName ?? null,
      occupation: d.occupation ?? null,
      folio: d.folio ?? null,
      ...(d.category ? { category: d.category } : {}),
      ...(d.holderType ? { holderType: d.holderType } : {}),
    };
    const t = schema.stakeholders;
    const [existing] = await db.select().from(t).where(and(eq(t.startupId, startup.id), eq(t.name, d.name))).limit(1);
    const [saved] = existing
      ? await db.update(t).set({ ...values, updatedAt: new Date() }).where(eq(t.id, existing.id)).returning()
      : await db.insert(t).values({ startupId: startup.id, name: d.name, ...values }).returning();

    const actor = g.ctx.actor;
    await appendAuditEntry({
      startupId: startup.id,
      startupSlug: startup.slug,
      actor,
      action: "stakeholder.updated",
      resourceType: "stakeholder",
      resourceId: saved!.id,
      // Never write PAN or address into the audit trail; just which fields are on file.
      summary: `Updated register details for ${d.name}`,
      metadata: { fieldsOnFile: Object.entries(values).filter(([, v]) => v && v !== "unknown").map(([k]) => k) },
      silentRealtime: true,
    });
    publishGovernanceEvent({ type: "register.updated", startupSlug: startup.slug, summary: `Register details updated for ${d.name}`, actor });
    return NextResponse.json({ stakeholder: openStakeholder(saved!) });
  } catch (err) {
    return serverError(err, "Failed to save details");
  }
}
