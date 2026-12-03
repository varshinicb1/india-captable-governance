import { sql } from "drizzle-orm";
import { bigint, boolean, index, integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import type { Db } from "@/db";
import { startups } from "@/db/schema";

/** A document in a company's file vault. Its bytes live in file_versions. */
export const storedFiles = pgTable(
  "stored_files",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    startupId: uuid("startup_id")
      .notNull()
      .references(() => startups.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    category: text("category").notNull(),
    description: text("description"),
    currentVersion: integer("current_version").notNull().default(1),
    legalHold: boolean("legal_hold").notNull().default(false),
    retentionUntil: timestamp("retention_until", { withTimezone: true }),
    createdBy: text("created_by").notNull(),
    createdById: text("created_by_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    deletedBy: text("deleted_by"),
    purgedAt: timestamp("purged_at", { withTimezone: true }),
  },
  (t) => [index("stored_files_startup_idx").on(t.startupId)],
);

/** One immutable uploaded revision of a stored file. */
export const fileVersions = pgTable(
  "file_versions",
  {
    id: uuid("id").primaryKey(),
    fileId: uuid("file_id")
      .notNull()
      .references(() => storedFiles.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    storageKey: text("storage_key").notNull(),
    originalName: text("original_name").notNull(),
    mimeType: text("mime_type").notNull(),
    sizeBytes: bigint("size_bytes", { mode: "number" }).notNull(),
    sha256: text("sha256").notNull(),
    scanEngine: text("scan_engine").notNull(),
    scanDetail: text("scan_detail").notNull(),
    uploadedBy: text("uploaded_by").notNull(),
    uploadedById: text("uploaded_by_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    purgedAt: timestamp("purged_at", { withTimezone: true }),
  },
  (t) => [index("file_versions_file_idx").on(t.fileId)],
);

export type StoredFileRow = typeof storedFiles.$inferSelect;
export type FileVersionRow = typeof fileVersions.$inferSelect;

const g = globalThis as unknown as { __fileTablesReady?: WeakMap<object, Promise<void>> };
const ready = (g.__fileTablesReady ??= new WeakMap());

/**
 * Creates the file tables if they do not exist. Kept as idempotent DDL (rather than a
 * numbered drizzle migration) so it can land alongside other schema work without
 * migration-journal conflicts.
 */
export function ensureFileTables(db: Db): Promise<void> {
  let p = ready.get(db);
  if (!p) {
    p = (async () => {
      await db.execute(sql`CREATE TABLE IF NOT EXISTS "stored_files" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
        "startup_id" uuid NOT NULL REFERENCES "startups"("id") ON DELETE CASCADE,
        "name" text NOT NULL,
        "category" text NOT NULL,
        "description" text,
        "current_version" integer DEFAULT 1 NOT NULL,
        "legal_hold" boolean DEFAULT false NOT NULL,
        "retention_until" timestamp with time zone,
        "created_by" text NOT NULL,
        "created_by_id" text,
        "created_at" timestamp with time zone DEFAULT now() NOT NULL,
        "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
        "deleted_at" timestamp with time zone,
        "deleted_by" text,
        "purged_at" timestamp with time zone
      )`);
      await db.execute(sql`CREATE INDEX IF NOT EXISTS "stored_files_startup_idx" ON "stored_files" ("startup_id")`);
      await db.execute(sql`CREATE TABLE IF NOT EXISTS "file_versions" (
        "id" uuid PRIMARY KEY NOT NULL,
        "file_id" uuid NOT NULL REFERENCES "stored_files"("id") ON DELETE CASCADE,
        "version" integer NOT NULL,
        "storage_key" text NOT NULL,
        "original_name" text NOT NULL,
        "mime_type" text NOT NULL,
        "size_bytes" bigint NOT NULL,
        "sha256" text NOT NULL,
        "scan_engine" text NOT NULL,
        "scan_detail" text NOT NULL,
        "uploaded_by" text NOT NULL,
        "uploaded_by_id" text,
        "created_at" timestamp with time zone DEFAULT now() NOT NULL,
        "purged_at" timestamp with time zone,
        CONSTRAINT "file_versions_file_version_uq" UNIQUE ("file_id", "version")
      )`);
      await db.execute(sql`CREATE INDEX IF NOT EXISTS "file_versions_file_idx" ON "file_versions" ("file_id")`);
    })().catch((err) => {
      ready.delete(db);
      throw err;
    });
    ready.set(db, p);
  }
  return p;
}
