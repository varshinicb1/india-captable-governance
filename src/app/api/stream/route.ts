import { inArray } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { listAccessibleStartupIds } from "@/lib/access/accounts";
import { requireSession } from "@/lib/access/guard";
import { subscribeGovernanceEvents, type GovernanceEvent } from "@/lib/realtime/bus";
import { metrics } from "@/lib/resilience/metrics";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Slugs of companies this user can read, so the shared event bus never leaks other tenants' activity. */
async function visibleSlugs(userId: string): Promise<Set<string>> {
  const ids = [...(await listAccessibleStartupIds(userId))];
  if (ids.length === 0) return new Set();
  const db = await getDb();
  const rows = await db.select({ slug: schema.startups.slug }).from(schema.startups).where(inArray(schema.startups.id, ids));
  return new Set(rows.map((r) => r.slug));
}

export async function GET(req: Request) {
  const g = await requireSession(req);
  if (!g.ok) return g.response;
  const userId = g.ctx.user.id;
  let slugs = await visibleSlugs(userId);
  let slugsLoadedAt = Date.now();
  const encoder = new TextEncoder();
  let cleanup: (() => void) | null = null;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      metrics.incSseConn(1);
      const send = (event: string, data: unknown) => {
        try {
          controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
        } catch {
          // Stream already closed
        }
      };

      const welcome: GovernanceEvent = {
        id: `conn-${Date.now()}`,
        type: "connected",
        summary: "Connected to SutraLedger live governance stream",
        actor: "system",
        ts: new Date().toISOString(),
      };
      send("governance", welcome);

      const unsub = subscribeGovernanceEvents((evt) => {
        if (Date.now() - slugsLoadedAt > 60_000) {
          slugsLoadedAt = Date.now();
          void visibleSlugs(userId).then((s) => (slugs = s)).catch(() => {});
        }
        // Only company-scoped events the viewer may see; global events (sign-ins etc.) are never broadcast.
        if (evt.startupSlug && slugs.has(evt.startupSlug)) send("governance", evt);
      });
      const heartbeat = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(`: heartbeat ${Date.now()}\n\n`));
        } catch {
          // Ignore closed stream
        }
      }, 20_000);

      cleanup = () => {
        unsub();
        clearInterval(heartbeat);
        metrics.incSseConn(-1);
        try {
          controller.close();
        } catch {
          // Already closed
        }
      };

      req.signal.addEventListener("abort", () => {
        cleanup?.();
        cleanup = null;
      });
    },
    cancel() {
      cleanup?.();
      cleanup = null;
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
      "x-accel-buffering": "no",
    },
  });
}
