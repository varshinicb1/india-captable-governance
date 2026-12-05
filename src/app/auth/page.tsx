import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SESSION_COOKIE_NAME, safeRedirectPath, validateSessionToken } from "@/lib/security/auth";
import { isDemoSignInEnabled, isGoogleOAuthConfigured } from "@/lib/security/google-oauth";
import { AuthSecurityConsole } from "@/components/auth-security-console";

export const dynamic = "force-dynamic";

export default async function AuthPage({
  searchParams,
}: {
  searchParams: Promise<{ mode?: string; next?: string; error?: string; step?: string }>;
}) {
  const params = await searchParams;
  const next = safeRedirectPath(params.next, "/dashboard");
  const cookieStore = await cookies();
  const session = await validateSessionToken(cookieStore.get(SESSION_COOKIE_NAME)?.value).catch(() => null);
  if (session) redirect(next);

  const mode = params.step === "mfa" ? "mfa" : params.mode === "register" || params.mode === "signup" || params.mode === "sign-up" ? "register" : params.mode === "forgot" ? "forgot" : "login";
  return (
    <AuthSecurityConsole
      initialMode={mode}
      nextDest={next}
      initialError={params.error ? params.error.slice(0, 200) : null}
      googleConfigured={isGoogleOAuthConfigured()}
      demoEnabled={isDemoSignInEnabled()}
    />
  );
}
