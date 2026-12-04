import { NextResponse } from "next/server";
import { clearSessionCookie, getActiveSessionFromRequest, revokeSession } from "@/lib/security/auth";
import { recordAudit } from "@/lib/audit/trail";

/**
 * Signs the current session out: revokes it server-side (so a copied cookie stops working too),
 * clears the cookie and records the sign-out with IP and network on the audit trail.
 * A plain HTML form post (no JavaScript) is redirected to the sign-in page.
 */
export async function POST(req: Request) {
  const session = await getActiveSessionFromRequest(req);
  if (session?.sid) {
    await revokeSession(session.sid, session.userId);
    await recordAudit(
      req,
      { userId: session.userId, name: session.name, email: session.email, session: { sid: session.sid } },
      {
        action: "auth.logout",
        category: "auth",
        resourceType: "workspace_user",
        resourceId: session.userId,
        summary: `${session.name} signed out`,
      },
    );
  }
  const wantsHtml = (req.headers.get("content-type") ?? "").includes("application/x-www-form-urlencoded");
  const res = wantsHtml
    ? NextResponse.redirect(new URL("/auth?signedOut=1", req.url), 303)
    : NextResponse.json({ ok: true });
  res.headers.set("set-cookie", clearSessionCookie());
  res.headers.set("cache-control", "no-store");
  // Ask the browser to drop cached pages for this site, so Back doesn't show signed-in screens.
  res.headers.set("clear-site-data", '"cache"');
  return res;
}
