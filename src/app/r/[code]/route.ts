import { NextResponse } from "next/server";
import { findPartnerByCode } from "@/lib/partners/store";
import { isPartnerCode, PARTNER_TERMS, REF_COOKIE } from "@/lib/partners/terms";

export const dynamic = "force-dynamic";

/** A partner's referral link: /r/ABCD2345. Remembers the code for sign-up, then opens the sign-up page. */
export async function GET(req: Request, { params }: { params: Promise<{ code: string }> }) {
  const code = (await params).code.toUpperCase();
  const signup = new URL("/auth?mode=register", req.url);
  if (!isPartnerCode(code)) return NextResponse.redirect(signup, 302);
  const partner = await findPartnerByCode(code).catch(() => null);
  const res = NextResponse.redirect(signup, 302);
  if (partner) {
    res.cookies.set(REF_COOKIE, code, {
      httpOnly: true,
      secure: new URL(req.url).protocol === "https:",
      sameSite: "lax",
      path: "/",
      maxAge: PARTNER_TERMS.cookieDays * 86_400,
    });
  }
  res.headers.set("cache-control", "no-store");
  res.headers.set("x-robots-tag", "noindex");
  return res;
}
