import { sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { ensureSecurityTables, iso, newId, rowsOf } from "./store";

/**
 * DPDP Act 2023 records for a company's shareholders, employees and other data principals:
 *  - consents: who agreed to which privacy notice, for which purposes, how, and when (and withdrawal).
 *  - rights requests: access, correction, erasure, nomination, consent withdrawal and grievances, with a
 *    due date. The DPDP Rules 2025 allow up to 90 days to answer; we track that outer limit and show
 *    overdue items in red.
 * Statutory registers must still be kept under the Companies Act, so erasure never deletes register entries.
 */

export const NOTICE_VERSION = "2026-12";
export const RESPONSE_DAYS = 90;

export const PRIVACY_PURPOSES = [
  "statutory_registers",
  "regulatory_filings",
  "esop_administration",
  "investor_communications",
  "kyc",
] as const;

export const PURPOSE_LABEL: Record<(typeof PRIVACY_PURPOSES)[number], string> = {
  statutory_registers: "Keeping statutory registers",
  regulatory_filings: "MCA, RBI and tax filings",
  esop_administration: "ESOP administration",
  investor_communications: "Investor updates and notices",
  kyc: "KYC checks",
};

export const REQUEST_KINDS = ["access", "correction", "erasure", "nomination", "withdraw_consent", "grievance"] as const;
export const REQUEST_LABEL: Record<(typeof REQUEST_KINDS)[number], string> = {
  access: "Access to their data",
  correction: "Correct or update data",
  erasure: "Erase data",
  nomination: "Nominate someone",
  withdraw_consent: "Withdraw consent",
  grievance: "Complaint",
};
export const REQUEST_STATUSES = ["open", "in_progress", "done", "rejected"] as const;

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2026-12-03");
const email = z.string().trim().toLowerCase().email().max(200).nullable().optional();
const name = z.string().trim().min(2).max(160);

export const consentInput = z.object({
  type: z.literal("consent"),
  subjectName: name,
  subjectEmail: email,
  purposes: z.array(z.enum(PRIVACY_PURPOSES)).min(1, "Pick at least one purpose"),
  method: z.enum(["signed_form", "email", "in_app", "board_record", "other"]),
  evidence: z.string().trim().max(400).nullable().optional(),
  givenOn: isoDate,
});

export const requestInput = z.object({
  type: z.literal("request"),
  kind: z.enum(REQUEST_KINDS),
  subjectName: name,
  subjectEmail: email,
  details: z.string().trim().max(2000).default(""),
  receivedOn: isoDate,
});

export const privacyInput = z.discriminatedUnion("type", [consentInput, requestInput]);

export const privacyUpdate = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("request"),
    id: z.string().min(3).max(64),
    status: z.enum(REQUEST_STATUSES),
    resolution: z.string().trim().max(2000).nullable().optional(),
  }),
  z.object({ type: z.literal("consent"), id: z.string().min(3).max(64), withdrawnOn: isoDate }),
]);

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export interface ConsentRecord {
  id: string;
  subjectName: string;
  subjectEmail: string | null;
  noticeVersion: string;
  purposes: string[];
  method: string;
  evidence: string | null;
  givenOn: string;
  withdrawnOn: string | null;
  recordedBy: string;
  createdAt: string;
}

export interface RightsRequest {
  id: string;
  kind: string;
  subjectName: string;
  subjectEmail: string | null;
  details: string;
  status: string;
  receivedOn: string;
  dueOn: string;
  resolvedOn: string | null;
  resolution: string | null;
  createdBy: string;
  createdAt: string;
}

const arr = (v: unknown): string[] => (Array.isArray(v) ? (v as string[]) : v ? (JSON.parse(String(v)) as string[]) : []);

export async function listPrivacy(startupId: string): Promise<{ consents: ConsentRecord[]; requests: RightsRequest[] }> {
  await ensureSecurityTables();
  const db = await getDb();
  const [c, r] = await Promise.all([
    db.execute(sql`SELECT * FROM "sec_consents" WHERE "startup_id" = ${startupId}::uuid ORDER BY "given_on" DESC, "created_at" DESC LIMIT 500`),
    db.execute(sql`SELECT * FROM "sec_privacy_requests" WHERE "startup_id" = ${startupId}::uuid ORDER BY "received_on" DESC, "created_at" DESC LIMIT 500`),
  ]);
  return {
    consents: rowsOf(c).map((x) => ({
      id: String(x.id),
      subjectName: String(x.subject_name),
      subjectEmail: x.subject_email ? String(x.subject_email) : null,
      noticeVersion: String(x.notice_version),
      purposes: arr(x.purposes),
      method: String(x.method),
      evidence: x.evidence ? String(x.evidence) : null,
      givenOn: String(x.given_on),
      withdrawnOn: x.withdrawn_on ? String(x.withdrawn_on) : null,
      recordedBy: String(x.recorded_by ?? ""),
      createdAt: iso(x.created_at)!,
    })),
    requests: rowsOf(r).map((x) => ({
      id: String(x.id),
      kind: String(x.kind),
      subjectName: String(x.subject_name),
      subjectEmail: x.subject_email ? String(x.subject_email) : null,
      details: String(x.details ?? ""),
      status: String(x.status),
      receivedOn: String(x.received_on),
      dueOn: String(x.due_on),
      resolvedOn: x.resolved_on ? String(x.resolved_on) : null,
      resolution: x.resolution ? String(x.resolution) : null,
      createdBy: String(x.created_by ?? ""),
      createdAt: iso(x.created_at)!,
    })),
  };
}

export async function addPrivacyRecord(startupId: string, input: z.infer<typeof privacyInput>, actor: string): Promise<string> {
  await ensureSecurityTables();
  const db = await getDb();
  if (input.type === "consent") {
    const id = newId("cns");
    await db.execute(sql`
      INSERT INTO "sec_consents" ("id", "startup_id", "subject_name", "subject_email", "notice_version", "purposes", "method", "evidence", "given_on", "recorded_by")
      VALUES (${id}, ${startupId}::uuid, ${input.subjectName}, ${input.subjectEmail ?? null}, ${NOTICE_VERSION}, ${JSON.stringify(input.purposes)}::jsonb,
        ${input.method}, ${input.evidence ?? null}, ${input.givenOn}, ${actor})`);
    return id;
  }
  const id = newId("dsr");
  await db.execute(sql`
    INSERT INTO "sec_privacy_requests" ("id", "startup_id", "kind", "subject_name", "subject_email", "details", "received_on", "due_on", "created_by")
    VALUES (${id}, ${startupId}::uuid, ${input.kind}, ${input.subjectName}, ${input.subjectEmail ?? null}, ${input.details},
      ${input.receivedOn}, ${addDays(input.receivedOn, RESPONSE_DAYS)}, ${actor})`);
  return id;
}

/** Updates a record only inside the given company. Returns false when there is no such record there. */
export async function updatePrivacyRecord(startupId: string, input: z.infer<typeof privacyUpdate>): Promise<boolean> {
  await ensureSecurityTables();
  const db = await getDb();
  if (input.type === "consent") {
    const rows = rowsOf(
      await db.execute(sql`UPDATE "sec_consents" SET "withdrawn_on" = ${input.withdrawnOn} WHERE "id" = ${input.id} AND "startup_id" = ${startupId}::uuid RETURNING "id"`),
    );
    return rows.length > 0;
  }
  const closed = input.status === "done" || input.status === "rejected";
  const today = new Date().toISOString().slice(0, 10);
  const rows = rowsOf(
    await db.execute(sql`
      UPDATE "sec_privacy_requests" SET "status" = ${input.status}, "resolution" = ${input.resolution ?? null},
        "resolved_on" = ${closed ? today : null}
      WHERE "id" = ${input.id} AND "startup_id" = ${startupId}::uuid RETURNING "id"`),
  );
  return rows.length > 0;
}
