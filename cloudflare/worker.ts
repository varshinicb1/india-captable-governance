// Entry point for the Cloudflare Worker: turns away scanner traffic, then hands the request
// to the OpenNext build of the Next.js app (`npm run cf:build` writes .open-next/worker.js).
// @ts-expect-error: generated at build time
import handler from "../.open-next/worker.js";
import { isAllowedMethod, isScannerPath } from "./edge-filter";
import { cronToken } from "../src/lib/notifications/cron-token";

interface Env {
  SESSION_SECRET?: string;
  APP_BASE_URL?: string;
  NEXT_PUBLIC_SITE_URL?: string;
  WORKER_SELF_REFERENCE?: { fetch(req: Request): Promise<Response> };
}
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
  async fetch(request: Request, env: unknown, ctx: unknown) {
    if (!isAllowedMethod(request.method)) {
      return new Response(null, { status: 405 });
    }
    if (isScannerPath(new URL(request.url).pathname)) {
      return new Response("Not found", {
        status: 404,
        headers: { "cache-control": "public, max-age=3600", "x-content-type-options": "nosniff" },
      });
    }
    return handler.fetch(request, env, ctx);
  },
  async scheduled(_event: unknown, env: Env, ctx: Ctx) {
    ctx.waitUntil(runReminders(env));
  },
};
