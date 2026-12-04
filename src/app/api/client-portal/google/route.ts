import { NextResponse } from "next/server";
import {
  buildGoogleAuthorizeUrl,
  buildGoogleCallbackUrl,
  buildOAuthStateCookieHeader,
  createOAuthStateCookieValue,
  isGoogleOAuthConfigured,
} from "@/lib/security/google-oauth";
import { isValidSlug } from "@/lib/client-portal/rules";

export const dynamic = "force-dynamic";

/**
 * Starts "Continue with Google" for a client portal. Uses the app's one Google callback; the signed state
 * carries the portal address, and the callback lets the person in only when the verified Google email is
 * listed for that client. Nothing is created for addresses that don't exist; they simply end at "denied".
 */
export function GET(req: Request) {
  const url = new URL(req.url);
  const f = (url.searchParams.get("firm") ?? "").toLowerCase();
  const c = (url.searchParams.get("client") ?? "").toLowerCase();
  if (!isValidSlug(f) || !isValidSlug(c)) return NextResponse.json({ error: "Not found." }, { status: 404 });
  if (!isGoogleOAuthConfigured()) return NextResponse.redirect(new URL(`/${f}/${c}?denied=google-off`, url.origin));
  const { cookieValue, state, nonce, codeChallenge } = createOAuthStateCookieValue(`/${f}/${c}`, { f, c });
  const res = NextResponse.redirect(
    buildGoogleAuthorizeUrl({ clientId: process.env.GOOGLE_CLIENT_ID!.trim(), redirectUri: buildGoogleCallbackUrl(req), state, nonce, codeChallenge }),
  );
  res.headers.set("set-cookie", buildOAuthStateCookieHeader(cookieValue));
  return res;
}
