import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { buildSessionCookie, hashPassword, signSessionToken } from "@/lib/security/auth";
import { appendAuditEntry } from "@/lib/security/audit-chain";
import { publishGovernanceEvent } from "@/lib/realtime/bus";

const registerSchema = z.object({
  email: z.string().trim().email().max(160),
  name: z.string().trim().min(2).max(120),
  role: z.enum(["founder", "ca_cs", "investor", "auditor"]).default("ca_cs"),
  password: z
    .string()
    .min(10, "Password must be at least 10 characters")
    .max(128)
    .regex(/[A-Z]/, "Include at least one uppercase letter")
    .regex(/[a-z]/, "Include at least one lowercase letter")
    .regex(/[0-9]/, "Include at least one digit"),
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = registerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten().fieldErrors },
        { status: 400 },
      );
    }

    const email = parsed.data.email.toLowerCase();
    const db = await getDb();
    const [existing] = await db.select().from(schema.workspaceUsers).where(eq(schema.workspaceUsers.email, email)).limit(1);
    if (existing) {
      return NextResponse.json({ error: "Unable to complete registration with those details." }, { status: 409 });
    }

    const [created] = await db
      .insert(schema.workspaceUsers)
      .values({
        email,
        name: parsed.data.name,
        role: parsed.data.role,
        passwordHash: hashPassword(parsed.data.password),
        mfaEnabled: false,
        sessionVersion: 1,
      })
      .returning();

    const token = signSessionToken({
      userId: created!.id,
      email: created!.email,
      name: created!.name,
      role: created!.role,
      mfaVerified: false,
      sessionVersion: created!.sessionVersion,
    });

    await appendAuditEntry({
      actor: `${created!.name} (${created!.role})`,
      action: "auth.user_registered",
      resourceType: "workspace_user",
      resourceId: created!.id,
      summary: `Registered hardened workspace operator "${created!.name}" (${created!.role})`,
      metadata: { role: created!.role },
      silentRealtime: true,
    });
    publishGovernanceEvent({
      type: "auth.event",
      summary: `Registered operator ${created!.name}`,
      actor: created!.name,
    });

    const res = NextResponse.json(
      {
        user: {
          id: created!.id,
          email: created!.email,
          name: created!.name,
          role: created!.role,
          mfaEnabled: false,
          sessionVersion: created!.sessionVersion,
        },
      },
      { status: 201 },
    );
    res.headers.set("set-cookie", buildSessionCookie(token));
    return res;
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Registration failed" }, { status: 500 });
  }
}
