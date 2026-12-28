import { saveOnce } from "@/lib/save-once";
import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/access/guard";
import { refuseFields, readJson, serverError } from "@/lib/access/http";
import { and, eq, gte, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { transferSchema } from "@/lib/validation";
import { appendAuditEntry } from "@/lib/security/audit-chain";
import { publishGovernanceEvent } from "@/lib/realtime/bus";
import { ensureLedger, recordEvents, upsertStakeholders } from "@/lib/registers/ledger";
import { fmtNum } from "@/lib/format";

class TransferConflict extends Error {}

/**
 * Records a share transfer (SH-4). Moves the shares on the cap table and writes a paired transfer_out /
 * transfer_in in the ledger, so the register of members, the register of transfers and any FC-TRS pack
 * update together.
 */
export async function POST(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await ctx.params;
    const g = await requirePermission(req, "captable:write", { startupSlug: slug });
    if (!g.ok) return g.response;
    const startup = g.ctx.startup!;
    const read = await readJson(req);
    if (!read.ok) return read.response;
    return await saveOnce(req, g.ctx.userId, "transfer", read.body, async () => {
      const parsed = transferSchema.safeParse(read.body);
      if (!parsed.success) return refuseFields(parsed.error);
      const d = parsed.data;
      const db = await getDb();
      const [from] = await db
        .select()
        .from(schema.instruments)
        .where(and(eq(schema.instruments.id, d.fromInstrumentId), eq(schema.instruments.startupId, startup.id)))
        .limit(1);
      if (!from) return NextResponse.json({ error: "That holding isn't on this cap table" }, { status: 404 });
      if (from.kind !== "equity" && from.kind !== "ccps") {
        return NextResponse.json({ error: "Only equity shares and CCPS can be transferred here" }, { status: 400 });
      }
      if (d.toHolder.trim().toLowerCase() === from.holder.trim().toLowerCase()) {
        return NextResponse.json({ error: "Transferor and transferee are the same" }, { status: 400 });
      }
      if (d.quantity > from.shares) {
        return NextResponse.json({ error: `${from.holder} holds only ${fmtNum(from.shares)} ${from.series} shares` }, { status: 400 });
      }

      const transferId = crypto.randomUUID();
      const share = d.quantity / from.shares;
      // Liquidation preference follows the shares, so the transferee takes the matching slice of invested capital.
      const investedMoved = Math.round(from.investedInr * share * 100) / 100;
      const consideration = Math.round(d.quantity * d.pricePerShare * 100) / 100;

      await db.transaction(async (txRaw) => {
        const tx = txRaw as unknown as typeof db;
        // Debit the transferor first, atomically and only if they still hold enough. Two transfers sent at once
        // (a double click, two tabs) used to both read the same balance and each write it back, creating shares.
        const [debited] = await tx
          .update(schema.instruments)
          .set({
            shares: sql`${schema.instruments.shares} - ${d.quantity}`,
            vestedShares: sql`${schema.instruments.shares} - ${d.quantity}`,
            investedInr: sql`greatest(0, ${schema.instruments.investedInr} - ${investedMoved})`,
          })
          .where(and(eq(schema.instruments.id, from.id), gte(schema.instruments.shares, d.quantity)))
          .returning({ shares: schema.instruments.shares });
        if (!debited) throw new TransferConflict();
        await ensureLedger(tx, startup);

        const [existingTo] = await tx
          .select()
          .from(schema.instruments)
          .where(
            and(
              eq(schema.instruments.startupId, startup.id),
              eq(schema.instruments.holder, d.toHolder),
              eq(schema.instruments.kind, from.kind),
              eq(schema.instruments.series, from.series),
            ),
          )
          .limit(1);

        let toId: string;
        if (existingTo) {
          toId = existingTo.id;
          await tx
            .update(schema.instruments)
            .set({
              shares: sql`${schema.instruments.shares} + ${d.quantity}`,
              vestedShares: sql`${schema.instruments.shares} + ${d.quantity}`,
              investedInr: sql`${schema.instruments.investedInr} + ${investedMoved}`,
            })
            .where(eq(schema.instruments.id, existingTo.id));
        } else {
          toId = crypto.randomUUID();
          await tx.insert(schema.instruments).values({
            id: toId,
            startupId: startup.id,
            holder: d.toHolder,
            holderType: d.toHolderType,
            kind: from.kind,
            series: from.series,
            shares: d.quantity,
            vestedShares: d.quantity,
            investedInr: investedMoved,
            conversionRatio: from.conversionRatio,
            liqMultiple: from.liqMultiple,
            participating: from.participating,
            participationCapMultiple: from.participationCapMultiple,
            seniority: from.seniority,
            issueDate: d.date,
          });
        }

        const base = {
          startupId: startup.id,
          eventDate: d.date,
          kind: from.kind,
          series: from.series,
          quantity: d.quantity,
          pricePerUnit: d.pricePerShare,
          amountInr: consideration,
          source: "transfer",
          batchId: transferId,
        };
        await recordEvents(tx, [
          { ...base, id: crypto.randomUUID(), instrumentId: from.id, eventType: "transfer_out", holder: from.holder, counterparty: d.toHolder },
          { ...base, id: crypto.randomUUID(), instrumentId: toId, eventType: "transfer_in", holder: d.toHolder, counterparty: from.holder },
        ]);

        if (debited.shares <= 0) {
          await tx.delete(schema.instruments).where(eq(schema.instruments.id, from.id));
        }

        await upsertStakeholders(tx, startup.id, [
          {
            name: d.toHolder,
            holderType: d.toHolderType,
            residentStatus: d.toResidentStatus,
            pan: d.toPan,
            address: d.toAddress,
          },
        ]);
      });

      const actor = g.ctx.actor;
      await appendAuditEntry({
        startupId: startup.id,
        startupSlug: startup.slug,
        actor,
        action: "shares.transferred",
        resourceType: "transfer",
        resourceId: transferId,
        summary: `Recorded transfer of ${fmtNum(d.quantity)} ${from.series} from ${from.holder} to ${d.toHolder} on ${d.date}`,
        metadata: { quantity: d.quantity, series: from.series, pricePerShare: d.pricePerShare, date: d.date },
        silentRealtime: true,
      });
      publishGovernanceEvent({
        type: "register.updated",
        startupSlug: startup.slug,
        summary: `${fmtNum(d.quantity)} ${from.series} transferred to ${d.toHolder}`,
        actor,
      });
      return NextResponse.json({ transferId }, { status: 201 });
    });
  } catch (err) {
    if (err instanceof TransferConflict || (err as { cause?: unknown })?.cause instanceof TransferConflict) {
      return NextResponse.json(
        { error: "The holding changed while this transfer was being saved. Reload and check the cap table before trying again." },
        { status: 409 },
      );
    }
    return serverError(err, "Transfer failed");
  }
}
