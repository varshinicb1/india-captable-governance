import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getDb, schema } from "@/db";
import { getStartupBySlug, linkState, ROLE_META } from "@/lib/queries";
import { createLinkSchema } from "@/lib/validation";

export async function POST(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await ctx.params;
    const startup = await getStartupBySlug(slug);
    if (!startup) return NextResponse.json({ error: "Startup not found" }, { status: 404 });

    const body = await req.json();
    const parsed = createLinkSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten().fieldErrors },
        { status: 400 },
      );
    }

    const d = parsed.data;
    const token = `sim-${startup.slug}-${crypto.randomBytes(6).toString("hex")}`;
    const expiresAt = new Date(Date.now() + d.expiresInDays * 86_400_000);
    const roleLabel = ROLE_META[d.role].label.toUpperCase();
    const watermark =
      d.watermark?.trim() ||
      `CONFIDENTIAL · ${roleLabel} · ${d.recipientLabel} · ${startup.name} · SYNTHETIC SIMULATOR`;

    const db = await getDb();
    const [created] = await db
      .insert(schema.shareLinks)
      .values({
        startupId: startup.id,
        documentId: d.documentId ?? null,
        token,
        recipientLabel: d.recipientLabel,
        role: d.role,
        watermark,
        expiresAt,
      })
      .returning();

    return NextResponse.json({ link: { ...created!, state: linkState(created!) } }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create share link" },
      { status: 500 },
    );
  }
}
