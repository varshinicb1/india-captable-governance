import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getStartupBySlug } from "@/lib/queries";
import { importCommitSchema } from "@/lib/validation";
import { encryptOptionalField } from "@/lib/security/crypto";
import { appendAuditEntry } from "@/lib/security/audit-chain";
import { getActiveSessionFromRequest } from "@/lib/security/auth";
import { publishGovernanceEvent } from "@/lib/realtime/bus";
import { creationEvent, deleteLedgerFor, ensureLedger, recordEvents, upsertStakeholders } from "@/lib/registers/ledger";
import { gateStakeholderTotal } from "@/lib/billing/gates";

/**
 * Commits a reviewed cap table import. The browser parses and previews the file; this route re-validates every
 * row, writes instruments, the matching allotment/grant events and stakeholder profiles in one transaction, and
 * records the import on the audit chain.
 */
export async function POST(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await ctx.params;
    const startup = await getStartupBySlug(slug);
    if (!startup) return NextResponse.json({ error: "Company not found" }, { status: 404 });

    const parsed = importCommitSchema.safeParse(await req.json());
    if (!parsed.success) {
      const first = parsed.error.issues[0];
      return NextResponse.json(
        { error: first ? `${first.path.join(".") || "Import"}: ${first.message}` : "Validation failed" },
        { status: 400 },
      );
    }
    const { rows, mode, fileName, format } = parsed.data;
    const blocked = await gateStakeholderTotal(startup, rows.map((r) => r.holder), mode === "replace");
    if (blocked) return blocked;

    const session = await getActiveSessionFromRequest(req);
    const actor = session ? `${session.name} (${session.role})` : "demo-workspace";
    const batchId = crypto.randomUUID();
    const db = await getDb();

    let removed = 0;
    await db.transaction(async (txRaw) => {
      const tx = txRaw as unknown as typeof db;
      if (mode === "replace") {
        await deleteLedgerFor(tx, startup.id);
        const gone = await tx
          .delete(schema.instruments)
          .where(eq(schema.instruments.startupId, startup.id))
          .returning({ id: schema.instruments.id });
        removed = gone.length;
      } else {
        // Existing positions get their opening balances first so history stays in order.
        await ensureLedger(tx, startup);
      }

      const instrumentValues = rows.map((r) => {
        const id = crypto.randomUUID();
        const isOption = r.kind === "esop_grant" || r.kind === "phantom";
        return {
          id,
          startupId: startup.id,
          holder: r.holder,
          holderType: r.holderType,
          kind: r.kind,
          series: r.series,
          shares: r.shares,
          vestedShares: isOption ? Math.min(r.shares, r.vestedShares) : r.kind === "esop_pool" ? 0 : r.shares,
          investedInr: r.investedInr,
          conversionRatio: r.conversionRatio || 1,
          liqMultiple: 1,
          participating: false,
          participationCapMultiple: 0,
          seniority: 1,
          strikeInr: r.strikeInr,
          interestPct: r.interestPct,
          discountPct: r.discountPct,
          capInr: r.capInr,
          paidToDateInr: 0,
          accruedYears: 0,
          issueDate: r.issueDate,
          notes: encryptOptionalField(r.notes, startup.id, id),
        };
      });
      const created = [];
      for (let i = 0; i < instrumentValues.length; i += 500) {
        created.push(...(await tx.insert(schema.instruments).values(instrumentValues.slice(i, i + 500)).returning()));
      }
      await recordEvents(
        tx,
        created.map((inst) =>
          creationEvent(inst, "import", { batchId, fallbackDate: `${startup.incorporationYear}-04-01` }),
        ),
      );
      await upsertStakeholders(
        tx,
        startup.id,
        rows
          .filter((r) => r.kind !== "esop_pool")
          .map((r) => ({
            name: r.holder,
            holderType: r.holderType,
            category: r.category,
            email: r.email,
            pan: r.pan,
            address: r.address,
            nationality: r.nationality,
            residentStatus: r.residentStatus,
            folio: r.folio,
          })),
      );
      await tx.insert(schema.importBatches).values({
        id: batchId,
        startupId: startup.id,
        fileName,
        format,
        mode,
        rowsImported: created.length,
        actor,
        summary: { removed, holders: new Set(rows.map((r) => r.holder)).size },
      });
    });

    const holders = new Set(rows.map((r) => r.holder)).size;
    await appendAuditEntry({
      startupId: startup.id,
      startupSlug: startup.slug,
      actor,
      action: "captable.imported",
      resourceType: "import_batch",
      resourceId: batchId,
      summary: `Imported ${rows.length} cap table rows (${holders} stakeholders) from ${fileName} into ${startup.name}${mode === "replace" ? `, replacing ${removed} earlier rows` : ""}`,
      metadata: { fileName, format, mode, rows: rows.length, holders, removed },
      silentRealtime: true,
    });
    publishGovernanceEvent({
      type: "captable.imported",
      startupSlug: startup.slug,
      summary: `Imported ${rows.length} rows into ${startup.name}`,
      actor,
    });

    return NextResponse.json({ batchId, imported: rows.length, holders, removed }, { status: 201 });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Import failed" }, { status: 500 });
  }
}
