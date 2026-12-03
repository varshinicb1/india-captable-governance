import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { requireSession } from "@/lib/access/guard";
import { serverError } from "@/lib/access/http";
import { encryptUserMfaSecret } from "@/lib/security/auth";
import { buildOtpAuthUri, generateTotpSecret } from "@/lib/security/totp";

/** Starts authenticator-app setup. The secret only becomes active once a code is confirmed. */
export async function POST(req: Request) {
  try {
    const g = await requireSession(req);
    if (!g.ok) return g.response;
    const { user } = g.ctx;
    if (user.mfaEnabled) {
      return NextResponse.json({ error: "Two-factor authentication is already on. Turn it off first to switch apps." }, { status: 409 });
    }
    const secret = generateTotpSecret();
    const db = await getDb();
    await db
      .update(schema.workspaceUsers)
      .set({ mfaSecretEnc: encryptUserMfaSecret(secret, user.id), updatedAt: new Date() })
      .where(eq(schema.workspaceUsers.id, user.id));
    return NextResponse.json(
      { secret, otpauthUri: buildOtpAuthUri(user.email, secret) },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (err) {
    return serverError(err, "Two-factor setup");
  }
}
