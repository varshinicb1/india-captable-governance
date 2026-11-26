import { NextResponse } from "next/server";
import { z } from "zod";
import { authenticateUser, buildSessionCookie } from "@/lib/security/auth";
import { appendAuditEntry } from "@/lib/security/audit-chain";
import { publishGovernanceEvent } from "@/lib/realtime/bus";

const loginSchema = z.object({
  email: z.string().trim().email().max(160),
  password: z.string().min(1).max(128),
  totpCode: z.string().trim().max(12).optional(),
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Please provide a valid email and password." }, { status: 400 });
    }

    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
    const result = await authenticateUser({
      email: parsed.data.email,
      password: parsed.data.password,
      totpCode: parsed.data.totpCode,
      ip,
    });

    if (!result.ok) {
      const res = NextResponse.json(
        { error: result.error, mfaRequired: "mfaRequired" in result ? result.mfaRequired : false },
        { status: result.status },
      );
      if ("retryAfterSec" in result && result.retryAfterSec) {
        res.headers.set("Retry-After", String(result.retryAfterSec));
      }
      return res;
    }

    await appendAuditEntry({
      actor: `${result.user.name} (${result.user.role})`,
      action: "auth.login_succeeded",
      resourceType: "workspace_user",
      resourceId: result.user.id,
      summary: `Authenticated session established for ${result.user.name} (MFA=${result.user.mfaEnabled ? "enabled" : "not_enrolled"})`,
      metadata: { role: result.user.role, mfaEnabled: result.user.mfaEnabled },
      silentRealtime: true,
    });
    publishGovernanceEvent({
      type: "auth.event",
      summary: `Operator signed in (${result.user.role})`,
      actor: result.user.name,
    });

    const res = NextResponse.json({ authenticated: true, user: result.user });
    res.headers.set("set-cookie", buildSessionCookie(result.token));
    return res;
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Authentication failed" }, { status: 500 });
  }
}
