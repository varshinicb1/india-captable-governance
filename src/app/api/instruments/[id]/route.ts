import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { instrumentPatchSchema } from "@/lib/validation";
import { decryptOptionalField, encryptOptionalField } from "@/lib/security/crypto";
import { appendAuditEntry } from "@/lib/security/audit-chain";
import { getActiveSessionFromRequest } from "@/lib/security/auth";
import { publishGovernanceEvent } from "@/lib/realtime/bus";
import { cancellationEvent, editEvents, ensureLedger, recordEvents } from "@/lib/registers/ledger";

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const body = await req.json();
    const parsed = instrumentPatchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten().fieldErrors },
        { status: 400 },
      );
    }

    const db = await getDb();
    const [existing] = await db.select().from(schema.instruments).where(eq(schema.instruments.id, id)).limit(1);
    if (!existing) return NextResponse.json({ error: "Instrument not found" }, { status: 404 });
    const [startup] = await db.select().from(schema.startups).where(eq(schema.startups.id, existing.startupId)).limit(1);
    // Older rows get their opening balance before the edit, so the ledger shows the change itself.
    if (startup) await ensureLedger(db, startup);

    const nextShares = parsed.data.shares ?? existing.shares;
    const nextKind = parsed.data.kind ?? existing.kind;
    const nextVestedRaw = parsed.data.vestedShares ?? existing.vestedShares;
    const nextVested =
      nextKind === "esop_grant" || nextKind === "phantom"
        ? Math.min(nextShares, Math.max(0, nextVestedRaw))
        : nextKind === "esop_pool"
          ? 0
          : nextShares;

    const nextNotes =
      parsed.data.notes !== undefined
        ? encryptOptionalField(parsed.data.notes, existing.startupId, existing.id)
        : existing.notes;

    const [updated] = await db
      .update(schema.instruments)
      .set({ ...parsed.data, vestedShares: nextVested, notes: nextNotes })
      .where(eq(schema.instruments.id, id))
      .returning();
    await recordEvents(db, editEvents(existing, updated!));

    const session = await getActiveSessionFromRequest(req);
    const actor = session ? `${session.name} (${session.role})` : "demo-workspace";

    await appendAuditEntry({
      startupId: existing.startupId,
      actor,
      action: "instrument.updated",
      resourceType: "instrument",
      resourceId: existing.id,
      summary: `Updated ${updated!.kind.toUpperCase()} (${updated!.series}) for ${updated!.holder}`,
      metadata: { shares: updated!.shares, investedInr: updated!.investedInr },
      silentRealtime: true,
    });
    publishGovernanceEvent({
      type: "instrument.updated",
      summary: `Updated ${updated!.series} (${updated!.holder})`,
      actor,
    });

    return NextResponse.json({
      instrument: { ...updated!, notes: decryptOptionalField(updated!.notes, updated!.startupId, updated!.id) },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update instrument" },
      { status: 500 },
    );
  }
}

export async function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const db = await getDb();
    const [existing] = await db.select().from(schema.instruments).where(eq(schema.instruments.id, id)).limit(1);
    if (!existing) return NextResponse.json({ error: "Instrument not found" }, { status: 404 });
    const [startup] = await db.select().from(schema.startups).where(eq(schema.startups.id, existing.startupId)).limit(1);
    if (startup) await ensureLedger(db, startup);
    const [deleted] = await db.delete(schema.instruments).where(eq(schema.instruments.id, id)).returning();
    if (!deleted) return NextResponse.json({ error: "Instrument not found" }, { status: 404 });
    await recordEvents(db, [cancellationEvent(deleted)]);

    const session = await getActiveSessionFromRequest(req);
    const actor = session ? `${session.name} (${session.role})` : "demo-workspace";

    await appendAuditEntry({
      startupId: deleted.startupId,
      actor,
      action: "instrument.deleted",
      resourceType: "instrument",
      resourceId: deleted.id,
      summary: `Removed ${deleted.kind.toUpperCase()} (${deleted.series}) for ${deleted.holder}`,
      metadata: { kind: deleted.kind, series: deleted.series },
      silentRealtime: true,
    });
    publishGovernanceEvent({
      type: "instrument.deleted",
      summary: `Removed ${deleted.series} (${deleted.holder})`,
      actor,
    });

    return NextResponse.json({ deletedId: deleted.id });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to delete instrument" },
      { status: 500 },
    );
  }
}
