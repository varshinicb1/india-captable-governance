import { timingSafeEqual } from "node:crypto";
import { count } from "drizzle-orm";
import { checkDbHealth, getDb, schema } from "@/db";
import { metrics } from "@/lib/resilience/metrics";

export const dynamic = "force-dynamic";

/**
 * Prometheus metrics. With METRICS_TOKEN set, scrapers send "Authorization: Bearer <token>".
 * Without it, metrics are only served outside production.
 */
export async function GET(req: Request) {
  const expected = process.env.METRICS_TOKEN?.trim();
  if (expected) {
    const got = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
    const a = Buffer.from(got);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) return new Response("Not found", { status: 404 });
  } else if (process.env.NODE_ENV === "production") {
    return new Response("Not found", { status: 404 });
  }
  let startupsCount: number | undefined;
  let auditChainLength: number | undefined;
  let dbPrimaryLatencyMs: number | undefined;
  try {
    const [db, health] = await Promise.all([getDb(), checkDbHealth()]);
    dbPrimaryLatencyMs = health.primary.latencyMs;
    const [[stCount], [auCount]] = await Promise.all([
      db.select({ n: count() }).from(schema.startups),
      db.select({ n: count() }).from(schema.auditLogs),
    ]);
    startupsCount = Number(stCount?.n ?? 0);
    auditChainLength = Number(auCount?.n ?? 0);
  } catch {
    // Emit process & circuit metrics even if DB is temporarily unreachable
  }

  const body = metrics.renderPrometheus({ startupsCount, auditChainLength, dbPrimaryLatencyMs });
  return new Response(body, {
    status: 200,
    headers: {
      "content-type": "text/plain; version=0.0.4; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}
