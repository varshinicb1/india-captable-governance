import { NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { count } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { activeProvider } from "@/lib/ai";

export async function GET() {
  try {
    const db = await getDb();
    // A cheap query proves the database answers; the row count is not published.
    await db.select({ n: count() }).from(schema.startups);
    return NextResponse.json({
      ok: true,
      dbMode: process.env.DATABASE_URL ? "postgresql" : "pglite-embedded",
      aiMode: activeProvider() ?? "local-template",
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: (logger.error("Database unavailable", { error: err instanceof Error ? err.message : String(err) }), "Database unavailable") },
      { status: 500 },
    );
  }
}
