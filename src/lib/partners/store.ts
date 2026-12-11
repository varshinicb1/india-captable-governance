import crypto from "node:crypto";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { ensureBillingSchema } from "@/lib/billing/store";
import { PLANS, type PlanCode } from "@/lib/billing/catalog";
import { iso, newId, rowsOf } from "@/lib/security/store";
import { isPartnerCode, monthsBetween, PARTNER_TERMS, rateFor } from "./terms";

/**
 * Partner programme: CA/CS/law firms share a link, and earn a share of what the workspaces they referred pay.
 * Tables are created lazily with a `partner_` prefix. A partner only ever sees, for each referred workspace,
 * its name, plan and the commission; never any company data inside it.
 */

let ready: Promise<void> | null = null;
export function ensurePartnerTables(): Promise<void> {
  if (!ready) {
    ready = (async () => {
      const db = await getDb();
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS "partner_programme" (
          "firm_id" uuid PRIMARY KEY,
          "code" text NOT NULL UNIQUE,
          "status" text NOT NULL DEFAULT 'active',
          "contact_email" text NOT NULL,
          "terms_version" text NOT NULL,
          "joined_by" uuid NOT NULL,
          "joined_at" timestamptz NOT NULL DEFAULT now()
        )`);
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS "partner_referrals" (
          "id" text PRIMARY KEY,
          "partner_firm_id" uuid NOT NULL,
          "referred_firm_id" uuid NOT NULL UNIQUE,
          "referred_user_id" uuid,
          "source" text NOT NULL,
          "status" text NOT NULL DEFAULT 'active',
          "referred_at" timestamptz NOT NULL DEFAULT now()
        )`);
      await db.execute(sql`CREATE INDEX IF NOT EXISTS "partner_referrals_partner_idx" ON "partner_referrals" ("partner_firm_id")`);
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS "partner_payouts" (
          "id" text PRIMARY KEY,
          "partner_firm_id" uuid NOT NULL,
          "amount_paise" integer NOT NULL,
          "tds_paise" integer NOT NULL DEFAULT 0,
          "reference" text NOT NULL DEFAULT '',
          "paid_at" timestamptz NOT NULL DEFAULT now(),
          "recorded_by" text NOT NULL DEFAULT ''
        )`);
    })().catch((err) => {
      ready = null;
      throw err;
    });
  }
  return ready;
}

export interface Partner {
  firmId: string;
  code: string;
  status: "active" | "paused";
  contactEmail: string;
  termsVersion: string;
  joinedAt: string;
}

const toPartner = (r: Record<string, unknown>): Partner => ({
  firmId: String(r.firm_id),
  code: String(r.code),
  status: String(r.status) === "paused" ? "paused" : "active",
  contactEmail: String(r.contact_email),
  termsVersion: String(r.terms_version),
  joinedAt: iso(r.joined_at)!,
});

export async function getPartner(firmId: string): Promise<Partner | null> {
  await ensurePartnerTables();
  const db = await getDb();
  const [r] = rowsOf(await db.execute(sql`SELECT * FROM "partner_programme" WHERE "firm_id" = ${firmId}::uuid LIMIT 1`));
  return r ? toPartner(r) : null;
}

export async function findPartnerByCode(code: string): Promise<Partner | null> {
  if (!isPartnerCode(code)) return null;
  await ensurePartnerTables();
  const db = await getDb();
  const [r] = rowsOf(await db.execute(sql`SELECT * FROM "partner_programme" WHERE "code" = ${code} AND "status" = 'active' LIMIT 1`));
  return r ? toPartner(r) : null;
}

// No 0/O or 1/I, so codes survive being read aloud or typed from a printout.
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function newPartnerCode(): string {
  const bytes = crypto.randomBytes(8);
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
}

export class PartnerError extends Error {}

/** Firms (CA/CS/law practices) join; company workspaces can't. Idempotent. */
export async function joinProgramme(p: { firmId: string; userId: string; contactEmail: string }): Promise<Partner> {
  await ensurePartnerTables();
  const db = await getDb();
  const [firm] = await db.select().from(schema.firms).where(and(eq(schema.firms.id, p.firmId), isNull(schema.firms.deletedAt))).limit(1);
  if (!firm) throw new PartnerError("Organisation not found.");
  if (firm.kind !== "practice") throw new PartnerError("The partner programme is for CA, CS and law firms. Company workspaces can't join.");
  const existing = await getPartner(p.firmId);
  if (existing) return existing;
  for (let i = 0; i < 5; i++) {
    const code = newPartnerCode();
    const rows = rowsOf(
      await db.execute(sql`
        INSERT INTO "partner_programme" ("firm_id", "code", "contact_email", "terms_version", "joined_by")
        VALUES (${p.firmId}::uuid, ${code}, ${p.contactEmail}, ${PARTNER_TERMS.version}, ${p.userId}::uuid)
        ON CONFLICT DO NOTHING RETURNING *`),
    );
    if (rows[0]) return toPartner(rows[0]);
    const again = await getPartner(p.firmId);
    if (again) return again;
  }
  throw new PartnerError("Couldn't create a partner code. Try again.");
}

export async function setPartnerStatus(firmId: string, status: "active" | "paused"): Promise<void> {
  await ensurePartnerTables();
  const db = await getDb();
  await db.execute(sql`UPDATE "partner_programme" SET "status" = ${status} WHERE "firm_id" = ${firmId}::uuid`);
}

/**
 * Links a new workspace to the partner whose code brought it. First referral wins; a firm can't refer itself,
 * and the person signing up can't be a member of the partner firm.
 */
export async function recordReferral(p: { code: string; referredFirmId: string; referredUserId: string; source: "link" | "code" }): Promise<boolean> {
  const partner = await findPartnerByCode(p.code);
  if (!partner || partner.firmId === p.referredFirmId) return false;
  const db = await getDb();
  const [member] = await db
    .select({ id: schema.orgMemberships.userId })
    .from(schema.orgMemberships)
    .where(and(eq(schema.orgMemberships.firmId, partner.firmId), eq(schema.orgMemberships.userId, p.referredUserId)))
    .limit(1);
  if (member) return false;
  const rows = rowsOf(
    await db.execute(sql`
      INSERT INTO "partner_referrals" ("id", "partner_firm_id", "referred_firm_id", "referred_user_id", "source")
      VALUES (${newId("ref")}, ${partner.firmId}::uuid, ${p.referredFirmId}::uuid, ${p.referredUserId}::uuid, ${p.source})
      ON CONFLICT ("referred_firm_id") DO NOTHING RETURNING "id"`),
  );
  return rows.length > 0;
}

/** For the referred workspace's own Billing page: who referred it (shown so nothing is hidden from the client). */
export async function referrerOf(firmId: string): Promise<{ partnerName: string } | null> {
  await ensurePartnerTables();
  const db = await getDb();
  const [r] = rowsOf(
    await db.execute(sql`SELECT f."name" FROM "partner_referrals" r JOIN "firms" f ON f."id" = r."partner_firm_id"
      WHERE r."referred_firm_id" = ${firmId}::uuid AND r."status" = 'active' LIMIT 1`),
  );
  return r ? { partnerName: String(r.name) } : null;
}

export interface ReferralLine {
  name: string;
  referredAt: string;
  plan: string;
  paying: boolean;
  earnedPaise: number;
  pendingPaise: number;
  rateNow: number;
}

export interface PartnerSummary {
  referrals: ReferralLine[];
  earnedPaise: number;
  pendingPaise: number;
  paidPaise: number;
  payablePaise: number;
  payouts: Array<{ amountPaise: number; tdsPaise: number; reference: string; paidAt: string }>;
}

const LIVE_SUB = new Set(["active", "authenticated", "past_due"]);

/** Commission per referred workspace, from paid invoices less credit notes since the referral. */
export async function partnerSummary(partnerFirmId: string, now = new Date()): Promise<PartnerSummary> {
  await ensurePartnerTables();
  const db = await getDb();
  await ensureBillingSchema(db);
  const refs = rowsOf(
    await db.execute(sql`SELECT * FROM "partner_referrals" WHERE "partner_firm_id" = ${partnerFirmId}::uuid AND "status" = 'active' ORDER BY "referred_at" DESC LIMIT 500`),
  );
  const firmIds = refs.map((r) => String(r.referred_firm_id));
  const names = new Map(
    firmIds.length ? (await db.select({ id: schema.firms.id, name: schema.firms.name }).from(schema.firms).where(inArray(schema.firms.id, firmIds))).map((f) => [f.id, f.name]) : [],
  );
  const holdCutoff = now.getTime() - PARTNER_TERMS.holdDays * 86_400_000;
  const lines: ReferralLine[] = [];
  for (const r of refs) {
    const firmId = String(r.referred_firm_id);
    const referredAt = new Date(iso(r.referred_at)!);
    const docs = rowsOf(
      await db.execute(sql`SELECT "kind", "taxable_paise", "issued_at" FROM "billing_documents"
        WHERE "org_id" = ${firmId} AND "issued_at" >= ${referredAt.toISOString()}::timestamptz
          AND (("kind" = 'invoice' AND "status" = 'paid') OR "kind" = 'credit_note')`),
    );
    let earned = 0;
    let pending = 0;
    for (const d of docs) {
      const at = new Date(iso(d.issued_at)!);
      const sign = String(d.kind) === "credit_note" ? -1 : 1;
      const c = Math.round(Number(d.taxable_paise) * rateFor(monthsBetween(referredAt, at))) * sign;
      if (at.getTime() > holdCutoff) pending += c;
      else earned += c;
    }
    const [sub] = rowsOf(await db.execute(sql`SELECT "plan_code", "status" FROM "billing_subs" WHERE "org_id" = ${firmId} ORDER BY "created_at" DESC LIMIT 1`));
    const code = sub ? (String(sub.plan_code) as PlanCode) : null;
    const paying = Boolean(sub && LIVE_SUB.has(String(sub.status)));
    lines.push({
      name: names.get(firmId) ?? "Closed workspace",
      referredAt: referredAt.toISOString(),
      plan: paying && code && PLANS[code] ? PLANS[code].name : "Not paying yet",
      paying,
      earnedPaise: Math.max(0, earned),
      pendingPaise: Math.max(0, pending),
      rateNow: rateFor(monthsBetween(referredAt, now)),
    });
  }
  const payouts = rowsOf(await db.execute(sql`SELECT * FROM "partner_payouts" WHERE "partner_firm_id" = ${partnerFirmId}::uuid ORDER BY "paid_at" DESC LIMIT 200`)).map((p) => ({
    amountPaise: Number(p.amount_paise),
    tdsPaise: Number(p.tds_paise),
    reference: String(p.reference),
    paidAt: iso(p.paid_at)!,
  }));
  const earnedPaise = lines.reduce((n, l) => n + l.earnedPaise, 0);
  const pendingPaise = lines.reduce((n, l) => n + l.pendingPaise, 0);
  const paidPaise = payouts.reduce((n, p) => n + p.amountPaise + p.tdsPaise, 0);
  return { referrals: lines, earnedPaise, pendingPaise, paidPaise, payablePaise: Math.max(0, earnedPaise - paidPaise), payouts };
}

/** Operator-only (scripts/partner-payouts.ts): record money sent to a partner, gross of TDS. */
export async function recordPayout(p: { partnerFirmId: string; amountPaise: number; tdsPaise: number; reference: string; recordedBy: string }): Promise<void> {
  await ensurePartnerTables();
  const db = await getDb();
  await db.execute(sql`
    INSERT INTO "partner_payouts" ("id", "partner_firm_id", "amount_paise", "tds_paise", "reference", "recorded_by")
    VALUES (${newId("pay")}, ${p.partnerFirmId}::uuid, ${Math.round(p.amountPaise)}, ${Math.round(p.tdsPaise)}, ${p.reference}, ${p.recordedBy})`);
}
