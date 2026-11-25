import { NextResponse } from "next/server";
import { count } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { activeProvider } from "@/lib/ai";

export async function GET() {
  try {
    const db = await getDb();
    const [{ n }] = (await db.select({ n: count() }).from(schema.startups)) as [{ n: number }];
    return NextResponse.json({
      ok: true,
      dbMode: process.env.DATABASE_URL ? "postgresql" : "pglite-embedded",
      aiMode: activeProvider() ?? "local-template",
      startupsCount: Number(n),
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Database unavailable" },
      { status: 500 },
    );
  }
}
