import { NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/lib/access/guard";
import { readJson, serverError } from "@/lib/access/http";
import { CLOSING_ITEMS } from "@/lib/reports/closing";
import { createRound, deleteRound, getSchedule, listRounds, setSchedule, updateRound } from "@/lib/reports/store";
import { appendAuditEntry } from "@/lib/security/audit-chain";
import { readTrail, recordAudit, recordAuditStrict } from "@/lib/audit/trail";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { prepareShareholdingExport } from "@/lib/reports/shareholding-export";

export const dynamic = "force-dynamic";

const ITEM_IDS = new Set(CLOSING_ITEMS.map((i) => i.id));

const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("createRound"), name: z.string().trim().min(1).max(80), foreignInvestor: z.boolean().default(false) }),
  z.object({ action: z.literal("deleteRound"), roundId: z.string().uuid() }),
  z.object({
    action: z.literal("setItem"),
    roundId: z.string().uuid(),
    itemId: z.string().refine((v) => ITEM_IDS.has(v), "Unknown checklist item"),
    done: z.boolean(),
    fileId: z.string().uuid().nullable().optional(),
  }),
  z.object({ action: z.literal("setForeign"), roundId: z.string().uuid(), foreignInvestor: z.boolean() }),
  z.object({ action: z.literal("schedule"), enabled: z.boolean() }),
  /** One-click shareholding pattern: logs the export, returns what the PDF prints. */
  z.object({ action: z.literal("exportShareholding") }),
  /** After the browser built the PDF: its SHA-256, so a copy can later be matched to this export. */
  z.object({ action: z.literal("exportShareholdingHash"), exportRef: z.string().regex(/^SHP-\d{8}-[0-9A-F]{8}$/), sha256: z.string().regex(/^[0-9a-f]{64}$/) }),
]);

const READ_ACTIONS = new Set(["schedule", "exportShareholding", "exportShareholdingHash"]);

/** Round closing checklists for this company, and whether the signed-in person gets the monthly report. */
export async function GET(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await ctx.params;
    const g = await requirePermission(req, "captable:read", { startupSlug: slug }, { skipPlanCheck: true });
    if (!g.ok) return g.response;
    const startup = g.ctx.startup!;
    const [rounds, schedule] = await Promise.all([listRounds(startup.id), getSchedule(startup.id, g.ctx.userId)]);
    return NextResponse.json({ rounds, schedule, canEdit: g.ctx.permissions.has("captable:write") });
  } catch (err) {
    return serverError(err, "Failed to load reports");
  }
}

export async function POST(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await ctx.params;
    const read = await readJson(req);
    if (!read.ok) return read.response;
    const parsed = actionSchema.safeParse(read.body);
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Validation failed" }, { status: 400 });
    const body = parsed.data;

    // Subscribing yourself only needs read access; checklists change company records.
    const readOnly = READ_ACTIONS.has(body.action);
    const g = await requirePermission(req, readOnly ? "captable:read" : "captable:write", { startupSlug: slug }, { skipPlanCheck: readOnly });
    if (!g.ok) return g.response;
    const startup = g.ctx.startup!;

    if (body.action === "exportShareholding") {
      const data = await prepareShareholdingExport(startup);
      // Recorded before the data leaves: if the audit write fails, there is no export.
      await recordAuditStrict(req, g.ctx, {
        action: "document.generated",
        category: "export",
        resourceType: "shareholding_pattern",
        resourceId: data.exportRef,
        summary: `Shareholding pattern as on ${data.asOfLabel} exported on letterhead`,
        document: { kind: "shareholding_pattern", title: `Shareholding pattern as on ${data.asOfLabel}`, asOf: data.asOf, format: "pdf" },
        metadata: { holders: data.holders.length, totalIssued: data.pattern.totalIssued, signatories: data.signatories.length },
      });
      return NextResponse.json({ export: data }, { headers: { "cache-control": "no-store" } });
    }
    if (body.action === "exportShareholdingHash") {
      // Only for an export of this company that this person made.
      const db = await getDb();
      const [made] = await db
        .select({ id: schema.auditLogs.id, metadata: schema.auditLogs.metadata })
        .from(schema.auditLogs)
        .where(and(eq(schema.auditLogs.resourceId, body.exportRef), eq(schema.auditLogs.startupId, startup.id), eq(schema.auditLogs.action, "document.generated")))
        .limit(1);
      if (!made || readTrail(made.metadata)?.actor.userId !== g.ctx.userId) return NextResponse.json({ error: "Export not found" }, { status: 404 });
      await recordAudit(req, g.ctx, {
        action: "document.hash_recorded",
        category: "export",
        resourceType: "shareholding_pattern",
        resourceId: body.exportRef,
        summary: `Fingerprint saved for shareholding pattern export ${body.exportRef}`,
        document: { kind: "shareholding_pattern", title: body.exportRef, format: "pdf", sha256: body.sha256 },
      });
      return NextResponse.json({ ok: true });
    }

    if (body.action === "schedule") {
      await setSchedule(startup.id, g.ctx.userId, body.enabled);
      return NextResponse.json({ schedule: await getSchedule(startup.id, g.ctx.userId) });
    }
    if (body.action === "createRound") {
      const round = await createRound(startup.id, body.name, body.foreignInvestor);
      if (!round) return NextResponse.json({ error: "This company already has 20 closing checklists. Delete an old one first." }, { status: 409 });
      await appendAuditEntry({
        startupId: startup.id,
        startupSlug: startup.slug,
        actor: g.ctx.actor,
        action: "report.round_created",
        resourceType: "closing_round",
        resourceId: round.id,
        summary: `Started a closing checklist for "${round.name}"`,
        silentRealtime: true,
      });
      return NextResponse.json({ round }, { status: 201 });
    }
    if (body.action === "deleteRound") {
      const ok = await deleteRound(startup.id, body.roundId);
      return ok ? NextResponse.json({ deletedId: body.roundId }) : NextResponse.json({ error: "Checklist not found" }, { status: 404 });
    }
    const round = await updateRound(startup.id, body.roundId, (s) =>
      body.action === "setForeign"
        ? { ...s, foreignInvestor: body.foreignInvestor }
        : {
            ...s,
            items: {
              ...s.items,
              [body.itemId]: { done: body.done, fileId: body.fileId ?? s.items[body.itemId]?.fileId ?? null, doneOn: body.done ? new Date().toISOString().slice(0, 10) : null },
            },
          },
    );
    if (!round) return NextResponse.json({ error: "Checklist not found" }, { status: 404 });
    return NextResponse.json({ round });
  } catch (err) {
    return serverError(err, "Failed to update reports");
  }
}
