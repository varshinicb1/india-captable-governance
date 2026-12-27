import { inArray } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { listAccessibleStartupIds } from "@/lib/access/accounts";
import { requireDataSession } from "@/lib/access/guard";
import type { Permission } from "@/lib/access/rbac";
import { subscribeGovernanceEvents, type GovernanceEvent } from "@/lib/realtime/bus";
import { metrics } from "@/lib/resilience/metrics";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** What a person must be able to read to be told about each kind of event (summaries name holders and documents). */
const EVENT_PERMISSION: [prefix: string, perm: Permission][] = [
  ["startup.", "company:read"],
  ["instrument.", "captable:read"],
  ["captable.", "captable:read"],
  ["register.", "captable:read"],
  ["filing.", "filings:read"],
  ["draft.", "drafts:read"],
  ["link.", "documents:read"],
  ["audit.", "audit:read"],
  ["compliance.", "audit:read"],
];
const permissionFor = (type: string) => EVENT_PERMISSION.find(([prefix]) => type.startsWith(prefix))?.[1] ?? null;

/** Per permission, the slugs of companies this user can read, so the shared event bus never leaks activity. */
async function visibleSlugs(userId: string, blockedFirms: ReadonlySet<string>): Promise<Map<Permission, Set<string>>> {
  const perms = [...new Set(EVENT_PERMISSION.map(([, perm]) => perm))];
  const idSets = await Promise.all(perms.map((perm) => listAccessibleStartupIds(userId, perm, blockedFirms)));
  const ids = [...new Set(idSets.flatMap((s) => [...s]))];
  if (ids.length === 0) return new Map();
  const db = await getDb();
  const rows = await db.select({ id: schema.startups.id, slug: schema.startups.slug }).from(schema.startups).where(inArray(schema.startups.id, ids));
  return new Map(perms.map((perm, i) => [perm, new Set(rows.filter((r) => idSets[i]!.has(r.id)).map((r) => r.slug))]));
}

export async function GET(req: Request) {
  const g = await requireDataSession(req);
  if (!g.ok) return g.response;
  const userId = g.ctx.user.id;
  const { blockedFirms } = g.ctx;
  let slugs = await visibleSlugs(userId, blockedFirms);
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
        summary: "Connected to Stakethread live governance stream",
        actor: "system",
        ts: new Date().toISOString(),
      };
      send("governance", welcome);

      const unsub = subscribeGovernanceEvents((evt) => {
        if (Date.now() - slugsLoadedAt > 60_000) {
          slugsLoadedAt = Date.now();
          void visibleSlugs(userId, blockedFirms).then((s) => (slugs = s)).catch(() => {});
        }
        // Only company-scoped events the viewer may see; global events (sign-ins etc.) are never broadcast.
        const perm = permissionFor(evt.type);
        if (perm && evt.startupSlug && slugs.get(perm)?.has(evt.startupSlug)) send("governance", evt);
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
