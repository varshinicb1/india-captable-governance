import { NextResponse } from "next/server";
import {
  buildGoogleAuthorizeUrl,
  buildGoogleCallbackUrl,
  buildOAuthStateCookieHeader,
  createOAuthStateCookieValue,
  isGoogleOAuthConfigured,
} from "@/lib/security/google-oauth";

export const dynamic = "force-dynamic";

export function GET(req: Request) {
  const url = new URL(req.url);
  const callbackUrl = buildGoogleCallbackUrl(req);
  const wantsJson =
    url.searchParams.get("format") === "json" || (req.headers.get("accept") ?? "").includes("application/json");

  if (!isGoogleOAuthConfigured()) {
    if (wantsJson) {
      return NextResponse.json({
        configured: false,
        mode: "sandbox",
        callbackUrl,
        message: "GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are not configured; use the Google Demo Sandbox picker.",
      });
    }
    const sandboxUrl = new URL("/auth?google=sandbox", url.origin);
    return NextResponse.redirect(sandboxUrl);
  }

  const returnTo = url.searchParams.get("returnTo") || "/portal";
  const { cookieValue, state, nonce, codeChallenge } = createOAuthStateCookieValue(returnTo);
  const authUrl = buildGoogleAuthorizeUrl({
    clientId: process.env.GOOGLE_CLIENT_ID!.trim(),
    redirectUri: callbackUrl,
    state,
    nonce,
    codeChallenge,
  });

  const res = NextResponse.redirect(authUrl);
  res.headers.set("set-cookie", buildOAuthStateCookieHeader(cookieValue));
  return res;
}
