import { saveOnce } from "@/lib/save-once";
import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/access/guard";
import { refuseFields, readJson, serverError } from "@/lib/access/http";
import { appendAuditEntry } from "@/lib/security/audit-chain";
import { archiveCapitalEntry, capitalEntrySchema, createCapitalEntry, listCapitalEntries } from "@/lib/capital/store";

const KIND_LABEL: Record<string, string> = {
  receipt: "money received",
  valuation: "valuation report",
  exercise: "ESOP exercise",
  dividend: "dividend",
  vesting: "vesting schedule",
};

export async function GET(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await ctx.params;
    const g = await requirePermission(req, "captable:read", { startupSlug: slug });
    if (!g.ok) return g.response;
    return NextResponse.json({ entries: await listCapitalEntries(g.ctx.startup!.id) });
  } catch (err) {
    return serverError(err, "Failed to load capital records");
  }
}

export async function POST(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await ctx.params;
    const g = await requirePermission(req, "captable:write", { startupSlug: slug });
    if (!g.ok) return g.response;
    const read = await readJson(req);
    if (!read.ok) return read.response;
    return await saveOnce(req, g.ctx.userId, "capital entry", read.body, async () => {
      const parsed = capitalEntrySchema.safeParse(read.body);
      if (!parsed.success) return refuseFields(parsed.error);
      const startup = g.ctx.startup!;
      const entry = await createCapitalEntry(startup.id, parsed.data, g.ctx.actor);
      await appendAuditEntry({
        startupId: startup.id,
        startupSlug: startup.slug,
        actor: g.ctx.actor,
        action: `capital.${parsed.data.kind}.recorded`,
        resourceType: "capital_entry",
        resourceId: entry.id,
        summary: `Recorded ${KIND_LABEL[parsed.data.kind]} dated ${parsed.data.entryDate}`,
        metadata: { kind: parsed.data.kind },
        silentRealtime: true,
      });
      return NextResponse.json({ entry }, { status: 201 });
    });
  } catch (err) {
    return serverError(err, "Failed to save the record");
  }
}

export async function DELETE(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await ctx.params;
    const g = await requirePermission(req, "captable:write", { startupSlug: slug });
    if (!g.ok) return g.response;
    const id = new URL(req.url).searchParams.get("id") ?? "";
    if (!/^cap_[0-9a-f]{12}$/.test(id)) return NextResponse.json({ error: "Unknown record" }, { status: 400 });
    const startup = g.ctx.startup!;
    const ok = await archiveCapitalEntry(startup.id, id);
    if (!ok) return NextResponse.json({ error: "Record not found" }, { status: 404 });
    await appendAuditEntry({
      startupId: startup.id,
      startupSlug: startup.slug,
      actor: g.ctx.actor,
      action: "capital.entry.archived",
      resourceType: "capital_entry",
      resourceId: id,
      summary: "Archived a capital record (kept for the audit trail)",
      silentRealtime: true,
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return serverError(err, "Failed to archive the record");
  }
}
