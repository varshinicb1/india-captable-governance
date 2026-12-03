import crypto from "node:crypto";
import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { ensureSecurityTables, iso, newId, rowsOf } from "./store";

/**
 * Bearer tokens for machines: organisation API keys ("stk_live_…") and personal calendar feed tokens
 * ("stk_cal_…"). Each has 256 bits of randomness, so a plain SHA-256 is enough to store it: the raw
 * token is shown once and never kept.
 */

export type TokenKind = "api" | "cal";

export const API_SCOPES = ["companies:read", "captable:read", "compliance:read"] as const;
export type ApiScope = (typeof API_SCOPES)[number];

export const API_SCOPE_LABEL: Record<ApiScope, string> = {
  "companies:read": "Company list and profile",
  "captable:read": "Cap table and share ledger",
  "compliance:read": "Compliance deadlines",
};

const PREFIX: Record<TokenKind, string> = { api: "stk_live_", cal: "stk_cal_" };
const MAX_API_KEYS_PER_ORG = 10;

export const hashToken = (token: string) => crypto.createHash("sha256").update(token, "utf8").digest("hex");

export function generateToken(kind: TokenKind): string {
  return `${PREFIX[kind]}${crypto.randomBytes(32).toString("base64url")}`;
}

export function looksLikeToken(kind: TokenKind, token: string): boolean {
  return token.startsWith(PREFIX[kind]) && /^[A-Za-z0-9_-]{40,80}$/.test(token);
}

export interface TokenRow {
  id: string;
  kind: TokenKind;
  firmId: string | null;
  userId: string;
  name: string;
  prefix: string;
  scopes: string[];
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
}

function toRow(r: Record<string, unknown>): TokenRow {
  return {
    id: String(r.id),
    kind: String(r.kind) as TokenKind,
    firmId: r.firm_id ? String(r.firm_id) : null,
    userId: String(r.user_id),
    name: String(r.name ?? ""),
    prefix: String(r.prefix),
    scopes: Array.isArray(r.scopes) ? (r.scopes as string[]) : typeof r.scopes === "string" ? (JSON.parse(r.scopes) as string[]) : [],
    createdAt: iso(r.created_at)!,
    lastUsedAt: iso(r.last_used_at),
    revokedAt: iso(r.revoked_at),
  };
}

export async function createApiKey(params: { firmId: string; userId: string; name: string; scopes: ApiScope[] }): Promise<{ row: TokenRow; token: string }> {
  await ensureSecurityTables();
  const db = await getDb();
  const active = rowsOf(
    await db.execute(sql`SELECT count(*)::int AS n FROM "sec_tokens" WHERE "kind" = 'api' AND "firm_id" = ${params.firmId}::uuid AND "revoked_at" IS NULL`),
  );
  if (Number(active[0]?.n ?? 0) >= MAX_API_KEYS_PER_ORG) throw new TokenLimitError(`An organisation can have up to ${MAX_API_KEYS_PER_ORG} active keys. Revoke one first.`);
  const token = generateToken("api");
  const id = newId("key");
  const scopes = [...new Set(params.scopes)];
  const rows = rowsOf(
    await db.execute(sql`
      INSERT INTO "sec_tokens" ("id", "kind", "firm_id", "user_id", "name", "prefix", "token_hash", "scopes")
      VALUES (${id}, 'api', ${params.firmId}::uuid, ${params.userId}::uuid, ${params.name}, ${token.slice(0, 14)}, ${hashToken(token)}, ${JSON.stringify(scopes)}::jsonb)
      RETURNING *`),
  );
  return { row: toRow(rows[0]!), token };
}

export class TokenLimitError extends Error {}

export async function listApiKeys(firmId: string): Promise<TokenRow[]> {
  await ensureSecurityTables();
  const db = await getDb();
  return rowsOf(
    await db.execute(sql`SELECT * FROM "sec_tokens" WHERE "kind" = 'api' AND "firm_id" = ${firmId}::uuid ORDER BY "revoked_at" IS NOT NULL, "created_at" DESC LIMIT 50`),
  ).map(toRow);
}

/** Revokes a key only inside the given organisation, so one org can never revoke another's key. */
export async function revokeApiKey(firmId: string, id: string): Promise<boolean> {
  await ensureSecurityTables();
  const db = await getDb();
  const rows = rowsOf(
    await db.execute(sql`UPDATE "sec_tokens" SET "revoked_at" = now() WHERE "id" = ${id} AND "kind" = 'api' AND "firm_id" = ${firmId}::uuid AND "revoked_at" IS NULL RETURNING "id"`),
  );
  return rows.length > 0;
}

/** Looks up an active token by its raw value. Records last use at most once a minute. */
export async function findActiveToken(kind: TokenKind, token: string): Promise<TokenRow | null> {
  if (!looksLikeToken(kind, token)) return null;
  await ensureSecurityTables();
  const db = await getDb();
  const rows = rowsOf(
    await db.execute(sql`SELECT * FROM "sec_tokens" WHERE "token_hash" = ${hashToken(token)} AND "kind" = ${kind} AND "revoked_at" IS NULL LIMIT 1`),
  );
  if (!rows[0]) return null;
  const row = toRow(rows[0]);
  if (!row.lastUsedAt || Date.now() - Date.parse(row.lastUsedAt) > 60_000) {
    await db.execute(sql`UPDATE "sec_tokens" SET "last_used_at" = now() WHERE "id" = ${row.id}`).catch(() => undefined);
  }
  return row;
}

// ─── Personal calendar feed (one active token per user) ──────────────────────────────────────────

export async function getCalendarFeed(userId: string): Promise<TokenRow | null> {
  await ensureSecurityTables();
  const db = await getDb();
  const rows = rowsOf(
    await db.execute(sql`SELECT * FROM "sec_tokens" WHERE "kind" = 'cal' AND "user_id" = ${userId}::uuid AND "revoked_at" IS NULL ORDER BY "created_at" DESC LIMIT 1`),
  );
  return rows[0] ? toRow(rows[0]) : null;
}

/** Creates a new feed link and retires any old one (so a leaked link can be replaced). */
export async function rotateCalendarFeed(userId: string): Promise<{ row: TokenRow; token: string }> {
  await ensureSecurityTables();
  const db = await getDb();
  await db.execute(sql`UPDATE "sec_tokens" SET "revoked_at" = now() WHERE "kind" = 'cal' AND "user_id" = ${userId}::uuid AND "revoked_at" IS NULL`);
  const token = generateToken("cal");
  const rows = rowsOf(
    await db.execute(sql`
      INSERT INTO "sec_tokens" ("id", "kind", "firm_id", "user_id", "name", "prefix", "token_hash", "scopes")
      VALUES (${newId("cal")}, 'cal', NULL, ${userId}::uuid, 'Calendar feed', ${token.slice(0, 12)}, ${hashToken(token)}, '[]'::jsonb)
      RETURNING *`),
  );
  return { row: toRow(rows[0]!), token };
}

export async function revokeCalendarFeed(userId: string): Promise<void> {
  await ensureSecurityTables();
  const db = await getDb();
  await db.execute(sql`UPDATE "sec_tokens" SET "revoked_at" = now() WHERE "kind" = 'cal' AND "user_id" = ${userId}::uuid AND "revoked_at" IS NULL`);
}

/** Signs out machines too: used when an account is deleted. */
export async function revokeAllTokensForUser(userId: string): Promise<void> {
  await ensureSecurityTables();
  const db = await getDb();
  await db.execute(sql`UPDATE "sec_tokens" SET "revoked_at" = now() WHERE "user_id" = ${userId}::uuid AND "revoked_at" IS NULL`);
}
