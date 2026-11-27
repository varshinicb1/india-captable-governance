import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { buildSessionCookie, signSessionToken } from "@/lib/security/auth";
import { DEMO_GOOGLE_PROFILES, upsertGoogleUser } from "@/lib/security/google-oauth";
import { appendAuditEntry } from "@/lib/security/audit-chain";
import { publishGovernanceEvent } from "@/lib/realtime/bus";

const demoGoogleSchema = z.object({
  profileId: z.string().trim().optional(),
  email: z.string().trim().email().max(160).optional(),
  name: z.string().trim().min(2).max(120).optional(),
  role: z.enum(["ca_cs", "founder"]).optional(),
  firmName: z.string().trim().max(160).optional(),
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = demoGoogleSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Please select a demo Google profile or enter a valid name and email.", details: parsed.error.flatten().fieldErrors },
        { status: 400 },
      );
    }

    const preset = parsed.data.profileId
      ? DEMO_GOOGLE_PROFILES.find((p) => p.id === parsed.data.profileId)
      : undefined;

    const email = (parsed.data.email || preset?.email || "").trim().toLowerCase();
    const name = (parsed.data.name || preset?.name || "").trim();
    const role = parsed.data.role || preset?.role || "ca_cs";
    const firmName =
      parsed.data.firmName?.trim() || preset?.firmName || "Mehta & Kulkarni CA/CS Associates (Synthetic Demo)";

    if (!email || !name) {
      return NextResponse.json({ error: "Select a preset profile or provide both name and email." }, { status: 400 });
    }

    const googleSub = `sandbox-${crypto.createHash("sha256").update(email).digest("hex").slice(0, 24)}`;

    const { user, created } = await upsertGoogleUser({
      email,
      name,
      googleSub,
      avatarUrl: null,
      authProvider: "google-sandbox",
      role,
      firmName,
    });

    const token = signSessionToken({
      userId: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      mfaVerified: !user.mfaEnabled,
      sessionVersion: user.sessionVersion,
    });

    await appendAuditEntry({
      actor: `${user.name} (${user.role})`,
      action: created ? "auth.google_sandbox_signup" : "auth.google_sandbox_login",
      resourceType: "workspace_user",
      resourceId: user.id,
      summary: `${created ? "Created" : "Signed in"} "${user.name}" via Google Demo Sandbox (${user.role})`,
      metadata: { authProvider: "google-sandbox", role: user.role },
      silentRealtime: true,
    });
    publishGovernanceEvent({
      type: "auth.event",
      summary: `${user.name} signed in via Google Sandbox`,
      actor: user.name,
    });

    const res = NextResponse.json({
      ok: true,
      mode: "google-sandbox",
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        authProvider: user.authProvider,
        avatarUrl: user.avatarUrl,
        firmName: user.firmName,
        mfaEnabled: user.mfaEnabled,
        sessionVersion: user.sessionVersion,
      },
    });
    res.headers.set("set-cookie", buildSessionCookie(token));
    return res;
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Google Demo Sandbox sign-in failed" },
      { status: 500 },
    );
  }
}
