import crypto from "node:crypto";
import { sql } from "drizzle-orm";
import { getDb } from "@/db";

/**
 * Tables for organisation security settings, API keys, calendar feed tokens, outgoing webhooks and
 * DPDP privacy records. Created lazily with a `sec_` prefix, like the ops and capital tables, so this
 * group never edits the shared Drizzle schema.
 */
let ready: Promise<void> | null = null;

export function ensureSecurityTables(): Promise<void> {
  if (!ready) {
    ready = (async () => {
      const db = await getDb();
      // API keys and calendar feed tokens. Only a SHA-256 hash of each token is stored.
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS "sec_tokens" (
          "id" text PRIMARY KEY,
          "kind" text NOT NULL,
          "firm_id" uuid,
          "user_id" uuid NOT NULL,
          "name" text NOT NULL DEFAULT '',
          "prefix" text NOT NULL,
          "token_hash" text NOT NULL UNIQUE,
          "scopes" jsonb NOT NULL DEFAULT '[]'::jsonb,
          "created_at" timestamptz NOT NULL DEFAULT now(),
          "last_used_at" timestamptz,
          "revoked_at" timestamptz
        )
      `);
      await db.execute(sql`CREATE INDEX IF NOT EXISTS "sec_tokens_owner_idx" ON "sec_tokens" ("kind", "firm_id", "user_id")`);
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS "sec_org_policy" (
          "firm_id" uuid PRIMARY KEY,
          "require_mfa" boolean NOT NULL DEFAULT false,
          "ip_allowlist" jsonb NOT NULL DEFAULT '[]'::jsonb,
          "updated_by" text NOT NULL DEFAULT '',
          "updated_at" timestamptz NOT NULL DEFAULT now()
        )
      `);
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS "sec_webhooks" (
          "id" text PRIMARY KEY,
          "firm_id" uuid NOT NULL,
          "url" text NOT NULL,
          "secret_enc" text NOT NULL,
          "events" jsonb NOT NULL DEFAULT '["*"]'::jsonb,
          "created_by" text NOT NULL DEFAULT '',
          "created_at" timestamptz NOT NULL DEFAULT now(),
          "disabled_at" timestamptz,
          "failures" integer NOT NULL DEFAULT 0,
          "last_status" integer,
          "last_delivery_at" timestamptz
        )
      `);
      await db.execute(sql`CREATE INDEX IF NOT EXISTS "sec_webhooks_firm_idx" ON "sec_webhooks" ("firm_id")`);
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS "sec_privacy_requests" (
          "id" text PRIMARY KEY,
          "startup_id" uuid NOT NULL,
          "kind" text NOT NULL,
          "subject_name" text NOT NULL,
          "subject_email" text,
          "details" text NOT NULL DEFAULT '',
          "status" text NOT NULL DEFAULT 'open',
          "received_on" text NOT NULL,
          "due_on" text NOT NULL,
          "resolved_on" text,
          "resolution" text,
          "created_by" text NOT NULL DEFAULT '',
          "created_at" timestamptz NOT NULL DEFAULT now()
        )
      `);
      await db.execute(sql`CREATE INDEX IF NOT EXISTS "sec_privacy_requests_startup_idx" ON "sec_privacy_requests" ("startup_id", "received_on")`);
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS "sec_consents" (
          "id" text PRIMARY KEY,
          "startup_id" uuid NOT NULL,
          "subject_name" text NOT NULL,
          "subject_email" text,
          "notice_version" text NOT NULL,
          "purposes" jsonb NOT NULL DEFAULT '[]'::jsonb,
          "method" text NOT NULL,
          "evidence" text,
          "given_on" text NOT NULL,
          "withdrawn_on" text,
          "recorded_by" text NOT NULL DEFAULT '',
          "created_at" timestamptz NOT NULL DEFAULT now()
        )
      `);
      await db.execute(sql`CREATE INDEX IF NOT EXISTS "sec_consents_startup_idx" ON "sec_consents" ("startup_id", "subject_name")`);
    })().catch((err) => {
      ready = null;
      throw err;
    });
  }
  return ready;
}

export function rowsOf(res: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(res)) return res as Array<Record<string, unknown>>;
  if (res && typeof res === "object" && "rows" in res && Array.isArray((res as { rows: unknown }).rows)) {
    return (res as { rows: Array<Record<string, unknown>> }).rows;
  }
  return [];
}

export const newId = (prefix: string) => `${prefix}_${crypto.randomBytes(12).toString("hex")}`;

export const iso = (v: unknown): string | null => (v == null ? null : v instanceof Date ? v.toISOString() : new Date(String(v)).toISOString());
