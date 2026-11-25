import { NextResponse } from "next/server";
import { getDb, schema } from "@/db";
import { getStartupBySlug } from "@/lib/queries";
import { instrumentInputSchema } from "@/lib/validation";

export async function POST(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await ctx.params;
    const startup = await getStartupBySlug(slug);
    if (!startup) return NextResponse.json({ error: "Startup not found" }, { status: 404 });

    const body = await req.json();
    const parsed = instrumentInputSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten().fieldErrors },
        { status: 400 },
      );
    }

    const d = parsed.data;
    const vestedShares =
      d.kind === "esop_grant" || d.kind === "phantom"
        ? Math.min(d.shares, d.vestedShares)
        : d.kind === "esop_pool"
          ? 0
          : d.shares;

    const db = await getDb();
    const [created] = await db
      .insert(schema.instruments)
      .values({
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
        notes: d.notes ?? null,
      })
      .returning();

    return NextResponse.json({ instrument: created }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create instrument" },
      { status: 500 },
    );
  }
}
