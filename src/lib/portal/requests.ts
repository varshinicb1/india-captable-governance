import { realDate } from "@/lib/input";
import crypto from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { decryptOptionalField, encryptOptionalField } from "@/lib/security/crypto";
import { meetingTwoStep } from "@/lib/security/org-policy";
import { insertNotifications, type NewNotification } from "@/lib/notifications/store";

/**
 * Requests a holder starts from their portal (roadmap items 29, 66, 68):
 *  - kyc: PAN, address, residency, demat and bank details for the registers and filing packs
 *  - exercise: exercise vested options (the company replies with payment instructions)
 *  - transfer: transfer shares to someone, which the company checks against the SHA (ROFR, consent)
 * Admins approve or reject. Approving KYC writes the details into the stakeholder profile; exercises
 * and transfers still get recorded on the Capital page / cap table so the ledger stays the one source.
 * The payload is sealed with field encryption because it carries PAN and bank details.
 */
let ready: Promise<void> | null = null;

export function ensureRequestsTable(): Promise<void> {
  if (!ready) {
    ready = (async () => {
      const db = await getDb();
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS "portal_requests" (
          "id" text PRIMARY KEY,
          "startup_id" uuid NOT NULL,
          "holder" text NOT NULL,
          "user_id" uuid NOT NULL,
          "kind" text NOT NULL,
          "status" text NOT NULL DEFAULT 'submitted',
          "summary" text NOT NULL DEFAULT '',
          "payload_enc" text,
          "admin_note" text,
          "decided_by" text,
          "decided_at" timestamptz,
          "created_at" timestamptz NOT NULL DEFAULT now()
        )
      `);
      await db.execute(sql`CREATE INDEX IF NOT EXISTS "portal_requests_startup_idx" ON "portal_requests" ("startup_id", "created_at")`);
    })().catch((err) => {
      ready = null;
      throw err;
    });
  }
  return ready;
}

const PAN = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
const IFSC = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const isoDate = realDate();

export const kycSchema = z.object({
  kind: z.literal("kyc"),
  pan: z.string().trim().toUpperCase().regex(PAN, "Enter a valid PAN, like ABCDE1234F"),
  address: z.string().trim().min(10, "Enter your full address").max(400),
  residentStatus: z.enum(["resident", "non_resident"]),
  nationality: z.string().trim().min(2).max(60).default("Indian"),
  fatherOrSpouseName: z.string().trim().max(160).default(""),
  occupation: z.string().trim().max(80).default(""),
  dematAccount: z.string().trim().toUpperCase().max(20).regex(/^$|^(IN[0-9A-Z]{14}|[0-9]{16})$/, "A demat account is IN + 14 characters (NSDL) or 16 digits (CDSL)").default(""),
  bankIfsc: z.string().trim().toUpperCase().regex(/^$|^[A-Z]{4}0[A-Z0-9]{6}$/, "Enter a valid IFSC, like HDFC0001234").default(""),
  bankAccount: z.string().trim().regex(/^$|^[0-9]{6,18}$/, "Bank account numbers are 6 to 18 digits").default(""),
});

export const exerciseSchema = z.object({
  kind: z.literal("exercise"),
  grantId: z.string().uuid(),
  options: z.coerce.number().int().positive("Enter how many options to exercise"),
  preferredDate: isoDate.optional(),
  note: z.string().trim().max(500).default(""),
});

export const transferSchema = z.object({
  kind: z.literal("transfer"),
  holdingId: z.string().uuid(),
  shares: z.coerce.number().int().positive("Enter how many shares to transfer"),
  transferee: z.string().trim().min(2, "Who are you transferring to?").max(160),
  transfereeResident: z.boolean().default(true),
  pricePerShareInr: z.coerce.number().min(0).max(1e9),
  reason: z.string().trim().max(500).default(""),
});

export const requestInputSchema = z.discriminatedUnion("kind", [kycSchema, exerciseSchema, transferSchema]);
export type RequestInput = z.infer<typeof requestInputSchema>;
export type RequestKind = RequestInput["kind"];
export type RequestStatus = "submitted" | "approved" | "rejected" | "cancelled";

export interface PortalRequest {
  id: string;
  holder: string;
  userId: string;
  kind: RequestKind;
  status: RequestStatus;
  summary: string;
  payload: RequestInput | null;
  adminNote: string | null;
  decidedBy: string | null;
  decidedAt: string | null;
  createdAt: string;
}

export { IFSC, PAN };

function rowsOf(res: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(res)) return res as Array<Record<string, unknown>>;
  const r = (res as { rows?: unknown[] })?.rows;
  return Array.isArray(r) ? (r as Array<Record<string, unknown>>) : [];
}

const iso = (v: unknown) => (v == null ? null : v instanceof Date ? v.toISOString() : new Date(String(v)).toISOString());

function toRequest(r: Record<string, unknown>, startupId: string): PortalRequest {
  const id = String(r.id);
  let payload: RequestInput | null = null;
  try {
    const plain = decryptOptionalField(r.payload_enc ? String(r.payload_enc) : null, startupId, `portal_request:${id}`);
    payload = plain ? (JSON.parse(plain) as RequestInput) : null;
  } catch {
    payload = null;
  }
  return {
    id,
    holder: String(r.holder),
    userId: String(r.user_id),
    kind: String(r.kind) as RequestKind,
    status: String(r.status) as RequestStatus,
    summary: String(r.summary ?? ""),
    payload,
    adminNote: r.admin_note ? String(r.admin_note) : null,
    decidedBy: r.decided_by ? String(r.decided_by) : null,
    decidedAt: iso(r.decided_at),
    createdAt: iso(r.created_at)!,
  };
}

/** Masks PAN and bank account for lists, so full numbers are shown only where they are needed. */
export function maskPayload(p: RequestInput | null): RequestInput | null {
  if (!p || p.kind !== "kyc") return p;
  const tail = (s: string, n: number) => (s ? `${"•".repeat(Math.max(0, s.length - n))}${s.slice(-n)}` : "");
  return { ...p, pan: tail(p.pan, 4), bankAccount: tail(p.bankAccount, 4) };
}

export async function listRequests(startupId: string, holder?: string): Promise<PortalRequest[]> {
  await ensureRequestsTable();
  const db = await getDb();
  const res = holder
    ? await db.execute(
        sql`SELECT * FROM "portal_requests" WHERE "startup_id" = ${startupId} AND lower("holder") = ${holder.trim().toLowerCase()} ORDER BY "created_at" DESC LIMIT 50`,
      )
    : await db.execute(sql`SELECT * FROM "portal_requests" WHERE "startup_id" = ${startupId} ORDER BY "created_at" DESC LIMIT 200`);
  return rowsOf(res).map((r) => toRequest(r, startupId));
}

export async function getRequest(startupId: string, id: string): Promise<PortalRequest | null> {
  await ensureRequestsTable();
  const db = await getDb();
  const res = await db.execute(sql`SELECT * FROM "portal_requests" WHERE "startup_id" = ${startupId} AND "id" = ${id} LIMIT 1`);
  const row = rowsOf(res)[0];
  return row ? toRequest(row, startupId) : null;
}

export async function createRequest(input: {
  startupId: string;
  holder: string;
  userId: string;
  payload: RequestInput;
  summary: string;
}): Promise<PortalRequest> {
  await ensureRequestsTable();
  const db = await getDb();
  const id = crypto.randomUUID();
  const sealed = encryptOptionalField(JSON.stringify(input.payload), input.startupId, `portal_request:${id}`);
  const res = await db.execute(sql`
    INSERT INTO "portal_requests" ("id", "startup_id", "holder", "user_id", "kind", "summary", "payload_enc")
    VALUES (${id}, ${input.startupId}, ${input.holder}, ${input.userId}, ${input.payload.kind}, ${input.summary}, ${sealed})
    RETURNING *
  `);
  return toRequest(rowsOf(res)[0]!, input.startupId);
}

/** Moves a submitted request to its final state. Returns null if it was not waiting. */
export async function decideRequest(
  startupId: string,
  id: string,
  status: Exclude<RequestStatus, "submitted">,
  by: string,
  note: string | null,
): Promise<PortalRequest | null> {
  await ensureRequestsTable();
  const db = await getDb();
  const res = await db.execute(sql`
    UPDATE "portal_requests" SET "status" = ${status}, "decided_by" = ${by}, "decided_at" = now(), "admin_note" = ${note}
    WHERE "startup_id" = ${startupId} AND "id" = ${id} AND "status" = 'submitted'
    RETURNING *
  `);
  const row = rowsOf(res)[0];
  return row ? toRequest(row, startupId) : null;
}

/** People who manage this company's cap table: org owners/admins/professionals/CS and company admins/founders. */
export async function companyManagerIds(startup: { id: string; firmId: string }): Promise<string[]> {
  const db = await getDb();
  const [org, co] = await Promise.all([
    db
      .select({ userId: schema.orgMemberships.userId })
      .from(schema.orgMemberships)
      .where(and(eq(schema.orgMemberships.firmId, startup.firmId), inArray(schema.orgMemberships.role, ["owner", "admin", "professional", "company_secretary"]))),
    db
      .select({ userId: schema.companyMemberships.userId })
      .from(schema.companyMemberships)
      .where(and(eq(schema.companyMemberships.startupId, startup.id), inArray(schema.companyMemberships.role, ["company_admin", "founder"]))),
  ]);
  return [...(await meetingTwoStep(startup.firmId, [...new Set([...org, ...co].map((r) => r.userId))]))];
}

/** How many recipients get email/push straight away; the daily job emails the rest (Workers subrequest limit). */
const DELIVER_NOW = 3;

/**
 * In-app notification for each person, plus email and push per their preferences. The first few are
 * delivered now; anyone beyond that gets theirs from the daily job. Never throws: a failed alert must not
 * fail the action.
 */
export async function notifyUsers(userIds: string[], n: NewNotification): Promise<void> {
  const unique = [...new Set(userIds)];
  const stored = await Promise.all(unique.map((u) => insertNotifications(u, [n]).catch(() => [])));
  const { deliver } = await import("@/lib/notifications/sweep");
  const { markDeliveryTried } = await import("@/lib/notifications/store");
  for (let i = 0; i < Math.min(unique.length, DELIVER_NOW); i++) {
    const rows = stored[i]!;
    if (rows.length === 0) continue;
    await markDeliveryTried(unique[i]!, rows.map((r) => r.id)).catch(() => {});
    await deliver(unique[i]!, rows);
  }
}
