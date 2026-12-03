import { NextResponse } from "next/server";
import { and, desc, eq, gt, isNull } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { requireSession } from "@/lib/access/guard";
import { serverError } from "@/lib/access/http";

/** Lists this user's signed-in devices. */
export async function GET(req: Request) {
  try {
    const g = await requireSession(req);
    if (!g.ok) return g.response;
    const db = await getDb();
    const rows = await db
      .select()
      .from(schema.userSessions)
      .where(
        and(
          eq(schema.userSessions.userId, g.ctx.user.id),
          isNull(schema.userSessions.revokedAt),
          gt(schema.userSessions.expiresAt, new Date()),
        ),
      )
      .orderBy(desc(schema.userSessions.lastSeenAt))
      .limit(50);
    return NextResponse.json(
      {
        sessions: rows.map((s) => ({
          id: s.id,
          current: s.id === g.ctx.session.sid,
          authMethod: s.authMethod,
          ipAddress: s.ipAddress,
          userAgent: s.userAgent,
          createdAt: s.createdAt,
          lastSeenAt: s.lastSeenAt,
          expiresAt: s.expiresAt,
        })),
      },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (err) {
    return serverError(err, "List sessions");
  }
}
