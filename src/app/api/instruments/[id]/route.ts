import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { instrumentPatchSchema } from "@/lib/validation";

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const body = await req.json();
    const parsed = instrumentPatchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten().fieldErrors },
        { status: 400 },
      );
    }

    const db = await getDb();
    const [existing] = await db.select().from(schema.instruments).where(eq(schema.instruments.id, id)).limit(1);
    if (!existing) return NextResponse.json({ error: "Instrument not found" }, { status: 404 });

    const nextShares = parsed.data.shares ?? existing.shares;
    const nextKind = parsed.data.kind ?? existing.kind;
    const nextVestedRaw = parsed.data.vestedShares ?? existing.vestedShares;
    const nextVested =
      nextKind === "esop_grant" || nextKind === "phantom"
        ? Math.min(nextShares, Math.max(0, nextVestedRaw))
        : nextKind === "esop_pool"
          ? 0
          : nextShares;

    const [updated] = await db
      .update(schema.instruments)
      .set({ ...parsed.data, vestedShares: nextVested })
      .where(eq(schema.instruments.id, id))
      .returning();

    return NextResponse.json({ instrument: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update instrument" },
      { status: 500 },
    );
  }
}

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const db = await getDb();
    const [deleted] = await db.delete(schema.instruments).where(eq(schema.instruments.id, id)).returning();
    if (!deleted) return NextResponse.json({ error: "Instrument not found" }, { status: 404 });
    return NextResponse.json({ deletedId: deleted.id });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to delete instrument" },
      { status: 500 },
    );
  }
}
