import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { requireSession } from "@/lib/access/guard";
import { publicUser, serverError } from "@/lib/access/http";
import { checkRateLimit } from "@/lib/security/rate-limit";

/** Downloads the personal data held about the signed-in user (DPDP Act 2023 right of access). */
export async function GET(req: Request) {
  try {
    const g = await requireSession(req);
    if (!g.ok) return g.response;
    const { user, memberships } = g.ctx;
    if (!checkRateLimit(`export:${user.id}`, { limit: 5, windowMs: 60 * 60_000 }).allowed) {
      return NextResponse.json({ error: "Too many exports. Try again later." }, { status: 429 });
    }
    const db = await getDb();
    const sessions = await db
      .select()
      .from(schema.userSessions)
      .where(eq(schema.userSessions.userId, user.id))
      .orderBy(desc(schema.userSessions.createdAt))
      .limit(200);
    const body = {
      exportedAt: new Date().toISOString(),
      profile: publicUser(user),
      organisations: memberships.orgs,
      companies: memberships.companies,
      sessions: sessions.map((s) => ({
        createdAt: s.createdAt,
        lastSeenAt: s.lastSeenAt,
        ipAddress: s.ipAddress,
        userAgent: s.userAgent,
        authMethod: s.authMethod,
        revokedAt: s.revokedAt,
      })),
    };
    return new NextResponse(JSON.stringify(body, null, 2), {
      headers: {
        "content-type": "application/json",
        "content-disposition": `attachment; filename="sutraledger-my-data.json"`,
        "cache-control": "no-store",
      },
    });
  } catch (err) {
    return serverError(err, "Data export");
  }
}
