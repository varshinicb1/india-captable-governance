import { NextResponse } from "next/server";
import { getLinkByToken, linkState, ROLE_META, type DataRoomRole } from "@/lib/queries";

export async function GET(_req: Request, ctx: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await ctx.params;
    const data = await getLinkByToken(token);
    if (!data) return NextResponse.json({ error: "Share link not found" }, { status: 404 });

    const state = linkState(data.link);
    const roleMeta = ROLE_META[data.link.role as DataRoomRole] ?? ROLE_META.investor;

    return NextResponse.json({
      state,
      roleMeta,
      link: data.link,
      startup: {
        name: data.startup.name,
        slug: data.startup.slug,
        cin: data.startup.cin,
        sector: data.startup.sector,
        stage: data.startup.stage,
      },
      documents: state === "active" ? (data.document ? [data.document] : data.documents) : [],
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load share link" },
      { status: 500 },
    );
  }
}
