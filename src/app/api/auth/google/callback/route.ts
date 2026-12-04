import { NextResponse } from "next/server";
import { POLICY_VERSIONS } from "@/lib/legal/company";
import { buildMfaPendingCookie, buildSessionCookie, createUserSession, parseCookieHeader, signMfaPendingToken } from "@/lib/security/auth";
import {
  buildGoogleCallbackUrl,
  clearOAuthStateCookieHeader,
  exchangeGoogleAuthCode,
  fetchGoogleUserInfo,
  GOOGLE_OAUTH_COOKIE,
  isGoogleOAuthConfigured,
  resolveAppOrigin,
  upsertGoogleUser,
  verifyOAuthStateCookieValue,
} from "@/lib/security/google-oauth";
import { ensureUserHasWorkspace } from "@/lib/access/accounts";
import { logger } from "@/lib/logger";
import { appendAuditEntry } from "@/lib/security/audit-chain";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const origin = resolveAppOrigin(req);
  const failRedirect = (reason: string) => {
    const dest = new URL(`/auth?error=${encodeURIComponent(reason)}`, origin);
    const res = NextResponse.redirect(dest);
    res.headers.set("set-cookie", clearOAuthStateCookieHeader());
    return res;
  };

  if (!isGoogleOAuthConfigured()) return failRedirect("Google sign-in isn't set up on this server yet.");
  if (url.searchParams.get("error")) return failRedirect("Google sign-in was cancelled.");

  const code = url.searchParams.get("code");
  const verified = verifyOAuthStateCookieValue(
    parseCookieHeader(req.headers.get("cookie"), GOOGLE_OAUTH_COOKIE),
    url.searchParams.get("state"),
  );
  if (!verified.ok) return failRedirect("Your Google sign-in expired. Please try again.");
  if (!code) return failRedirect("Google didn't return a sign-in code. Please try again.");

  try {
    const { accessToken } = await exchangeGoogleAuthCode({
      code,
      codeVerifier: verified.data.codeVerifier,
      redirectUri: buildGoogleCallbackUrl(req),
    });
    const profile = await fetchGoogleUserInfo(accessToken);
    if (verified.data.portal) {
      // Client portal sign-in: no workspace account is made or used. The verified Google email must be one the
      // firm listed for this client.
      const { f, c } = verified.data.portal;
      const back = (q: string) => {
        const res = NextResponse.redirect(new URL(`/${encodeURIComponent(f)}/${encodeURIComponent(c)}${q}`, origin));
        res.headers.append("set-cookie", clearOAuthStateCookieHeader());
        return res;
      };
      const { resolvePortalAddress } = await import("@/lib/client-portal/store");
      const { signInWithVerifiedEmail, portalCookie } = await import("@/lib/client-portal/auth");
      const address = await resolvePortalAddress(f, c);
      const token = address && profile.emailVerified ? await signInWithVerifiedEmail(address.client, profile.email, req) : null;
      if (!token) return back("?denied=google");
      const res = back("");
      res.headers.append("set-cookie", portalCookie(token));
      return res;
    }
    if (!profile.emailVerified) return failRedirect("Your Google account's email isn't verified.");

    const { user, created, securedUnverifiedAccount } = await upsertGoogleUser({
      email: profile.email,
      name: profile.name,
      googleSub: profile.sub,
      avatarUrl: profile.picture,
      authProvider: "google",
    });
    await ensureUserHasWorkspace(user);

    await appendAuditEntry({
      actor: user.name,
      action: created ? "auth.google_signup" : "auth.google_login",
      resourceType: "workspace_user",
      resourceId: user.id,
      summary: `${user.name} ${created ? "signed up" : "signed in"} with Google${securedUnverifiedAccount ? " (unverified password removed)" : ""}`,
      // DPDP Act s.6: the sign-in page shows the Terms and Privacy notice next to "Continue with Google".
      metadata: created
        ? { securedUnverifiedAccount, consent: { termsVersion: POLICY_VERSIONS.terms, privacyVersion: POLICY_VERSIONS.privacy, via: "google", at: new Date().toISOString() } }
        : { securedUnverifiedAccount },
      silentRealtime: true,
    });

    const returnTo = verified.data.returnTo || "/dashboard";
    if (user.mfaEnabled) {
      const res = NextResponse.redirect(new URL(`/auth?step=mfa&next=${encodeURIComponent(returnTo)}`, origin));
      res.headers.append("set-cookie", clearOAuthStateCookieHeader());
      res.headers.append("set-cookie", buildMfaPendingCookie(signMfaPendingToken(user.id, "google", returnTo)));
      return res;
    }

    const { token } = await createUserSession({ user, mfaVerified: true, authMethod: "google", req });
    const res = NextResponse.redirect(new URL(returnTo, origin));
    res.headers.append("set-cookie", clearOAuthStateCookieHeader());
    res.headers.append("set-cookie", buildSessionCookie(token));
    return res;
  } catch (err) {
    logger.error("Google sign-in failed", { error: err instanceof Error ? err.message : String(err) });
    return failRedirect("We couldn't sign you in with Google. Please try again.");
  }
}
