import { NextResponse } from "next/server";
import { escapeHtml } from "@/lib/email/layout";
import { isUuid, verifyUnsubscribeToken } from "@/lib/email/quota";
import { logger } from "@/lib/logger";
import { getPrefs, savePrefs } from "@/lib/notifications/store";
import { clientIpFromRequest } from "@/lib/security/auth";
import { consumeRateLimit } from "@/lib/security/throttle";

export const dynamic = "force-dynamic";

/**
 * Unsubscribe from optional emails (reminders, activity, investor updates, reports).
 *
 * The link carries the user id and an HMAC of it, so it works without signing in, and it can only do one
 * thing: switch that one user's email alerts off. GET shows a confirm button (mail scanners that open links
 * must not unsubscribe people); POST does it, which is also what Gmail/Apple Mail's one-click
 * "Unsubscribe" sends (RFC 8058). Security and sign-in emails are not affected.
 */

const HEADERS = { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex" };

function page(title: string, body: string, status = 200) {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><title>${escapeHtml(title)} · Stakethread</title>
<style>body{margin:0;background:#ece9e2;color:#1b2733;font:16px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI",Inter,Roboto,sans-serif;display:grid;place-items:center;min-height:100vh;padding:16px;box-sizing:border-box}
main{max-width:440px;width:100%;background:rgba(255,255,255,.78);-webkit-backdrop-filter:blur(20px);backdrop-filter:blur(20px);border:1px solid rgba(27,39,51,.08);border-radius:22px;padding:28px;box-shadow:0 12px 32px rgba(27,39,51,.08)}
h1{font-size:21px;margin:0 0 10px}p{margin:0 0 14px;color:#3d434a}button,a.b{display:inline-block;background:#1b2733;color:#fff;border:0;border-radius:999px;padding:12px 22px;font:600 15px/1 inherit;cursor:pointer;text-decoration:none}
img{width:72px;height:72px;display:block;margin-bottom:8px}
@media (prefers-color-scheme:dark){body{background:#141618;color:#ece9e2}main{background:rgba(30,33,36,.8);border-color:#2b2f34}p{color:#b7bcc2}button,a.b{background:#ece9e2;color:#1b2733}}</style></head>
<body><main><img src="/email/dhaagu-think.png" alt="">${body}</main></body></html>`;
  return new NextResponse(html, { status, headers: HEADERS });
}

function invalid() {
  return page("Link not valid", `<h1>This link isn't valid</h1><p>It may have been cut off. You can change which emails you get under Account → Notifications.</p><a class="b" href="/account#notifications">Open settings</a>`, 400);
}

function params(req: Request) {
  const url = new URL(req.url);
  return { u: url.searchParams.get("u") ?? "", t: url.searchParams.get("t") ?? "" };
}

export async function GET(req: Request) {
  const { u, t } = params(req);
  if (!isUuid(u) || !verifyUnsubscribeToken(u, t)) return invalid();
  const action = `/api/notifications/unsubscribe?u=${encodeURIComponent(u)}&t=${encodeURIComponent(t)}`;
  return page(
    "Stop reminder emails",
    `<h1>Stop reminder emails?</h1><p>You'll stop getting deadline reminders, team activity, investor updates and reports by email. They still show in the app. Sign-in, security and signing emails always come through.</p>
<form method="post" action="${escapeHtml(action)}"><button type="submit">Stop these emails</button></form>`,
  );
}

export async function POST(req: Request) {
  try {
    const rl = await consumeRateLimit(`unsubscribe:${clientIpFromRequest(req)}`, 30, 60 * 60_000);
    if (!rl.allowed) return page("Try again later", `<h1>Too many tries</h1><p>Please try again in a little while.</p>`, 429);
    const { u, t } = params(req);
    if (!isUuid(u) || !verifyUnsubscribeToken(u, t)) return invalid();
    const prefs = await getPrefs(u);
    if (prefs.email) await savePrefs(u, { inApp: prefs.inApp, email: false, push: prefs.push, leadDays: prefs.leadDays });
    return page(
      "Unsubscribed",
      `<h1>Done. No more reminder emails.</h1><p>You'll still see alerts in the app. Changed your mind? Turn email back on any time.</p><a class="b" href="/account#notifications">Email settings</a>`,
    );
  } catch (err) {
    logger.error("Unsubscribe failed", { error: err instanceof Error ? err.message : String(err) });
    return page("Something went wrong", `<h1>That didn't work</h1><p>Please try again, or switch email off under Account → Notifications.</p>`, 500);
  }
}
