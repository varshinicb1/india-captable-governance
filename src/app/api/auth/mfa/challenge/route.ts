import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { parseJson, respondWithNewSession, serverError } from "@/lib/access/http";
import {
  clearMfaPendingCookie,
  MFA_PENDING_COOKIE,
  parseCookieHeader,
  verifyMfaPendingToken,
  verifySecondFactor,
} from "@/lib/security/auth";
import { checkLockoutShared as checkLockout, clearLockoutShared as clearLockout, recordFailureShared as recordFailedAttempt } from "@/lib/security/throttle";
import { appendAuditEntry } from "@/lib/security/audit-chain";

const schemaBody = z.object({ code: z.string().trim().min(6).max(16) });

/** Second step of sign-in: exchanges a pending-MFA cookie plus a TOTP or recovery code for a session. */
export async function POST(req: Request) {
  try {
    const pending = verifyMfaPendingToken(parseCookieHeader(req.headers.get("cookie"), MFA_PENDING_COOKIE));
    if (!pending) {
      return NextResponse.json({ error: "Your sign-in timed out. Please start again.", code: "mfa_expired" }, { status: 401 });
    }
    const parsed = await parseJson(req, schemaBody);
    if (!parsed.ok) return parsed.response;

    const lockKey = `mfa|${pending.userId}`;
    const lock = await checkLockout(lockKey);
    if (lock.locked) {
      return NextResponse.json({ error: `Too many attempts. Try again in ${lock.retryAfterSec} seconds.` }, { status: 429 });
    }

    const db = await getDb();
    const [user] = await db.select().from(schema.workspaceUsers).where(eq(schema.workspaceUsers.id, pending.userId)).limit(1);
    if (!user || user.deletedAt) return NextResponse.json({ error: "Please start again." }, { status: 401 });

    const factor = user.mfaEnabled ? await verifySecondFactor(user, parsed.data.code) : "totp";
    if (!factor) {
      await recordFailedAttempt(lockKey);
      return NextResponse.json({ error: "That code didn't work. Check your authenticator app and try again." }, { status: 401 });
    }
    await clearLockout(lockKey);

    await appendAuditEntry({
      actor: user.name,
      action: factor === "recovery" ? "auth.login_recovery_code" : "auth.login_succeeded",
      resourceType: "workspace_user",
      resourceId: user.id,
      summary: `${user.name} signed in (${pending.authMethod}) with ${factor === "recovery" ? "a recovery code" : "a two-factor code"}`,
      metadata: { method: pending.authMethod, factor },
      silentRealtime: true,
    });

    const [fresh] = await db.select().from(schema.workspaceUsers).where(eq(schema.workspaceUsers.id, user.id)).limit(1);
    const res = await respondWithNewSession(req, fresh!, {
      mfaVerified: true,
      authMethod: pending.authMethod,
      body: { next: pending.returnTo, recoveryCodesRemaining: fresh!.mfaRecoveryCodes.length },
    });
    res.headers.append("set-cookie", clearMfaPendingCookie());
    return res;
  } catch (err) {
    return serverError(err, "Two-factor sign-in");
  }
}
