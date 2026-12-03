import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { requireSession } from "@/lib/access/guard";
import { parseJson, serverError } from "@/lib/access/http";

const bodySchema = z.object({ organisationId: z.string().uuid() });

/** Switches the organisation the user is working in. Only organisations they belong to are allowed. */
export async function POST(req: Request) {
  try {
    const g = await requireSession(req);
    if (!g.ok) return g.response;
    const parsed = await parseJson(req, bodySchema);
    if (!parsed.ok) return parsed.response;
    const id = parsed.data.organisationId;
    const { memberships, user } = g.ctx;
    const allowed = memberships.orgs.some((o) => o.firmId === id) || memberships.companies.some((c) => c.firmId === id);
    if (!allowed) return NextResponse.json({ error: "You're not a member of that organisation." }, { status: 403 });
    const db = await getDb();
    await db.update(schema.workspaceUsers).set({ activeFirmId: id, updatedAt: new Date() }).where(eq(schema.workspaceUsers.id, user.id));
    return NextResponse.json({ ok: true, organisationId: id });
  } catch (err) {
    return serverError(err, "Switch organisation");
  }
}
