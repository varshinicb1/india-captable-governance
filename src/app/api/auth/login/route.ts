import { NextResponse } from "next/server";
import { z } from "zod";
import { parseJson, respondWithNewSession, serverError } from "@/lib/access/http";
import {
  authenticateUser,
  buildMfaPendingCookie,
  clearMfaPendingCookie,
  clientIpFromRequest,
  safeRedirectPath,
  signMfaPendingToken,
} from "@/lib/security/auth";
import { appendAuditEntry } from "@/lib/security/audit-chain";

const loginSchema = z.object({
  email: z.string().trim().email("Enter a valid email address.").max(160),
  password: z.string().min(1, "Enter your password.").max(512),
  totpCode: z.string().trim().max(16).optional(),
  next: z.string().max(512).optional(),
});

export async function POST(req: Request) {
  try {
    const parsed = await parseJson(req, loginSchema);
    if (!parsed.ok) return parsed.response;

    const result = await authenticateUser({
      email: parsed.data.email,
      password: parsed.data.password,
      totpCode: parsed.data.totpCode,
      ip: clientIpFromRequest(req),
    });

    if (!result.ok) {
      // Password was right but a second factor is owed: hand out a short-lived challenge instead of a session.
      if (result.mfaRequired && result.user && !parsed.data.totpCode) {
        const res = NextResponse.json({ mfaRequired: true, error: result.error }, { status: 401 });
        res.headers.set(
          "set-cookie",
          buildMfaPendingCookie(signMfaPendingToken(result.user.id, "password", safeRedirectPath(parsed.data.next))),
        );
        return res;
      }
      const res = NextResponse.json({ error: result.error, mfaRequired: Boolean(result.mfaRequired) }, { status: result.status });
      if (result.retryAfterSec) res.headers.set("Retry-After", String(result.retryAfterSec));
      return res;
    }

    await appendAuditEntry({
      actor: result.user.name,
      action: "auth.login_succeeded",
      resourceType: "workspace_user",
      resourceId: result.user.id,
      summary: `${result.user.name} signed in with password${result.user.mfaEnabled ? " and two-factor code" : ""}`,
      metadata: { mfa: result.user.mfaEnabled },
      silentRealtime: true,
    });

    const res = await respondWithNewSession(req, result.user, { mfaVerified: true, authMethod: "password" });
    res.headers.append("set-cookie", clearMfaPendingCookie());
    return res;
  } catch (err) {
    return serverError(err, "Sign-in");
  }
}
