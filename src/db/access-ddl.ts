import { sql } from "drizzle-orm";
import type { Db } from "./index";

/**
 * Idempotent DDL for accounts, memberships, invitations, auth tokens and sessions.
 * Applied at startup after the numbered drizzle migrations, so it can ship alongside other
 * branches that add their own migrations without colliding on the drizzle journal.
 */
export async function ensureAccessTables(db: Db): Promise<void> {
  const stmts = [
    sql`ALTER TABLE "firms" ADD COLUMN IF NOT EXISTS "kind" text NOT NULL DEFAULT 'practice'`,
    // The audit chain hashes startup_id. ON DELETE SET NULL rewrote it whenever a company (or a sample) was
    // deleted, so the whole platform's chain then read as "tampered". Audit rows keep the id they were written with.
    sql`ALTER TABLE "audit_logs" DROP CONSTRAINT IF EXISTS "audit_logs_startup_id_startups_id_fk"`,
    // Shared counters for sign-in lockouts and rate limits. Keys are SHA-256 hashes, never raw emails or IPs.
    sql`CREATE TABLE IF NOT EXISTS "auth_throttle" (
      "key" text PRIMARY KEY,
      "count" integer NOT NULL DEFAULT 0,
      "window_start" timestamptz NOT NULL DEFAULT now(),
      "locked_until" timestamptz,
      "updated_at" timestamptz NOT NULL DEFAULT now()
    )`,
    sql`CREATE INDEX IF NOT EXISTS "auth_throttle_updated_idx" ON "auth_throttle" ("updated_at")`,
    sql`ALTER TABLE "firms" ADD COLUMN IF NOT EXISTS "created_at" timestamptz NOT NULL DEFAULT now()`,
    sql`ALTER TABLE "firms" ADD COLUMN IF NOT EXISTS "deleted_at" timestamptz`,

    sql`ALTER TABLE "workspace_users" ADD COLUMN IF NOT EXISTS "email_verified_at" timestamptz`,
    sql`ALTER TABLE "workspace_users" ADD COLUMN IF NOT EXISTS "active_firm_id" uuid`,
    sql`ALTER TABLE "workspace_users" ADD COLUMN IF NOT EXISTS "title" text`,
    sql`ALTER TABLE "workspace_users" ADD COLUMN IF NOT EXISTS "phone" text`,
    sql`ALTER TABLE "workspace_users" ADD COLUMN IF NOT EXISTS "mfa_recovery_codes" jsonb NOT NULL DEFAULT '[]'::jsonb`,
    sql`ALTER TABLE "workspace_users" ADD COLUMN IF NOT EXISTS "last_login_at" timestamptz`,
    sql`ALTER TABLE "workspace_users" ADD COLUMN IF NOT EXISTS "deleted_at" timestamptz`,

    sql`CREATE TABLE IF NOT EXISTS "org_memberships" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      "firm_id" uuid NOT NULL REFERENCES "firms"("id") ON DELETE CASCADE,
      "user_id" uuid NOT NULL REFERENCES "workspace_users"("id") ON DELETE CASCADE,
      "role" text NOT NULL,
      "invited_by" uuid,
      "created_at" timestamptz NOT NULL DEFAULT now(),
      "updated_at" timestamptz NOT NULL DEFAULT now()
    )`,
    sql`CREATE UNIQUE INDEX IF NOT EXISTS "org_memberships_firm_user_uq" ON "org_memberships" ("firm_id", "user_id")`,
    sql`CREATE INDEX IF NOT EXISTS "org_memberships_user_idx" ON "org_memberships" ("user_id")`,

    sql`CREATE TABLE IF NOT EXISTS "company_memberships" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      "startup_id" uuid NOT NULL REFERENCES "startups"("id") ON DELETE CASCADE,
      "user_id" uuid NOT NULL REFERENCES "workspace_users"("id") ON DELETE CASCADE,
      "role" text NOT NULL,
      "holder_name" text,
      "invited_by" uuid,
      "created_at" timestamptz NOT NULL DEFAULT now(),
      "updated_at" timestamptz NOT NULL DEFAULT now()
    )`,
    sql`CREATE UNIQUE INDEX IF NOT EXISTS "company_memberships_startup_user_uq" ON "company_memberships" ("startup_id", "user_id")`,
    sql`CREATE INDEX IF NOT EXISTS "company_memberships_user_idx" ON "company_memberships" ("user_id")`,

    sql`CREATE TABLE IF NOT EXISTS "invitations" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      "firm_id" uuid NOT NULL REFERENCES "firms"("id") ON DELETE CASCADE,
      "startup_id" uuid REFERENCES "startups"("id") ON DELETE CASCADE,
      "email" text NOT NULL,
      "role" text NOT NULL,
      "holder_name" text,
      "token_hash" text NOT NULL UNIQUE,
      "invited_by" uuid NOT NULL,
      "expires_at" timestamptz NOT NULL,
      "accepted_at" timestamptz,
      "revoked_at" timestamptz,
      "created_at" timestamptz NOT NULL DEFAULT now()
    )`,
    sql`CREATE INDEX IF NOT EXISTS "invitations_firm_idx" ON "invitations" ("firm_id")`,
    sql`CREATE INDEX IF NOT EXISTS "invitations_email_idx" ON "invitations" ("email")`,

    sql`CREATE TABLE IF NOT EXISTS "auth_tokens" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      "user_id" uuid NOT NULL REFERENCES "workspace_users"("id") ON DELETE CASCADE,
      "purpose" text NOT NULL,
      "token_hash" text NOT NULL UNIQUE,
      "payload" jsonb NOT NULL DEFAULT '{}'::jsonb,
      "expires_at" timestamptz NOT NULL,
      "used_at" timestamptz,
      "created_at" timestamptz NOT NULL DEFAULT now()
    )`,
    sql`CREATE INDEX IF NOT EXISTS "auth_tokens_user_idx" ON "auth_tokens" ("user_id")`,

    sql`CREATE TABLE IF NOT EXISTS "user_sessions" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      "user_id" uuid NOT NULL REFERENCES "workspace_users"("id") ON DELETE CASCADE,
      "mfa_verified" boolean NOT NULL DEFAULT false,
      "ip_address" text,
      "user_agent" text,
      "auth_method" text NOT NULL DEFAULT 'password',
      "created_at" timestamptz NOT NULL DEFAULT now(),
      "last_seen_at" timestamptz NOT NULL DEFAULT now(),
      "expires_at" timestamptz NOT NULL,
      "revoked_at" timestamptz
    )`,
    sql`CREATE INDEX IF NOT EXISTS "user_sessions_user_idx" ON "user_sessions" ("user_id")`,
  ];
  for (const stmt of stmts) await db.execute(stmt);

  // Legacy data: the seeded demo operator becomes a demo-only account and owns any organisation that
  // has no members yet (data created before memberships existed). Real accounts are never auto-linked.
  await db.execute(
    sql`UPDATE "workspace_users" SET "auth_provider" = 'demo-seed', "email_verified_at" = COALESCE("email_verified_at", now())
        WHERE "email" = ${DEMO_SEED_EMAIL} AND "auth_provider" = 'password'`,
  );
  await db.execute(
    sql`INSERT INTO "org_memberships" ("firm_id", "user_id", "role")
        SELECT f."id", u."id", 'owner' FROM "firms" f CROSS JOIN "workspace_users" u
        WHERE u."email" = ${DEMO_SEED_EMAIL}
          AND NOT EXISTS (SELECT 1 FROM "org_memberships" m WHERE m."firm_id" = f."id")
        ON CONFLICT DO NOTHING`,
  );
}

export const DEMO_SEED_EMAIL = "cs.lead@sutraledger.demo";
