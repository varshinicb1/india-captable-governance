import { saveOnce } from "@/lib/save-once";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { requirePermission } from "@/lib/access/guard";
import { refuseFields, readJson, serverError } from "@/lib/access/http";
import { getDb, schema } from "@/db";
import { appendAuditEntry } from "@/lib/security/audit-chain";
import { publishGovernanceEvent } from "@/lib/realtime/bus";
import { fmtNum } from "@/lib/format";
import type { Instrument, InstrumentKind } from "@/lib/domain/types";
import { applyLeaver, applyPoolTopUp, deleteScenario, equityActionSchema, listClassTerms, listScenarios, saveClassTerms, saveScenario } from "@/lib/capital/equity-store";

/**
 * Equity tools (G1), one route for all of them to keep the Worker small:
 *   GET     saved round scenarios
 *   POST    { action: "save_scenario" | "class_terms" | "leaver" | "pool_topup", ... }
 *   DELETE  ?id=scn_… removes a saved scenario
 * Writes need captable:write and are scoped to the company the guard resolved.
 */
export async function GET(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await ctx.params;
    const g = await requirePermission(req, "captable:read", { startupSlug: slug });
    if (!g.ok) return g.response;
    const id = g.ctx.startup!.id;
    const [scenarios, classTerms] = await Promise.all([listScenarios(id), listClassTerms(id)]);
    return NextResponse.json({ scenarios, classTerms });
  } catch (err) {
    return serverError(err, "Failed to load scenarios");
  }
}

export async function POST(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await ctx.params;
    const g = await requirePermission(req, "captable:write", { startupSlug: slug });
    if (!g.ok) return g.response;
    const read = await readJson(req);
    if (!read.ok) return read.response;
    return await saveOnce(req, g.ctx.userId, "equity change", read.body, async () => {
      const parsed = equityActionSchema.safeParse(read.body);
      if (!parsed.success) return refuseFields(parsed.error);
      const startup = g.ctx.startup!;
      const actor = g.ctx.actor;
      const a = parsed.data;

      if (a.action === "save_scenario") {
        const s = await saveScenario(startup.id, a.name, a.inputs, actor);
        if ("error" in s) return NextResponse.json({ error: s.error }, { status: 400 });
        await appendAuditEntry({ startupId: startup.id, startupSlug: startup.slug, actor, action: "equity.scenario.saved", resourceType: "equity_scenario", resourceId: s.id, summary: `Saved round scenario "${a.name}"`, silentRealtime: true });
        return NextResponse.json({ scenario: s }, { status: 201 });
      }

      if (a.action === "class_terms") {
        await saveClassTerms(startup.id, { ...a.terms, sweatIssuedOn: a.terms.sweatIssuedOn ?? null }, actor);
        await appendAuditEntry({ startupId: startup.id, startupSlug: startup.slug, actor, action: "equity.class_terms.saved", resourceType: "share_class", resourceId: a.terms.series, summary: `Updated terms for ${a.terms.series}`, metadata: { votesPerShare: a.terms.votesPerShare, paidUpInr: a.terms.paidUpInr, sweat: a.terms.sweat } });
        return NextResponse.json({ ok: true });
      }

      if (a.action === "leaver") {
        const r = await applyLeaver(startup, a);
        if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
        const summary = `${fmtNum(r.lapsed)} options of ${r.holder} lapsed and returned to the ${r.poolSeries} pool`;
        await appendAuditEntry({ startupId: startup.id, startupSlug: startup.slug, actor, action: "equity.leaver.applied", resourceType: "instrument", resourceId: a.instrumentId, summary, metadata: { type: a.type, lapsed: r.lapsed } });
        publishGovernanceEvent({ type: "register.updated", startupSlug: startup.slug, summary, actor });
        return NextResponse.json({ result: r });
      }

      // pool_topup
      const db = await getDb();
      const rows = await db.select().from(schema.instruments).where(eq(schema.instruments.startupId, startup.id));
      const instruments: Instrument[] = rows.map((r) => ({
        id: r.id,
        holder: r.holder,
        holderType: r.holderType as Instrument["holderType"],
        kind: r.kind as InstrumentKind,
        series: r.series,
        shares: r.shares,
        vestedShares: r.vestedShares,
        investedInr: r.investedInr,
        conversionRatio: r.conversionRatio,
        liqMultiple: r.liqMultiple,
        participating: r.participating,
        participationCapMultiple: r.participationCapMultiple,
        seniority: r.seniority,
        strikeInr: r.strikeInr,
        interestPct: r.interestPct,
        discountPct: r.discountPct,
        capInr: r.capInr,
        paidToDateInr: r.paidToDateInr,
        accruedYears: r.accruedYears,
      }));
      const r = await applyPoolTopUp(startup, a, instruments);
      if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
      const summary = `ESOP pool topped up by ${fmtNum(r.added)} options to ${a.targetPct}% of fully diluted`;
      await appendAuditEntry({ startupId: startup.id, startupSlug: startup.slug, actor, action: "equity.pool.topped_up", resourceType: "instrument", resourceId: r.series, summary, metadata: { added: r.added, targetPct: a.targetPct } });
      publishGovernanceEvent({ type: "register.updated", startupSlug: startup.slug, summary, actor });
      return NextResponse.json({ result: r });
    });
  } catch (err) {
    return serverError(err, "Failed to apply the change");
  }
}

export async function DELETE(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await ctx.params;
    const g = await requirePermission(req, "captable:write", { startupSlug: slug });
    if (!g.ok) return g.response;
    const id = new URL(req.url).searchParams.get("id") ?? "";
    if (!/^scn_[0-9a-f]{12}$/.test(id)) return NextResponse.json({ error: "Unknown scenario" }, { status: 400 });
    const startup = g.ctx.startup!;
    if (!(await deleteScenario(startup.id, id))) return NextResponse.json({ error: "Scenario not found" }, { status: 404 });
    await appendAuditEntry({ startupId: startup.id, startupSlug: startup.slug, actor: g.ctx.actor, action: "equity.scenario.deleted", resourceType: "equity_scenario", resourceId: id, summary: "Deleted a saved round scenario", silentRealtime: true });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return serverError(err, "Failed to delete the scenario");
  }
}
