import { saveOnce } from "@/lib/save-once";
import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/access/guard";
import { refuseFields, readJson, serverError } from "@/lib/access/http";
import { getDb, schema } from "@/db";
import { instrumentInputSchema } from "@/lib/validation";
import { decryptOptionalField, encryptOptionalField } from "@/lib/security/crypto";
import { appendAuditEntry } from "@/lib/security/audit-chain";
import { publishGovernanceEvent } from "@/lib/realtime/bus";
import { gateNewStakeholder } from "@/lib/billing/gates";
import { creationEvent, recordEvents, upsertStakeholders } from "@/lib/registers/ledger";

export async function POST(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await ctx.params;
    const g = await requirePermission(req, "captable:write", { startupSlug: slug });
    if (!g.ok) return g.response;
    const startup = g.ctx.startup!;

    const read = await readJson(req);
    if (!read.ok) return read.response;
    const body = read.body;
    return await saveOnce(req, g.ctx.userId, "share issue", read.body, async () => {
      const parsed = instrumentInputSchema.safeParse(body);
      if (!parsed.success) return refuseFields(parsed.error);

      const d = parsed.data;
      const blocked = await gateNewStakeholder(startup, d.holder);
      if (blocked) return blocked;
      const vestedShares =
        d.kind === "esop_grant" || d.kind === "phantom" || d.kind === "sar"
          ? Math.min(d.shares, d.vestedShares)
          : d.kind === "esop_pool"
            ? 0
            : d.shares;

      const id = crypto.randomUUID();
      const db = await getDb();
      const [created] = await db
        .insert(schema.instruments)
        .values({
          id,
          startupId: startup.id,
          holder: d.holder,
          holderType: d.holderType,
          kind: d.kind,
          series: d.series,
          shares: d.shares,
          vestedShares,
          investedInr: d.investedInr,
          conversionRatio: d.conversionRatio,
          liqMultiple: d.liqMultiple,
          participating: d.participating,
          participationCapMultiple: d.participationCapMultiple,
          seniority: d.seniority,
          strikeInr: d.strikeInr,
          interestPct: d.interestPct,
          discountPct: d.discountPct,
          capInr: d.capInr,
          paidToDateInr: d.paidToDateInr,
          accruedYears: d.accruedYears,
          issueDate: d.issueDate ?? null,
          notes: encryptOptionalField(d.notes ?? null, startup.id, id),
        })
        .returning();

      // Every cap table change lands in the securities ledger, which is what the registers are built from.
      await recordEvents(db, [creationEvent(created!, "manual", { fallbackDate: `${startup.incorporationYear}-04-01` })]);
      if (d.kind !== "esop_pool") await upsertStakeholders(db, startup.id, [{ name: d.holder, holderType: d.holderType }]);

      const actor = g.ctx.actor;

      await appendAuditEntry({
        startupId: startup.id,
        startupSlug: startup.slug,
        actor,
        action: "instrument.created",
        resourceType: "instrument",
        resourceId: id,
        summary: `Added ${d.kind.toUpperCase()} (${d.series}) for ${d.holder} on ${startup.name}`,
        metadata: { kind: d.kind, series: d.series, shares: d.shares, investedInr: d.investedInr },
        silentRealtime: true,
      });
      publishGovernanceEvent({
        type: "instrument.created",
        startupSlug: startup.slug,
        summary: `Added ${d.series} (${d.holder}) on ${startup.name}`,
        actor,
      });

      return NextResponse.json(
        { instrument: { ...created!, notes: decryptOptionalField(created!.notes, startup.id, id) } },
        { status: 201 },
      );
    });
  } catch (err) {
    return serverError(err, "Failed to create instrument");
  }
}
