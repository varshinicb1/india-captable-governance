import { NextResponse } from "next/server";
import { buildSessionCookie, parseCookieHeader, signSessionToken } from "@/lib/security/auth";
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
import { appendAuditEntry } from "@/lib/security/audit-chain";
import { publishGovernanceEvent } from "@/lib/realtime/bus";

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

  if (!isGoogleOAuthConfigured()) {
    return failRedirect("Google OAuth is not configured on this server; use Google Demo Sandbox instead.");
  }

  const oauthError = url.searchParams.get("error");
  if (oauthError) {
    return failRedirect(`Google sign-in was cancelled or denied (${oauthError}).`);
  }

  const code = url.searchParams.get("code");
  const returnedState = url.searchParams.get("state");
  const cookieVal = parseCookieHeader(req.headers.get("cookie"), GOOGLE_OAUTH_COOKIE);

  const verified = verifyOAuthStateCookieValue(cookieVal, returnedState);
  if (!verified.ok) {
    return failRedirect(verified.error);
  }
  if (!code) {
    return failRedirect("Missing authorization code from Google.");
  }

  try {
    const callbackUrl = buildGoogleCallbackUrl(req);
    const { accessToken } = await exchangeGoogleAuthCode({
      code,
      codeVerifier: verified.data.codeVerifier,
      redirectUri: callbackUrl,
    });
    const profile = await fetchGoogleUserInfo(accessToken);
    if (!profile.emailVerified) {
      return failRedirect("Google account email must be verified to sign in.");
    }

    const { user, created } = await upsertGoogleUser({
      email: profile.email,
      name: profile.name,
      googleSub: profile.sub,
      avatarUrl: profile.picture,
      authProvider: "google",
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
      action: created ? "auth.google_signup" : "auth.google_login",
      resourceType: "workspace_user",
      resourceId: user.id,
      summary: `${created ? "Created" : "Authenticated"} operator "${user.name}" via live Google OAuth 2.0 / PKCE`,
      metadata: { authProvider: "google", role: user.role },
      silentRealtime: true,
    });
    publishGovernanceEvent({
      type: "auth.event",
      summary: `${user.name} signed in via Google OAuth`,
      actor: user.name,
    });

    const dest = new URL(verified.data.returnTo || "/dashboard", origin);
    const res = NextResponse.redirect(dest);
    res.headers.append("set-cookie", clearOAuthStateCookieHeader());
    res.headers.append("set-cookie", buildSessionCookie(token));
    return res;
  } catch (err) {
    return failRedirect(err instanceof Error ? err.message : "Google authentication failed");
  }
}
