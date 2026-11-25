import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { patchDraftSchema } from "@/lib/validation";
import { DISCLAIMER } from "@/lib/drafts";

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

    // Ensure disclaimer cannot be accidentally stripped when editing body
    let nextBody = parsed.data.body ?? existing.body;
    if (parsed.data.body && !parsed.data.body.includes("DRAFT FOR QUALIFIED HUMAN REVIEW")) {
      nextBody = `${DISCLAIMER}\n\n${parsed.data.body}`;
    }

    const [updated] = await db
      .update(schema.drafts)
      .set({
        status: nextStatus,
        reviewer: parsed.data.reviewer !== undefined ? parsed.data.reviewer : existing.reviewer,
        reviewNotes: parsed.data.reviewNotes !== undefined ? parsed.data.reviewNotes : existing.reviewNotes,
        title: parsed.data.title ?? existing.title,
        body: nextBody,
        reviewedAt: nextStatus === "reviewed_by_human" ? new Date() : existing.reviewedAt,
      })
      .where(eq(schema.drafts.id, id))
      .returning();

    return NextResponse.json({ draft: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update draft" },
      { status: 500 },
    );
  }
}

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const db = await getDb();
    const [deleted] = await db.delete(schema.drafts).where(eq(schema.drafts.id, id)).returning();
    if (!deleted) return NextResponse.json({ error: "Draft not found" }, { status: 404 });
    return NextResponse.json({ deletedId: deleted.id });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to delete draft" },
      { status: 500 },
    );
  }
}
