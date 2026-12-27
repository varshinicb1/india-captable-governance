import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/access/guard";
import { serverError } from "@/lib/access/http";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { patchDraftSchema } from "@/lib/validation";
import { DISCLAIMER } from "@/lib/drafts";
import { decryptOptionalField, encryptOptionalField } from "@/lib/security/crypto";
import { appendAuditEntry } from "@/lib/security/audit-chain";
import { publishGovernanceEvent } from "@/lib/realtime/bus";

const reviewedLocked = () =>
  NextResponse.json({ error: "This draft was reviewed. Move it back to draft to change it; it will need a new review.", code: "draft_reviewed" }, { status: 409 });

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const body = await req.json();
    const parsed = patchDraftSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten().fieldErrors },
        { status: 400 },
      );
    }

    const db = await getDb();
    const [existing] = await db.select().from(schema.drafts).where(eq(schema.drafts.id, id)).limit(1);
    if (!existing) return NextResponse.json({ error: "Draft not found" }, { status: 404 });

    const g = await requirePermission(req, parsed.data.status === "reviewed_by_human" ? "drafts:review" : "drafts:write", { startupId: existing.startupId });
    if (!g.ok) return g.response;

    // A reviewed draft carries a professional's name. Without review rights it can only be reopened, which
    // takes that name off; it can't be changed while it still says "reviewed".
    const reopened = existing.status === "reviewed_by_human" && parsed.data.status !== undefined && parsed.data.status !== "reviewed_by_human";
    if (existing.status === "reviewed_by_human" && !reopened && !g.ctx.permissions.has("drafts:review")) return reviewedLocked();

    const nextStatus = parsed.data.status ?? existing.status;
    if (nextStatus === "reviewed_by_human") {
      const rev = (parsed.data.reviewer ?? existing.reviewer ?? "").trim();
      if (!rev) {
        return NextResponse.json(
          { error: "A qualified CA/CS/legal reviewer name is required to mark a draft as reviewed." },
          { status: 400 },
        );
      }
    }

    let nextBody = parsed.data.body ?? existing.body;
    if (parsed.data.body && !parsed.data.body.includes("DRAFT FOR QUALIFIED HUMAN REVIEW")) {
      nextBody = `${DISCLAIMER}\n\n${parsed.data.body}`;
    }

    // Envelope-encrypt reviewNotes with AAD bound to startupId|draftId
    const nextReviewNotes =
      parsed.data.reviewNotes !== undefined
        ? encryptOptionalField(parsed.data.reviewNotes, existing.startupId, existing.id)
        : existing.reviewNotes;

    const [updated] = await db
      .update(schema.drafts)
      .set({
        status: nextStatus,
        reviewer: reopened ? null : parsed.data.reviewer !== undefined ? parsed.data.reviewer : existing.reviewer,
        reviewNotes: nextReviewNotes,
        title: parsed.data.title ?? existing.title,
        body: nextBody,
        reviewedAt: reopened ? null : parsed.data.status === "reviewed_by_human" ? new Date() : existing.reviewedAt,
      })
      .where(eq(schema.drafts.id, id))
      .returning();

    const actor = g.ctx.actor;

    await appendAuditEntry({
      startupId: existing.startupId,
      actor,
      action: nextStatus === "reviewed_by_human" ? "draft.human_reviewed" : "draft.updated",
      resourceType: "draft",
      resourceId: existing.id,
      summary: `Draft "${updated!.title}" moved to status "${nextStatus}"${updated!.reviewer ? ` by ${updated!.reviewer}` : ""}`,
      metadata: { status: nextStatus, reviewerPresent: Boolean(updated!.reviewer), reviewNotesEncrypted: Boolean(nextReviewNotes) },
      silentRealtime: true,
    });
    // Strictly never publish decrypted reviewNotes over SSE
    publishGovernanceEvent({
      type: "draft.updated",
      summary: `Draft "${updated!.title}" status → ${nextStatus}`,
      actor,
    });

    return NextResponse.json({
      draft: {
        ...updated!,
        reviewNotes: decryptOptionalField(updated!.reviewNotes, updated!.startupId, updated!.id),
      },
    });
  } catch (err) {
    return serverError(err, "Failed to update draft");
  }
}

export async function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const db = await getDb();
    const [target] = await db.select().from(schema.drafts).where(eq(schema.drafts.id, id)).limit(1);
    if (!target) return NextResponse.json({ error: "Draft not found" }, { status: 404 });
    const g = await requirePermission(req, "drafts:write", { startupId: target.startupId });
    if (!g.ok) return g.response;
    if (target.status === "reviewed_by_human" && !g.ctx.permissions.has("drafts:review")) return reviewedLocked();
    const [deleted] = await db.delete(schema.drafts).where(eq(schema.drafts.id, id)).returning();
    if (!deleted) return NextResponse.json({ error: "Draft not found" }, { status: 404 });

    const actor = g.ctx.actor;
    await appendAuditEntry({
      startupId: deleted.startupId,
      actor,
      action: "draft.deleted",
      resourceType: "draft",
      resourceId: deleted.id,
      summary: `Deleted secretarial draft "${deleted.title}"`,
      metadata: { type: deleted.type },
      silentRealtime: true,
    });
    publishGovernanceEvent({ type: "draft.deleted", summary: `Deleted draft "${deleted.title}"`, actor });

    return NextResponse.json({ deletedId: deleted.id });
  } catch (err) {
    return serverError(err, "Failed to delete draft");
  }
}
