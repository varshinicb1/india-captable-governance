import { and, eq, gt, isNull } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { appBaseUrl, sendEmail } from "@/lib/email/mailer";
import { generateToken, hashToken } from "@/lib/security/auth";

export type AuthTokenPurpose = "email_verify" | "password_reset" | "email_change";

const TTL_MS: Record<AuthTokenPurpose, number> = {
  email_verify: 48 * 60 * 60_000,
  password_reset: 30 * 60_000,
  email_change: 60 * 60_000,
};

/** Issues a fresh single-use token. Earlier unused tokens for the same purpose stop working. */
export async function issueAuthToken(
  userId: string,
  purpose: AuthTokenPurpose,
  payload: Record<string, string> = {},
): Promise<string> {
  const db = await getDb();
  const now = new Date();
  await db
    .update(schema.authTokens)
    .set({ usedAt: now })
    .where(and(eq(schema.authTokens.userId, userId), eq(schema.authTokens.purpose, purpose), isNull(schema.authTokens.usedAt)));
  const token = generateToken(32);
  await db.insert(schema.authTokens).values({
    userId,
    purpose,
    tokenHash: hashToken(token),
    payload,
    expiresAt: new Date(now.getTime() + TTL_MS[purpose]),
  });
  return token;
}

/** Atomically marks the token used and returns it, or null if unknown, expired or already used. */
/** Looks up a still-valid token without using it up, e.g. to validate a form before burning the link. */
export async function peekAuthToken(token: string, purpose: AuthTokenPurpose) {
  if (!token || token.length < 20 || token.length > 200) return null;
  const db = await getDb();
  const [row] = await db
    .select()
    .from(schema.authTokens)
    .where(
      and(
        eq(schema.authTokens.tokenHash, hashToken(token)),
        eq(schema.authTokens.purpose, purpose),
        isNull(schema.authTokens.usedAt),
        gt(schema.authTokens.expiresAt, new Date()),
      ),
    )
    .limit(1);
  return row ?? null;
}

export async function consumeAuthToken(token: string, purpose: AuthTokenPurpose) {
  if (!token || token.length < 20 || token.length > 200) return null;
  const db = await getDb();
  const [row] = await db
    .update(schema.authTokens)
    .set({ usedAt: new Date() })
    .where(
      and(
        eq(schema.authTokens.tokenHash, hashToken(token)),
        eq(schema.authTokens.purpose, purpose),
        isNull(schema.authTokens.usedAt),
        gt(schema.authTokens.expiresAt, new Date()),
      ),
    )
    .returning();
  return row ?? null;
}

export async function sendVerificationEmail(req: Request, user: { id: string; email: string; name: string }) {
  const token = await issueAuthToken(user.id, "email_verify");
  return sendEmail({
    to: user.email,
    subject: "Confirm your email for Stakethread",
    text: `Hi ${user.name},\n\nPlease confirm this is your email address. The link works for 48 hours.`,
    action: { label: "Confirm email", url: `${appBaseUrl(req)}/auth/verify?token=${encodeURIComponent(token)}` },
  });
}

export async function sendPasswordResetEmail(req: Request, user: { id: string; email: string; name: string }) {
  const token = await issueAuthToken(user.id, "password_reset");
  return sendEmail({
    to: user.email,
    subject: "Reset your Stakethread password",
    text: `Hi ${user.name},\n\nSomeone asked to reset the password for this account. The link works for 30 minutes and only once. If it wasn't you, ignore this email and your password stays the same.`,
    action: { label: "Choose a new password", url: `${appBaseUrl(req)}/auth/reset?token=${encodeURIComponent(token)}` },
  });
}

export async function sendEmailChangeConfirmation(
  req: Request,
  user: { id: string; email: string; name: string },
  newEmail: string,
) {
  const token = await issueAuthToken(user.id, "email_change", { newEmail });
  await sendEmail({
    to: user.email,
    subject: "Your Stakethread email is being changed",
    text: `Hi ${user.name},\n\nWe received a request to change your sign-in email to ${newEmail}. If this wasn't you, change your password and sign out of all devices from Account settings.`,
  });
  return sendEmail({
    to: newEmail,
    subject: "Confirm your new email for Stakethread",
    text: `Hi ${user.name},\n\nConfirm that you want to use this address to sign in to Stakethread. The link works for 1 hour.`,
    action: { label: "Confirm new email", url: `${appBaseUrl(req)}/auth/verify?token=${encodeURIComponent(token)}&kind=email_change` },
  });
}

export async function sendSecurityNotice(user: { email: string; name: string }, what: string) {
  return sendEmail({
    to: user.email,
    subject: `Security notice: ${what}`,
    text: `Hi ${user.name},\n\n${what} on your Stakethread account just now. If this was you, there's nothing to do. If not, reset your password right away and sign out of all devices from Account settings.`,
  });
}
