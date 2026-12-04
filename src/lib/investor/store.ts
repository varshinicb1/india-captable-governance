import crypto from "node:crypto";
import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import {
  DEFAULT_MODE,
  INVESTOR_CATEGORIES,
  isAccessMode,
  type AccessMode,
  type InvestorCategory,
  type RequestStatus,
} from "./categories";

/**
 * Investor access records. Tables are created lazily with an `inv_` prefix (like `portal_` and
 * `capital_`), so this feature never edits the shared Drizzle schema. Each row hangs off a company
 * and goes when the company is deleted.
 */
let ready: Promise<void> | null = null;

export function ensureInvestorTables(): Promise<void> {
  if (!ready) {
    ready = (async () => {
      const db = await getDb();
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS "inv_rules" (
          "startup_id" uuid NOT NULL REFERENCES "startups"("id") ON DELETE CASCADE,
          "category" text NOT NULL,
          "mode" text NOT NULL,
          "updated_by" text NOT NULL,
          "updated_at" timestamptz NOT NULL DEFAULT now(),
          PRIMARY KEY ("startup_id", "category")
        )
      `);
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS "inv_requests" (
          "id" text PRIMARY KEY,
          "startup_id" uuid NOT NULL REFERENCES "startups"("id") ON DELETE CASCADE,
          "user_id" uuid NOT NULL REFERENCES "workspace_users"("id") ON DELETE CASCADE,
          "holder" text NOT NULL,
          "status" text NOT NULL,
          "note" text,
          "requested_at" timestamptz NOT NULL DEFAULT now(),
          "decided_at" timestamptz,
          "decided_by" text
        )
      `);
      await db.execute(sql`CREATE INDEX IF NOT EXISTS "inv_requests_startup_idx" ON "inv_requests" ("startup_id", "requested_at")`);
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS "inv_links" (
          "id" text PRIMARY KEY,
          "startup_id" uuid NOT NULL REFERENCES "startups"("id") ON DELETE CASCADE,
          "token_hash" text NOT NULL UNIQUE,
          "label" text NOT NULL,
          "created_by" text NOT NULL,
          "created_at" timestamptz NOT NULL DEFAULT now(),
          "expires_at" timestamptz NOT NULL,
          "revoked_at" timestamptz,
          "views" integer NOT NULL DEFAULT 0,
          "last_viewed_at" timestamptz
        )
      `);
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS "inv_shared_files" (
          "startup_id" uuid NOT NULL REFERENCES "startups"("id") ON DELETE CASCADE,
          "file_id" uuid NOT NULL,
          "kind" text NOT NULL,
          "shared_by" text NOT NULL,
          "shared_at" timestamptz NOT NULL DEFAULT now(),
          PRIMARY KEY ("startup_id", "file_id")
        )
      `);
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS "inv_auto_links" (
          "startup_id" uuid NOT NULL REFERENCES "startups"("id") ON DELETE CASCADE,
          "user_id" uuid NOT NULL REFERENCES "workspace_users"("id") ON DELETE CASCADE,
          "holder" text NOT NULL,
          "linked_at" timestamptz NOT NULL DEFAULT now(),
          PRIMARY KEY ("startup_id", "user_id")
        )
      `);
    })().catch((err) => {
      ready = null;
      throw err;
    });
  }
  return ready;
}

function rowsOf(res: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(res)) return res as Array<Record<string, unknown>>;
  if (res && typeof res === "object" && "rows" in res && Array.isArray((res as { rows: unknown }).rows)) {
    return (res as { rows: Array<Record<string, unknown>> }).rows;
  }
  return [];
}

const iso = (v: unknown): string | null => (v == null ? null : v instanceof Date ? v.toISOString() : new Date(String(v)).toISOString());

async function db() {
  await ensureInvestorTables();
  return getDb();
}

// Rules ----------------------------------------------------------------------------------------

export type Rules = Record<InvestorCategory, AccessMode>;

export async function getRules(startupId: string): Promise<Rules> {
  const d = await db();
  const res = await d.execute(sql`SELECT "category", "mode" FROM "inv_rules" WHERE "startup_id" = ${startupId}::uuid`);
  const out = Object.fromEntries(INVESTOR_CATEGORIES.map((c) => [c, DEFAULT_MODE])) as Rules;
  for (const r of rowsOf(res)) {
    const c = String(r.category) as InvestorCategory;
    if (c in out && isAccessMode(r.mode)) out[c] = r.mode;
  }
  return out;
}

export async function setRule(startupId: string, category: InvestorCategory, mode: AccessMode, by: string): Promise<void> {
  const d = await db();
  await d.execute(sql`
    INSERT INTO "inv_rules" ("startup_id", "category", "mode", "updated_by", "updated_at")
    VALUES (${startupId}::uuid, ${category}, ${mode}, ${by}, now())
    ON CONFLICT ("startup_id", "category") DO UPDATE SET "mode" = EXCLUDED."mode", "updated_by" = EXCLUDED."updated_by", "updated_at" = now()
  `);
}

// Access requests ------------------------------------------------------------------------------

export interface AccessRequest {
  id: string;
  startupId: string;
  userId: string;
  holder: string;
  status: RequestStatus;
  note: string | null;
  requestedAt: string;
  decidedAt: string | null;
  decidedBy: string | null;
}

function toRequest(r: Record<string, unknown>): AccessRequest {
  return {
    id: String(r.id),
    startupId: String(r.startup_id),
    userId: String(r.user_id),
    holder: String(r.holder),
    status: String(r.status) as RequestStatus,
    note: r.note ? String(r.note) : null,
    requestedAt: iso(r.requested_at)!,
    decidedAt: iso(r.decided_at),
    decidedBy: r.decided_by ? String(r.decided_by) : null,
  };
}

/** The newest request from one person at one company (their current standing). */
export async function latestRequest(startupId: string, userId: string): Promise<AccessRequest | null> {
  const d = await db();
  const res = await d.execute(sql`
    SELECT * FROM "inv_requests" WHERE "startup_id" = ${startupId}::uuid AND "user_id" = ${userId}::uuid
    ORDER BY "requested_at" DESC LIMIT 1
  `);
  const r = rowsOf(res)[0];
  return r ? toRequest(r) : null;
}

/** Newest request per person at one company, for the company's admins. */
export async function listCompanyRequests(startupId: string): Promise<AccessRequest[]> {
  const d = await db();
  const res = await d.execute(sql`SELECT * FROM "inv_requests" WHERE "startup_id" = ${startupId}::uuid ORDER BY "requested_at" DESC LIMIT 500`);
  const seen = new Set<string>();
  const out: AccessRequest[] = [];
  for (const r of rowsOf(res).map(toRequest)) {
    if (seen.has(r.userId)) continue;
    seen.add(r.userId);
    out.push(r);
  }
  return out;
}

export async function createRequest(input: { startupId: string; userId: string; holder: string; note: string | null }): Promise<AccessRequest> {
  const d = await db();
  const id = crypto.randomUUID();
  const res = await d.execute(sql`
    INSERT INTO "inv_requests" ("id", "startup_id", "user_id", "holder", "status", "note")
    VALUES (${id}, ${input.startupId}::uuid, ${input.userId}::uuid, ${input.holder}, 'pending', ${input.note})
    RETURNING *
  `);
  return toRequest(rowsOf(res)[0]!);
}

/** Approves, denies or revokes a person's newest request. Only touches rows of this company. */
export async function decideRequest(input: {
  startupId: string;
  requestId: string;
  status: Exclude<RequestStatus, "pending">;
  by: string;
}): Promise<AccessRequest | null> {
  const d = await db();
  const res = await d.execute(sql`
    UPDATE "inv_requests" SET "status" = ${input.status}, "decided_at" = now(), "decided_by" = ${input.by}
    WHERE "id" = ${input.requestId} AND "startup_id" = ${input.startupId}::uuid
    RETURNING *
  `);
  const r = rowsOf(res)[0];
  return r ? toRequest(r) : null;
}

// Share links ----------------------------------------------------------------------------------

export interface CapLink {
  id: string;
  startupId: string;
  label: string;
  createdBy: string;
  createdAt: string;
  expiresAt: string;
  revokedAt: string | null;
  views: number;
  lastViewedAt: string | null;
}

function toLink(r: Record<string, unknown>): CapLink {
  return {
    id: String(r.id),
    startupId: String(r.startup_id),
    label: String(r.label),
    createdBy: String(r.created_by),
    createdAt: iso(r.created_at)!,
    expiresAt: iso(r.expires_at)!,
    revokedAt: iso(r.revoked_at),
    views: Number(r.views ?? 0),
    lastViewedAt: iso(r.last_viewed_at),
  };
}

export const hashToken = (token: string) => crypto.createHash("sha256").update(token, "utf8").digest("hex");

/** Only the token's hash is stored: the full link is shown once, when it is made. */
export async function createLink(input: { startupId: string; label: string; days: number; by: string }): Promise<{ link: CapLink; token: string }> {
  const d = await db();
  const token = crypto.randomBytes(24).toString("base64url");
  const id = crypto.randomUUID();
  const expires = new Date(Date.now() + input.days * 86_400_000);
  const res = await d.execute(sql`
    INSERT INTO "inv_links" ("id", "startup_id", "token_hash", "label", "created_by", "expires_at")
    VALUES (${id}, ${input.startupId}::uuid, ${hashToken(token)}, ${input.label}, ${input.by}, ${expires.toISOString()}::timestamptz)
    RETURNING *
  `);
  return { link: toLink(rowsOf(res)[0]!), token };
}

export async function listLinks(startupId: string): Promise<CapLink[]> {
  const d = await db();
  const res = await d.execute(sql`SELECT * FROM "inv_links" WHERE "startup_id" = ${startupId}::uuid ORDER BY "created_at" DESC LIMIT 100`);
  return rowsOf(res).map(toLink);
}

export async function revokeLink(startupId: string, id: string): Promise<boolean> {
  const d = await db();
  const res = await d.execute(sql`
    UPDATE "inv_links" SET "revoked_at" = now() WHERE "id" = ${id} AND "startup_id" = ${startupId}::uuid AND "revoked_at" IS NULL RETURNING "id"
  `);
  return rowsOf(res).length > 0;
}

/** An active (not revoked, not expired) link for a token, or null. */
export async function findActiveLink(token: string): Promise<CapLink | null> {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return null;
  const d = await db();
  const res = await d.execute(sql`
    SELECT * FROM "inv_links" WHERE "token_hash" = ${hashToken(token)} AND "revoked_at" IS NULL AND "expires_at" > now() LIMIT 1
  `);
  const r = rowsOf(res)[0];
  return r ? toLink(r) : null;
}

export async function countLinkView(id: string): Promise<void> {
  const d = await db();
  await d.execute(sql`UPDATE "inv_links" SET "views" = "views" + 1, "last_viewed_at" = now() WHERE "id" = ${id}`);
}

// Shared files (MIS reports and other documents) -----------------------------------------------

export type SharedKind = "mis" | "document";

export interface SharedFile {
  fileId: string;
  kind: SharedKind;
  sharedBy: string;
  sharedAt: string;
}

export async function listSharedFiles(startupId: string): Promise<SharedFile[]> {
  const d = await db();
  const res = await d.execute(sql`SELECT * FROM "inv_shared_files" WHERE "startup_id" = ${startupId}::uuid ORDER BY "shared_at" DESC`);
  return rowsOf(res).map((r) => ({
    fileId: String(r.file_id),
    kind: (String(r.kind) === "mis" ? "mis" : "document") as SharedKind,
    sharedBy: String(r.shared_by),
    sharedAt: iso(r.shared_at)!,
  }));
}

export async function shareFile(startupId: string, fileId: string, kind: SharedKind, by: string): Promise<void> {
  const d = await db();
  await d.execute(sql`
    INSERT INTO "inv_shared_files" ("startup_id", "file_id", "kind", "shared_by")
    VALUES (${startupId}::uuid, ${fileId}::uuid, ${kind}, ${by})
    ON CONFLICT ("startup_id", "file_id") DO UPDATE SET "kind" = EXCLUDED."kind", "shared_by" = EXCLUDED."shared_by", "shared_at" = now()
  `);
}

export async function unshareFile(startupId: string, fileId: string): Promise<boolean> {
  const d = await db();
  const res = await d.execute(sql`DELETE FROM "inv_shared_files" WHERE "startup_id" = ${startupId}::uuid AND "file_id" = ${fileId}::uuid RETURNING "file_id"`);
  return rowsOf(res).length > 0;
}

export async function isFileShared(startupId: string, fileId: string): Promise<boolean> {
  const d = await db();
  const res = await d.execute(sql`SELECT 1 FROM "inv_shared_files" WHERE "startup_id" = ${startupId}::uuid AND "file_id" = ${fileId}::uuid LIMIT 1`);
  return rowsOf(res).length > 0;
}

// Automatic links (email match) ----------------------------------------------------------------

/** Companies this person was ever linked to automatically. A removed link is never re-created. */
export async function autoLinkedStartups(userId: string): Promise<Set<string>> {
  const d = await db();
  const res = await d.execute(sql`SELECT "startup_id" FROM "inv_auto_links" WHERE "user_id" = ${userId}::uuid`);
  return new Set(rowsOf(res).map((r) => String(r.startup_id)));
}

export async function recordAutoLink(startupId: string, userId: string, holder: string): Promise<boolean> {
  const d = await db();
  const res = await d.execute(sql`
    INSERT INTO "inv_auto_links" ("startup_id", "user_id", "holder") VALUES (${startupId}::uuid, ${userId}::uuid, ${holder})
    ON CONFLICT ("startup_id", "user_id") DO NOTHING RETURNING "startup_id"
  `);
  return rowsOf(res).length > 0;
}
