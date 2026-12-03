import { NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/lib/access/guard";
import { serverError } from "@/lib/access/http";
import { CLOSING_ITEMS } from "@/lib/reports/closing";
import { createRound, deleteRound, getSchedule, listRounds, setSchedule, updateRound } from "@/lib/reports/store";
import { appendAuditEntry } from "@/lib/security/audit-chain";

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
]);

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
    const parsed = actionSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Validation failed" }, { status: 400 });
    const body = parsed.data;

    // Subscribing yourself only needs read access; checklists change company records.
    const g = await requirePermission(req, body.action === "schedule" ? "captable:read" : "captable:write", { startupSlug: slug }, { skipPlanCheck: body.action === "schedule" });
    if (!g.ok) return g.response;
    const startup = g.ctx.startup!;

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
