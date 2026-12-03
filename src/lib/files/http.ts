import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { logger } from "@/lib/logger";
import { VaultError } from "./vault";

export const NO_STORE = { "Cache-Control": "no-store, private" } as const;

export function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

/** Maps known vault errors to their status; hides internal error details from clients. */
export function errorResponse(err: unknown, fallback: string) {
  if (err instanceof VaultError) return json({ error: err.message }, err.status);
  logger.error(fallback, { error: err instanceof Error ? err.message : String(err) });
  return json({ error: fallback }, 500);
}

export async function getStartupById(id: string) {
  const db = await getDb();
  const [s] = await db.select().from(schema.startups).where(eq(schema.startups.id, id)).limit(1);
  return s ?? null;
}
