import fs from "node:fs";
import path from "node:path";
import { drizzle as drizzlePglite, type PgliteDatabase } from "drizzle-orm/pglite";
import { migrate as migratePglite } from "drizzle-orm/pglite/migrator";
import * as schema from "./schema";

export type Db = PgliteDatabase<typeof schema>;

const g = globalThis as unknown as { __db?: Promise<Db>; __dbSeeded?: boolean };

async function create(autoSeed: boolean): Promise<Db> {
  const migrationsFolder = path.join(process.cwd(), "drizzle");
  if (process.env.DATABASE_URL) {
    const { Pool } = await import("pg");
    const { drizzle } = await import("drizzle-orm/node-postgres");
    const { migrate } = await import("drizzle-orm/node-postgres/migrator");
    const db = drizzle(new Pool({ connectionString: process.env.DATABASE_URL }), { schema });
    await migrate(db, { migrationsFolder });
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
  const db = drizzlePglite(client, { schema });
  await migratePglite(db, { migrationsFolder });
  if (autoSeed) {
    const { seedIfEmpty } = await import("./seed");
    await seedIfEmpty(db);
  }
  return db;
}

/** Lazily opens the DB (PGlite by default, PostgreSQL when DATABASE_URL is set), migrates, and seeds if empty. */
export function getDb(options: { autoSeed?: boolean } = {}): Promise<Db> {
  const autoSeed = options.autoSeed ?? true;
  if (!g.__db) {
    g.__db = create(autoSeed);
  }
  return g.__db;
}

export { schema };
