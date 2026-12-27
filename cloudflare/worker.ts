// Entry point for the Cloudflare Worker: turns away scanner traffic, then hands the request
// to the OpenNext build of the Next.js app (`npm run cf:build` writes .open-next/worker.js).
// @ts-expect-error: generated at build time
import handler from "../.open-next/worker.js";
import { friendlyRedirect, installScriptPath, isAllowedMethod, isLegacyHost, isScannerPath } from "./edge-filter";
import { cronToken } from "../src/lib/notifications/cron-token";
import { handleBackupRequest, runBackup, type BackupEnv } from "./backup";
import { runWatchdog, WATCHDOG_CRON, type WatchdogEnv } from "./watchdog";

export { BooksSessions } from "./books-sessions";

interface Env extends BackupEnv, WatchdogEnv {
  CANONICAL_HOST?: string;
  SESSION_SECRET?: string;
  APP_BASE_URL?: string;
  NEXT_PUBLIC_SITE_URL?: string;
  WORKER_SELF_REFERENCE?: { fetch(req: Request): Promise<Response> };
}
const BACKUP_CRON = "0 21 * * *";

interface Ctx {
  waitUntil(p: Promise<unknown>): void;
}

/** Daily reminders: calls the app's cron route in small batches until every user is done (max 10 calls). */
async function runReminders(env: Env): Promise<void> {
  const token = await cronToken(env.SESSION_SECRET);
  if (!token) return;
  const origin = (env.APP_BASE_URL || env.NEXT_PUBLIC_SITE_URL || "https://localhost").replace(/\/+$/, "");
  for (let i = 0; i < 10; i++) {
    const req = new Request(`${origin}/api/notifications/cron`, { method: "POST", headers: { authorization: `Bearer ${token}` } });
    // The service binding runs each batch as its own invocation, with its own CPU budget.
    const res = env.WORKER_SELF_REFERENCE ? await env.WORKER_SELF_REFERENCE.fetch(req) : await fetch(req);
    if (!res.ok) {
      console.warn("reminder batch failed", res.status);
      return;
    }
    const body = (await res.json().catch(() => ({}))) as { more?: boolean };
    if (!body.more) return;
  }
}

export default {
  async fetch(request: Request, env: Env, ctx: unknown) {
    // Page views on old addresses (workers.dev and the pre-rename sutraledger.mldynamic.com) move to the
    // canonical domain. API calls, webhooks and form posts keep working there, so nothing in flight breaks.
    const url = new URL(request.url);
    const canonical = env.CANONICAL_HOST?.trim();
    if (canonical && isLegacyHost(url.hostname, canonical) && (request.method === "GET" || request.method === "HEAD") && !url.pathname.startsWith("/api/")) {
      url.hostname = canonical;
      url.port = "";
      url.protocol = "https:";
      return Response.redirect(url.toString(), 301);
    }
    if (!isAllowedMethod(request.method)) {
      return new Response(null, { status: 405 });
    }
    if (isScannerPath(new URL(request.url).pathname)) {
      return new Response("Not found", {
        status: 404,
        headers: { "cache-control": "public, max-age=3600", "x-content-type-options": "nosniff" },
      });
    }
    if (request.method === "GET" || request.method === "HEAD") {
      const target = friendlyRedirect(url.pathname);
      if (target) return Response.redirect(new URL(target, url.origin).toString(), 301);
    }
    const installer = request.method === "GET" || request.method === "HEAD" ? installScriptPath(url.pathname) : null;
    if (installer) {
      const target = new URL(url.toString());
      target.pathname = installer;
      return handler.fetch(new Request(target.toString(), request), env, ctx);
    }
    if (url.pathname.startsWith("/__internal/")) {
      const internal = await handleBackupRequest(request, env);
      if (internal) return internal;
    }
    return handler.fetch(request, env, ctx);
  },
  async scheduled(event: { cron?: string }, env: Env, ctx: Ctx) {
    // "0 21 * * *" (02:30 IST) is the nightly backup, "41 * * * *" the hourly watchdog; the other cron is the 08:00 IST reminders.
    if (event?.cron === WATCHDOG_CRON) {
      ctx.waitUntil(runWatchdog(env).then((r) => r.problems.length && console.warn("watchdog", JSON.stringify(r))));
      return;
    }
    if (event?.cron === BACKUP_CRON) {
      ctx.waitUntil(runBackup(env).then((r) => console.log("backup", JSON.stringify(r))));
      return;
    }
    ctx.waitUntil(runReminders(env));
  },
};
