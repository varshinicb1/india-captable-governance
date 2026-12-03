import fs from "node:fs";
import path from "node:path";
import { sql } from "drizzle-orm";
import { drizzle as drizzlePglite, type PgliteDatabase } from "drizzle-orm/pglite";
import { migrate as migratePglite } from "drizzle-orm/pglite/migrator";
import { getCircuitBreaker } from "@/lib/resilience/circuit-breaker";
import { metrics } from "@/lib/resilience/metrics";
import { logger } from "@/lib/logger";
import * as schema from "./schema";
import { ensureAccessTables } from "./access-ddl";

export type Db = PgliteDatabase<typeof schema>;

const g = globalThis as unknown as {
  __db?: Promise<Db>;
  __readDb?: Promise<Db | null>;
};

const replicaBreaker = getCircuitBreaker({
  name: "db-read-replica",
  failureThreshold: 3,
  cooldownMs: 30_000,
  halfOpenSuccesses: 1,
});

function resolveMigrationsFolder(): string {
  const local = path.join(process.cwd(), "drizzle");
  if (fs.existsSync(local)) return local;
  const fromStandalone = path.resolve(process.cwd(), "../../drizzle");
  if (fs.existsSync(fromStandalone)) return fromStandalone;
  return local;
}

async function ensureUserProfileColumns(db: Db) {
  await db.execute(sql`ALTER TABLE "workspace_users" ADD COLUMN IF NOT EXISTS "auth_provider" text NOT NULL DEFAULT 'password'`);
  await db.execute(sql`ALTER TABLE "workspace_users" ADD COLUMN IF NOT EXISTS "google_sub" text`);
  await db.execute(sql`ALTER TABLE "workspace_users" ADD COLUMN IF NOT EXISTS "avatar_url" text`);
  await db.execute(
    sql`ALTER TABLE "workspace_users" ADD COLUMN IF NOT EXISTS "firm_name" text NOT NULL DEFAULT 'Mehta & Kulkarni CA/CS Associates (Synthetic Demo)'`,
  );
}

/** True inside a Cloudflare Worker (OpenNext build). */
function onCloudflareWorkers(): boolean {
  return typeof navigator !== "undefined" && navigator.userAgent === "Cloudflare-Workers";
}

async function createPrimary(autoSeed: boolean): Promise<Db> {
  const onWorkers = onCloudflareWorkers();
  if (process.env.DATABASE_URL && (onWorkers || process.env.DB_DRIVER === "neon-http")) {
    // Workers have no local disk and cannot keep TCP pools across requests, so use Neon's
    // stateless HTTP driver. On Workers, migrations and seeding run at deploy time instead
    // (`npm run cf:migrate`, which sets DB_DRIVER=neon-http and runs this same path in Node).
    const { neon } = await import("@neondatabase/serverless");
    const { drizzle } = await import("drizzle-orm/neon-http");
    const db = drizzle(neon(process.env.DATABASE_URL), { schema }) as unknown as Db;
    // The HTTP driver can't run interactive transactions. For those, open a short-lived
    // WebSocket pool (a Worker can't reuse one across requests), run the transaction, close it.
    const url = process.env.DATABASE_URL;
    (db as unknown as { transaction: unknown }).transaction = async (fn: (tx: unknown) => Promise<unknown>) => {
      const { Pool } = await import("@neondatabase/serverless");
      const { drizzle: drizzleWs } = await import("drizzle-orm/neon-serverless");
      const pool = new Pool({ connectionString: url });
      try {
        return await drizzleWs(pool, { schema }).transaction(fn as never);
      } finally {
        await pool.end();
      }
    };
    if (!onWorkers) {
      const { migrate } = await import("drizzle-orm/neon-http/migrator");
      await migrate(db as never, { migrationsFolder: resolveMigrationsFolder() });
      await ensureUserProfileColumns(db);
      await ensureAccessTables(db);
      if (autoSeed) {
        const { seedIfEmpty } = await import("./seed");
        await seedIfEmpty(db);
      }
    }
    return db;
  }
  const migrationsFolder = resolveMigrationsFolder();
  if (process.env.DATABASE_URL) {
    const { Pool } = await import("pg");
    const { drizzle } = await import("drizzle-orm/node-postgres");
    const { migrate } = await import("drizzle-orm/node-postgres/migrator");
    const pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      max: Number(process.env.DB_POOL_MAX ?? 20),
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
    });
    const db = drizzle(pool, { schema });
    await migrate(db, { migrationsFolder });
    await ensureUserProfileColumns(db as unknown as Db);
    await ensureAccessTables(db as unknown as Db);
    if (autoSeed) {
      const { seedIfEmpty } = await import("./seed");
      await seedIfEmpty(db as unknown as Db);
    }
    return db as unknown as Db;
  }
  const { PGlite } = await import("@electric-sql/pglite");
  const dir = process.env.PGLITE_DIR ?? path.join(process.cwd(), ".data", "pglite");
  fs.mkdirSync(dir, { recursive: true });
  const client = new PGlite(dir);
  await client.waitReady;
  const db = drizzlePglite(client, { schema });
  await migratePglite(db, { migrationsFolder });
  await ensureUserProfileColumns(db);
  await ensureAccessTables(db);
  if (autoSeed) {
    const { seedIfEmpty } = await import("./seed");
    await seedIfEmpty(db);
  }
  return db;
}

async function createReplica(): Promise<Db | null> {
  if (!process.env.DATABASE_READ_REPLICA_URL) return null;
  const { Pool } = await import("pg");
  const { drizzle } = await import("drizzle-orm/node-postgres");
  const pool = new Pool({
    connectionString: process.env.DATABASE_READ_REPLICA_URL,
    max: Number(process.env.DB_REPLICA_POOL_MAX ?? 20),
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 3_000,
  });
  return drizzle(pool, { schema }) as unknown as Db;
}

/** Lazily opens primary DB (PGlite by default, PostgreSQL when DATABASE_URL is set), migrates, and auto-seeds if empty. */
export function getDb(options: { autoSeed?: boolean } = {}): Promise<Db> {
  const autoSeed = options.autoSeed ?? true;
  if (!g.__db) {
    g.__db = createPrimary(autoSeed).catch((err) => {
      g.__db = undefined;
      throw err;
    });
  }
  return g.__db;
}

/** Lazily opens optional PostgreSQL read-replica when DATABASE_READ_REPLICA_URL is configured. */
export function getReadReplicaDb(): Promise<Db | null> {
  if (!g.__readDb) {
    g.__readDb = createReplica();
  }
  return g.__readDb;
}

/**
 * Executes a read query against the configured PostgreSQL read-replica guarded by a 3-state circuit breaker,
 * failing over automatically to the primary database on error or open circuit.
 */
export async function withReadFailover<T>(query: (db: Db) => Promise<T>): Promise<T> {
  const primary = await getDb();
  const replica = await getReadReplicaDb();
  if (!replica) return query(primary);

  return replicaBreaker.execute(
    () => query(replica),
    (err) => {
      metrics.incDbReplicaFallback();
      logger.warn("Read replica failed; failing over to primary DB", {
        error: err instanceof Error ? err.message : String(err),
        circuitState: replicaBreaker.getState(),
      });
      return query(primary);
    },
  );
}

export async function checkDbHealth() {
  const t0 = performance.now();
  const primary = await getDb();
  await primary.execute(sql`SELECT 1`);
  const primaryLatencyMs = Math.round((performance.now() - t0) * 100) / 100;

  let replicaStatus: "not_configured" | "ok" | "degraded" = "not_configured";
  let replicaLatencyMs: number | null = null;
  if (process.env.DATABASE_READ_REPLICA_URL) {
    const t1 = performance.now();
    try {
      const replica = await getReadReplicaDb();
      if (replica) {
        await replica.execute(sql`SELECT 1`);
        replicaStatus = "ok";
        replicaLatencyMs = Math.round((performance.now() - t1) * 100) / 100;
      }
    } catch {
      replicaStatus = "degraded";
    }
  }

  return {
    mode: process.env.DATABASE_URL ? "postgresql" : "pglite-embedded",
    primary: { ok: true, latencyMs: primaryLatencyMs },
    replica: {
      configured: Boolean(process.env.DATABASE_READ_REPLICA_URL),
      status: replicaStatus,
      latencyMs: replicaLatencyMs,
      circuit: replicaBreaker.snapshot(),
    },
  };
}

export { schema };
