import { NextResponse } from "next/server";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { createOrganisation } from "@/lib/access/accounts";
import { requirePermission, requireSession } from "@/lib/access/guard";
import { parseJson, serverError } from "@/lib/access/http";
import { verifyPassword } from "@/lib/security/auth";
import { appendAuditEntry } from "@/lib/security/audit-chain";

/** The organisation the user is working in, with their role and permissions there. */
export async function GET(req: Request) {
  try {
    const g = await requirePermission(req, "org:read");
    if (!g.ok) return g.response;
    const db = await getDb();
    const [firm] = await db.select().from(schema.firms).where(eq(schema.firms.id, g.ctx.firmId!)).limit(1);
    return NextResponse.json({
      organisation: { id: firm!.id, name: firm!.name, city: firm!.city, kind: firm!.kind, createdAt: firm!.createdAt },
      role: g.ctx.orgRole,
      permissions: [...g.ctx.permissions],
    });
  } catch (err) {
    return serverError(err, "Load organisation");
  }
}

const patchSchema = z.object({
  name: z.string().trim().min(2, "Enter a name.").max(160),
  city: z.string().trim().max(120).optional(),
});

export async function PATCH(req: Request) {
  try {
    const g = await requirePermission(req, "org:update");
    if (!g.ok) return g.response;
    const parsed = await parseJson(req, patchSchema);
    if (!parsed.ok) return parsed.response;
    const db = await getDb();
    const [firm] = await db
      .update(schema.firms)
      .set({ name: parsed.data.name, ...(parsed.data.city !== undefined ? { city: parsed.data.city } : {}) })
      .where(eq(schema.firms.id, g.ctx.firmId!))
      .returning();
    await appendAuditEntry({
      actor: g.ctx.actor,
      action: "org.updated",
      resourceType: "firm",
      resourceId: firm!.id,
      summary: `Organisation details updated ("${firm!.name}")`,
      metadata: {},
      silentRealtime: true,
    });
    return NextResponse.json({ ok: true, organisation: { id: firm!.id, name: firm!.name, city: firm!.city, kind: firm!.kind } });
  } catch (err) {
    return serverError(err, "Update organisation");
  }
}

const createSchema = z.object({
  name: z.string().trim().min(2, "Enter a name.").max(160),
  kind: z.enum(["practice", "company"]),
});

/** Creates another organisation owned by the current user and switches to it. */
export async function POST(req: Request) {
  try {
    const g = await requireSession(req);
    if (!g.ok) return g.response;
    if (!g.ctx.user.emailVerifiedAt) {
      return NextResponse.json({ error: "Verify your email address first.", code: "email_unverified" }, { status: 403 });
    }
    const parsed = await parseJson(req, createSchema);
    if (!parsed.ok) return parsed.response;
    const owned = g.ctx.memberships.orgs.filter((o) => o.role === "owner").length;
    if (owned >= 10) return NextResponse.json({ error: "You can own up to 10 organisations." }, { status: 400 });
    const firm = await createOrganisation({ name: parsed.data.name, kind: parsed.data.kind, ownerId: g.ctx.user.id });
    await appendAuditEntry({
      actor: `${g.ctx.user.name} (owner)`,
      action: "org.created",
      resourceType: "firm",
      resourceId: firm.id,
      summary: `Created organisation "${firm.name}"`,
      metadata: { kind: firm.kind },
      silentRealtime: true,
    });
    return NextResponse.json({ ok: true, organisation: { id: firm.id, name: firm.name, kind: firm.kind } }, { status: 201 });
  } catch (err) {
    return serverError(err, "Create organisation");
  }
}

const deleteSchema = z.object({
  password: z.string().max(128).optional(),
  confirmName: z.string().trim().min(1).max(160),
});

/**
 * Deletes the active organisation (owner only). It's a soft delete: access stops immediately for everyone,
 * and data is retained for statutory record-keeping until purged under the retention policy.
 */
export async function DELETE(req: Request) {
  try {
    const g = await requirePermission(req, "org:delete", {}, { requireVerifiedEmail: true });
    if (!g.ok) return g.response;
    const parsed = await parseJson(req, deleteSchema);
    if (!parsed.ok) return parsed.response;
    const { user } = g.ctx;
    const hasPassword = user.authProvider === "password" || user.authProvider === "google+password";
    if (hasPassword && (!parsed.data.password || !verifyPassword(parsed.data.password, user.passwordHash))) {
      return NextResponse.json({ error: "Your password is incorrect." }, { status: 403 });
    }
    const db = await getDb();
    const [firm] = await db.select().from(schema.firms).where(eq(schema.firms.id, g.ctx.firmId!)).limit(1);
    if (!firm || parsed.data.confirmName !== firm.name) {
      return NextResponse.json({ error: "Type the organisation's exact name to confirm." }, { status: 400 });
    }
    await db.update(schema.firms).set({ deletedAt: new Date() }).where(eq(schema.firms.id, firm.id));
    await db
      .update(schema.invitations)
      .set({ revokedAt: new Date() })
      .where(and(eq(schema.invitations.firmId, firm.id), isNull(schema.invitations.acceptedAt), isNull(schema.invitations.revokedAt)));
    await db.update(schema.workspaceUsers).set({ activeFirmId: null }).where(eq(schema.workspaceUsers.activeFirmId, firm.id));
    await appendAuditEntry({
      actor: g.ctx.actor,
      action: "org.deleted",
      resourceType: "firm",
      resourceId: firm.id,
      summary: `Organisation "${firm.name}" was deleted by its owner`,
      metadata: {},
      silentRealtime: true,
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return serverError(err, "Delete organisation");
  }
}
