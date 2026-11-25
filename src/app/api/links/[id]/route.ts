import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { linkState } from "@/lib/queries";
import { patchLinkSchema } from "@/lib/validation";

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const body = await req.json();
    const parsed = patchLinkSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten().fieldErrors },
        { status: 400 },
      );
    }

    const db = await getDb();
    const [existing] = await db.select().from(schema.shareLinks).where(eq(schema.shareLinks.id, id)).limit(1);
    if (!existing) return NextResponse.json({ error: "Share link not found" }, { status: 404 });

    if (parsed.data.action === "revoke") {
      const [updated] = await db
        .update(schema.shareLinks)
        .set({ revokedAt: new Date() })
        .where(eq(schema.shareLinks.id, id))
        .returning();
      return NextResponse.json({ link: { ...updated!, state: linkState(updated!) } });
    }

    const newExpiry = new Date(Date.now() + parsed.data.extendDays * 86_400_000);
    const [updated] = await db
      .update(schema.shareLinks)
      .set({ expiresAt: newExpiry, revokedAt: null })
      .where(eq(schema.shareLinks.id, id))
      .returning();
    return NextResponse.json({ link: { ...updated!, state: linkState(updated!) } });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update share link" },
      { status: 500 },
    );
  }
}

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const db = await getDb();
    const [deleted] = await db.delete(schema.shareLinks).where(eq(schema.shareLinks.id, id)).returning();
    if (!deleted) return NextResponse.json({ error: "Share link not found" }, { status: 404 });
    return NextResponse.json({ deletedId: deleted.id });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to delete share link" },
      { status: 500 },
    );
  }
}
