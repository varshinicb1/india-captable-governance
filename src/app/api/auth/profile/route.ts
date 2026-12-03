import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { requireSession } from "@/lib/access/guard";
import { parseJson, publicUser, serverError } from "@/lib/access/http";
import { appendAuditEntry } from "@/lib/security/audit-chain";

// Roles are not editable here: they come from organisation and company memberships.
const profileSchema = z.object({
  name: z.string().trim().min(2, "Enter your full name.").max(120),
  title: z.string().trim().max(120).optional().nullable(),
  phone: z
    .string()
    .trim()
    .max(20)
    .regex(/^[+0-9 ()-]*$/, "Use digits, spaces and + ( ) - only.")
    .optional()
    .nullable(),
  persona: z.enum(["ca_cs", "founder", "investor", "auditor", "employee", "other"]).optional(),
});

export async function PATCH(req: Request) {
  try {
    const g = await requireSession(req);
    if (!g.ok) return g.response;
    const parsed = await parseJson(req, profileSchema);
    if (!parsed.ok) return parsed.response;
    const d = parsed.data;
    const db = await getDb();
    const [updated] = await db
      .update(schema.workspaceUsers)
      .set({
        name: d.name,
        title: d.title?.trim() || null,
        phone: d.phone?.trim() || null,
        ...(d.persona ? { role: d.persona } : {}),
        updatedAt: new Date(),
      })
      .where(eq(schema.workspaceUsers.id, g.ctx.user.id))
      .returning();
    await appendAuditEntry({
      actor: updated!.name,
      action: "auth.profile_updated",
      resourceType: "workspace_user",
      resourceId: updated!.id,
      summary: `${updated!.name} updated their profile`,
      metadata: { fields: Object.keys(d) },
      silentRealtime: true,
    });
    return NextResponse.json({ ok: true, user: publicUser(updated!) });
  } catch (err) {
    return serverError(err, "Profile update");
  }
}
