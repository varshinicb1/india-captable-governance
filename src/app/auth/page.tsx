import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/lib/security/auth";
import { isGoogleOAuthConfigured } from "@/lib/security/google-oauth";
import { AuthSecurityConsole } from "@/components/auth-security-console";

export const dynamic = "force-dynamic";

export default async function AuthPage({
  searchParams,
}: {
  searchParams: Promise<{ mode?: string; next?: string; error?: string }>;
}) {
  const params = await searchParams;
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const session = verifySessionToken(token);

  if (session) {
    redirect(params.next || "/dashboard");
  }

  return (
    <AuthSecurityConsole
      initialMode={params.mode === "register" ? "register" : "login"}
      nextDest={params.next || "/dashboard"}
      initialError={params.error || null}
      googleConfigured={isGoogleOAuthConfigured()}
    />
  );
}
