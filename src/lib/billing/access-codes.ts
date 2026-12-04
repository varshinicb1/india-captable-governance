import crypto from "node:crypto";
import { sql } from "drizzle-orm";
import type { Db } from "@/db";
import { canonicalPlanCode, type PlanCode } from "./catalog";
import { COMP_ALLOWLIST_COMPANIES, COMP_ALLOWLIST_PLAN } from "./comp-allowlist";
import { ensureBillingSchema, rowsOf, setComp, type Executor } from "./store";

/**
 * Access codes: anyone can sign up, and whoever enters a valid code gets full access
 * (the same top plan as the comp allowlist) without the 3-day trial lock.
 *
 * Only a SHA-256 hash of each code is stored, never the code itself, so the database
 * (or a backup of it) can't be used to read codes back. Codes are ~98 bits of
 * randomness, so a fast hash is enough; brute force is also rate limited at the routes.
 * Each code can have an expiry, a maximum number of uses, and can be revoked. Revoking
 * a code stops new redemptions; workspaces that already redeemed it keep access unless
 * `revokeAccessCode(..., { removeAccess: true })` is used.
 *
 * Tables are created with idempotent DDL on first use, like the rest of billing.
 */

const ALPHABET = "ABCDEFGHJKMNPQRSTVWXYZ23456789"; // no 0/O, 1/I/L, U
const BODY_LENGTH = 20;
const PREFIX = "ST";
const HASH_DOMAIN = "stakethread-access-code:v1:";

export interface AccessCodeRow {
  id: string;
  label: string;
  plan: PlanCode;
  companies: number;
  compDays: number | null;
  maxUses: number | null;
  uses: number;
  expiresAt: Date | null;
  revokedAt: Date | null;
  createdAt: Date;
}

export type RedeemResult =
  | { ok: true; alreadyRedeemed: boolean; plan: PlanCode; companies: number; until: Date | null; codeId: string }
  | { ok: false; reason: "invalid" };

/** A new random code, e.g. ST-ABCDE-FGHJK-MNPQR-STVWX. */
export function generateAccessCode(): string {
  const out: string[] = [];
  while (out.length < BODY_LENGTH) {
    for (const b of crypto.randomBytes(32)) {
      // Rejection sampling keeps every character equally likely.
      if (b < 240 && out.length < BODY_LENGTH) out.push(ALPHABET[b % ALPHABET.length]!);
    }
  }
  const body = out.join("");
  return `${PREFIX}-${body.slice(0, 5)}-${body.slice(5, 10)}-${body.slice(10, 15)}-${body.slice(15, 20)}`;
}

/** Case, spaces and dashes don't matter; the "ST" prefix is optional when typing. */
export function normalizeAccessCode(raw: string): string | null {
  let s = String(raw ?? "").toUpperCase().replace(/[\s\-_.]/g, "");
  if (s.length === BODY_LENGTH) s = PREFIX + s;
  if (s.length !== PREFIX.length + BODY_LENGTH || !s.startsWith(PREFIX)) return null;
  const body = s.slice(PREFIX.length);
  for (const ch of body) if (!ALPHABET.includes(ch)) return null;
  return s;
}

export function hashAccessCode(normalized: string): string {
  return crypto.createHash("sha256").update(HASH_DOMAIN + normalized).digest("hex");
}

function sameHash(a: string, b: string): boolean {
  const x = Buffer.from(a, "hex");
  const y = Buffer.from(b, "hex");
  return x.length === y.length && x.length > 0 && crypto.timingSafeEqual(x, y);
}

const ready = new WeakMap<object, Promise<void>>();

export function ensureAccessCodeSchema(db: Executor): Promise<void> {
  let p = ready.get(db);
  if (!p) {
    p = (async () => {
      await db.execute(sql`CREATE TABLE IF NOT EXISTS "access_codes" (
        "id" text PRIMARY KEY,
        "code_hash" text NOT NULL UNIQUE,
        "label" text NOT NULL DEFAULT '',
        "plan_code" text NOT NULL,
        "companies" integer NOT NULL,
        "comp_days" integer,
        "max_uses" integer,
        "uses" integer NOT NULL DEFAULT 0,
        "expires_at" timestamptz,
        "revoked_at" timestamptz,
        "created_by" text NOT NULL DEFAULT '',
        "created_at" timestamptz NOT NULL DEFAULT now()
      )`);
      await db.execute(sql`CREATE TABLE IF NOT EXISTS "access_code_redemptions" (
        "id" text PRIMARY KEY,
        "code_id" text NOT NULL,
        "org_id" text NOT NULL,
        "user_id" text NOT NULL,
        "redeemed_at" timestamptz NOT NULL DEFAULT now()
      )`);
      await db.execute(
        sql`CREATE UNIQUE INDEX IF NOT EXISTS "access_code_redemptions_code_org_uq" ON "access_code_redemptions" ("code_id", "org_id")`,
      );
      await db.execute(sql`CREATE INDEX IF NOT EXISTS "access_code_redemptions_org_idx" ON "access_code_redemptions" ("org_id")`);
    })().catch((err) => {
      ready.delete(db);
      throw err;
    });
    ready.set(db, p);
  }
  return p;
}

const toDate = (v: unknown): Date | null => (v === null || v === undefined ? null : new Date(v as string));

function mapRow(r: Record<string, unknown>): AccessCodeRow & { codeHash: string } {
  return {
    id: String(r.id),
    codeHash: String(r.code_hash),
    label: String(r.label ?? ""),
    plan: canonicalPlanCode(String(r.plan_code)),
    companies: Number(r.companies),
    compDays: r.comp_days === null || r.comp_days === undefined ? null : Number(r.comp_days),
    maxUses: r.max_uses === null || r.max_uses === undefined ? null : Number(r.max_uses),
    uses: Number(r.uses ?? 0),
    expiresAt: toDate(r.expires_at),
    revokedAt: toDate(r.revoked_at),
    createdAt: toDate(r.created_at) ?? new Date(0),
  };
}

function usable(row: AccessCodeRow, now: Date): boolean {
  if (row.revokedAt) return false;
  if (row.expiresAt && row.expiresAt <= now) return false;
  if (row.maxUses !== null && row.uses >= row.maxUses) return false;
  return true;
}

async function findByCode(db: Db, raw: string) {
  const normalized = normalizeAccessCode(raw);
  if (!normalized) return null;
  const hash = hashAccessCode(normalized);
  await ensureAccessCodeSchema(db);
  const [r] = rowsOf(await db.execute(sql`SELECT * FROM "access_codes" WHERE "code_hash" = ${hash} LIMIT 1`));
  if (!r) return null;
  const row = mapRow(r);
  return sameHash(row.codeHash, hash) ? row : null;
}

/** Read-only check used at sign-up before the account is created. */
export async function checkAccessCode(db: Db, raw: string, now = new Date()): Promise<boolean> {
  const row = await findByCode(db, raw);
  return Boolean(row && usable(row, now));
}

export interface CreateAccessCodeInput {
  label?: string;
  plan?: PlanCode;
  companies?: number;
  /** Days of access after redeeming; null = no end. */
  compDays?: number | null;
  maxUses?: number | null;
  expiresAt?: Date | null;
  createdBy?: string;
}

/** Creates a code and returns it in plain text. This is the only time the code is ever visible. */
export async function createAccessCode(db: Db, input: CreateAccessCodeInput = {}): Promise<{ code: string; row: AccessCodeRow }> {
  await ensureAccessCodeSchema(db);
  const code = generateAccessCode();
  const id = `ac_${crypto.randomUUID()}`;
  const plan = input.plan ?? COMP_ALLOWLIST_PLAN;
  const companies = input.companies ?? COMP_ALLOWLIST_COMPANIES;
  const [r] = rowsOf(
    await db.execute(sql`
      INSERT INTO "access_codes" ("id", "code_hash", "label", "plan_code", "companies", "comp_days", "max_uses", "expires_at", "created_by")
      VALUES (${id}, ${hashAccessCode(normalizeAccessCode(code)!)}, ${input.label ?? ""}, ${plan}, ${companies},
        ${input.compDays ?? null}, ${input.maxUses ?? null}, ${input.expiresAt ? input.expiresAt.toISOString() : null}, ${input.createdBy ?? ""})
      RETURNING *
    `),
  );
  const { codeHash: _omit, ...row } = mapRow(r!);
  void _omit;
  return { code, row };
}

export async function listAccessCodes(db: Db): Promise<AccessCodeRow[]> {
  await ensureAccessCodeSchema(db);
  return rowsOf(await db.execute(sql`SELECT * FROM "access_codes" ORDER BY "created_at" DESC`)).map((r) => {
    const { codeHash: _omit, ...row } = mapRow(r);
    void _omit;
    return row;
  });
}

/** Stops new redemptions. With removeAccess, also takes the access away from workspaces that used it. */
export async function revokeAccessCode(db: Db, id: string, opts: { removeAccess?: boolean } = {}): Promise<boolean> {
  await ensureAccessCodeSchema(db);
  const rows = rowsOf(await db.execute(sql`UPDATE "access_codes" SET "revoked_at" = now() WHERE "id" = ${id} AND "revoked_at" IS NULL RETURNING "id"`));
  if (opts.removeAccess) {
    await ensureBillingSchema(db);
    await db.execute(sql`
      UPDATE "billing_orgs" SET "comp_plan" = NULL, "comp_companies" = NULL, "comp_until" = NULL, "comp_reason" = NULL, "updated_at" = now()
      WHERE "comp_reason" = ${`access_code:${id}`}
    `);
  }
  return rows.length > 0;
}

/**
 * Redeems a code for one organisation. Safe to call twice for the same organisation
 * (the second call changes nothing and doesn't use up another redemption).
 */
export async function redeemAccessCode(
  db: Db,
  input: { code: string; orgId: string; userId: string },
  now = new Date(),
): Promise<RedeemResult> {
  const row = await findByCode(db, input.code);
  if (!row) return { ok: false, reason: "invalid" };

  const [prior] = rowsOf(
    await db.execute(sql`SELECT "id" FROM "access_code_redemptions" WHERE "code_id" = ${row.id} AND "org_id" = ${input.orgId} LIMIT 1`),
  );
  const until = row.compDays ? new Date(now.getTime() + row.compDays * 86_400_000) : null;
  if (prior) return { ok: true, alreadyRedeemed: true, plan: row.plan, companies: row.companies, until, codeId: row.id };
  if (!usable(row, now)) return { ok: false, reason: "invalid" };

  // Take one use atomically, so a code with max uses can't be over-redeemed by parallel requests.
  const taken = rowsOf(
    await db.execute(sql`
      UPDATE "access_codes" SET "uses" = "uses" + 1
      WHERE "id" = ${row.id} AND "revoked_at" IS NULL
        AND ("max_uses" IS NULL OR "uses" < "max_uses")
        AND ("expires_at" IS NULL OR "expires_at" > ${now.toISOString()})
      RETURNING "id"
    `),
  );
  if (taken.length === 0) return { ok: false, reason: "invalid" };

  const inserted = rowsOf(
    await db.execute(sql`
      INSERT INTO "access_code_redemptions" ("id", "code_id", "org_id", "user_id")
      VALUES (${`acr_${crypto.randomUUID()}`}, ${row.id}, ${input.orgId}, ${input.userId})
      ON CONFLICT ("code_id", "org_id") DO NOTHING
      RETURNING "id"
    `),
  );
  if (inserted.length === 0) {
    // A parallel request for the same organisation won the race: give the use back.
    await db.execute(sql`UPDATE "access_codes" SET "uses" = GREATEST("uses" - 1, 0) WHERE "id" = ${row.id}`);
    return { ok: true, alreadyRedeemed: true, plan: row.plan, companies: row.companies, until, codeId: row.id };
  }

  await ensureBillingSchema(db);
  await setComp(db, input.orgId, { plan: row.plan, companies: row.companies, until, reason: `access_code:${row.id}` });
  return { ok: true, alreadyRedeemed: false, plan: row.plan, companies: row.companies, until, codeId: row.id };
}

export const ACCESS_CODE_INVALID_MESSAGE = "That access code isn't valid. Check it and try again, or leave it empty.";
