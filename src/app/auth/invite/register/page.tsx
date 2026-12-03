import type { Metadata } from "next";
import { findPendingInvitation, maskEmail } from "@/lib/access/invitations";
import { isGoogleOAuthConfigured } from "@/lib/security/google-oauth";
import { AuthSecurityConsole } from "@/components/auth-security-console";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Create your account — SutraLedger", referrer: "no-referrer" };

export default async function InviteRegisterPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const token = ((await searchParams).token ?? "").slice(0, 200);
  const found = await findPendingInvitation(token).catch(() => null);
  return (
    <AuthSecurityConsole
      initialMode="register"
      nextDest="/dashboard"
      inviteToken={found ? token : null}
      inviteEmailHint={found ? maskEmail(found.i.email) : null}
      initialError={found ? null : "This invitation link is invalid or has expired."}
      googleConfigured={isGoogleOAuthConfigured()}
    />
  );
}
