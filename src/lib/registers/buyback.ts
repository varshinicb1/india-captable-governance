import crypto from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { StartupRow } from "@/lib/queries";
import { ensureLedger, recordEvents } from "./ledger";
import type { G2Data } from "./g2-schema";

/**
 * Records a completed buyback (s.68) on the cap table: each seller's shares go down, a "reduction" event is
 * written to the ledger (so the register of members and SH-10 agree), and the buyback record is stamped with
 * the extinguishment date and the lines. All in one transaction; nothing changes if any line is invalid.
 */
export async function executeBuyback(
  startup: StartupRow,
  buybackId: string,
  lines: Array<{ instrumentId: string; quantity: number }>,
  date: string,
): Promise<{ ok: true; cancelled: number } | { ok: false; error: string; status: number }> {
  if (!/^g2_[0-9a-f]{12}$/.test(buybackId)) return { ok: false, error: "Unknown buyback", status: 404 };
  const clean = lines.filter((l) => l.quantity > 0);
  if (clean.length === 0) return { ok: false, error: "Enter the shares bought back from at least one holder", status: 400 };
  const db = await getDb();
  return db.transaction(async (txRaw) => {
    const tx = txRaw as unknown as typeof db;
    const res = await tx.execute(sql`SELECT "data" FROM "g2_records" WHERE "id" = ${buybackId} AND "startup_id" = ${startup.id} AND "kind" = 'buyback' AND "deleted_at" IS NULL FOR UPDATE`);
    const row = (Array.isArray(res) ? res : (res as { rows?: unknown[] }).rows ?? [])[0] as { data: unknown } | undefined;
    if (!row) return { ok: false as const, error: "Buyback not found", status: 404 };
    const data = (typeof row.data === "string" ? JSON.parse(row.data) : row.data) as G2Data<"buyback">;
    if (data.lines?.length) return { ok: false as const, error: "This buyback is already on the cap table", status: 409 };

    const ids = [...new Set(clean.map((l) => l.instrumentId))];
    const instruments = await tx
      .select()
      .from(schema.instruments)
      .where(and(eq(schema.instruments.startupId, startup.id), inArray(schema.instruments.id, ids)))
      .for("update");
    const byId = new Map(instruments.map((i) => [i.id, i]));
    const total = clean.reduce((s, l) => s + l.quantity, 0);
    if (Math.abs(total - data.shares) > 1e-9) return { ok: false as const, error: `Lines add up to ${total}, but the buyback is for ${data.shares} shares`, status: 400 };
    for (const l of clean) {
      const i = byId.get(l.instrumentId);
      if (!i) return { ok: false as const, error: "A holding isn't on this cap table", status: 404 };
      if (i.kind !== "equity" && i.kind !== "ccps") return { ok: false as const, error: "Only shares can be bought back here", status: 400 };
      if (l.quantity > i.shares) return { ok: false as const, error: `${i.holder} holds only ${i.shares} ${i.series} shares`, status: 400 };
    }

    await ensureLedger(tx, startup);
    const batchId = crypto.randomUUID();
    const out: NonNullable<G2Data<"buyback">["lines"]> = [];
    for (const l of clean) {
      const i = byId.get(l.instrumentId)!;
      const remaining = i.shares - l.quantity;
      const investedOut = i.shares > 0 ? Math.round(((i.investedInr * l.quantity) / i.shares) * 100) / 100 : 0;
      await recordEvents(tx, [
        {
          id: crypto.randomUUID(),
          startupId: startup.id,
          instrumentId: remaining > 0 ? i.id : null,
          eventType: "reduction",
          eventDate: date,
          kind: i.kind,
          series: i.series,
          holder: i.holder,
          quantity: l.quantity,
          pricePerUnit: data.pricePerShareInr,
          amountInr: Math.round(l.quantity * data.pricePerShareInr * 100) / 100,
          source: "buyback",
          batchId,
          notes: "Bought back and extinguished under s.68 (register SH-10)",
        },
      ]);
      if (remaining > 0) {
        await tx
          .update(schema.instruments)
          .set({ shares: remaining, vestedShares: Math.min(i.vestedShares, remaining), investedInr: Math.max(0, i.investedInr - investedOut) })
          .where(eq(schema.instruments.id, i.id));
      } else {
        await tx.delete(schema.instruments).where(eq(schema.instruments.id, i.id));
      }
      i.shares = remaining;
      out.push({ holder: i.holder, series: i.series, kind: i.kind, quantity: l.quantity });
    }
    const patch = { extinguishedOn: data.extinguishedOn ?? date, lines: out };
    await tx.execute(sql`UPDATE "g2_records" SET "data" = "data" || ${JSON.stringify(patch)}::jsonb, "updated_at" = now() WHERE "id" = ${buybackId} AND "startup_id" = ${startup.id}`);
    return { ok: true as const, cancelled: total };
  });
}
