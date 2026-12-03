import crypto from "node:crypto";
import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { hashToken, resolveServerSecret } from "@/lib/security/auth";
import {
  decideOutcome,
  documentHash,
  EVENT_GENESIS,
  eventHash,
  isFinal,
  newOtp,
  newSigningToken,
  hashSecret,
  OTP_MAX_ATTEMPTS,
  OTP_TTL_MS,
  safeEqualHex,
  verifyEventChain,
  type ApprovalRule,
  type Decision,
  type EnvelopeEvent,
  type EnvelopeKind,
  type EnvelopeStatus,
  type SignerStatus,
  type Verification,
} from "./core";

/**
 * Storage for in-app e-signatures and approvals. Tables are created at runtime with the `esign_` prefix.
 * Every query that reads an envelope for a signed-in user is scoped by company_id, and the API checks the
 * caller's access to that company first. Signers reach their own signer row only through a random token
 * whose SHA-256 is stored, never the token itself.
 */

function rowsOf(res: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(res)) return res as Array<Record<string, unknown>>;
  const r = (res as { rows?: unknown[] })?.rows;
  return Array.isArray(r) ? (r as Array<Record<string, unknown>>) : [];
}
const iso = (v: unknown): string | null => (v == null ? null : new Date(v as string).toISOString());

let ready: Promise<void> | null = null;
export function ensureEsignTables(): Promise<void> {
  ready ??= (async () => {
    const db = await getDb();
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "esign_envelopes" (
        "id" text PRIMARY KEY,
        "company_id" text NOT NULL,
        "kind" text NOT NULL,
        "rule" text NOT NULL,
        "title" text NOT NULL,
        "body" text NOT NULL,
        "body_hash" text NOT NULL,
        "version" integer NOT NULL DEFAULT 1,
        "status" text NOT NULL DEFAULT 'draft',
        "outcome_reason" text NOT NULL DEFAULT '',
        "meeting_id" text,
        "created_by" text NOT NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "sent_at" timestamptz,
        "due_at" timestamptz,
        "closed_at" timestamptz,
        "certificate_hash" text
      )`);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS "esign_envelopes_company_idx" ON "esign_envelopes" ("company_id", "created_at")`);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "esign_signers" (
        "id" text PRIMARY KEY,
        "envelope_id" text NOT NULL,
        "company_id" text NOT NULL,
        "position" integer NOT NULL DEFAULT 0,
        "name" text NOT NULL,
        "email" text NOT NULL,
        "role" text NOT NULL DEFAULT 'Director',
        "weight" numeric NOT NULL DEFAULT 1,
        "interested" boolean NOT NULL DEFAULT false,
        "token_hash" text UNIQUE,
        "token_expires_at" timestamptz,
        "status" text NOT NULL DEFAULT 'pending',
        "decision" text,
        "comment" text NOT NULL DEFAULT '',
        "signature_kind" text,
        "signature_text" text,
        "signature_image" text,
        "otp_hash" text,
        "otp_expires_at" timestamptz,
        "otp_attempts" integer NOT NULL DEFAULT 0,
        "otp_verified_at" timestamptz,
        "verification" text,
        "viewed_at" timestamptz,
        "responded_at" timestamptz,
        "ip" text,
        "user_agent" text,
        "document_hash" text,
        "notified_at" timestamptz
      )`);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS "esign_signers_env_idx" ON "esign_signers" ("envelope_id")`);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "esign_events" (
        "envelope_id" text NOT NULL,
        "seq" integer NOT NULL,
        "company_id" text NOT NULL,
        "at" timestamptz NOT NULL,
        "actor" text NOT NULL,
        "action" text NOT NULL,
        "ip" text,
        "user_agent" text,
        "detail" jsonb NOT NULL DEFAULT '{}'::jsonb,
        "prev_hash" text NOT NULL,
        "hash" text NOT NULL,
        PRIMARY KEY ("envelope_id", "seq")
      )`);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "esign_versions" (
        "id" text PRIMARY KEY,
        "company_id" text NOT NULL,
        "subject_type" text NOT NULL,
        "subject_id" text NOT NULL,
        "version" integer NOT NULL,
        "title" text NOT NULL,
        "body" text NOT NULL,
        "body_hash" text NOT NULL,
        "note" text NOT NULL DEFAULT '',
        "created_by" text NOT NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        UNIQUE ("subject_type", "subject_id", "version")
      )`);
  })().catch((e) => {
    ready = null;
    throw e;
  });
  return ready;
}

// ── Types ────────────────────────────────────────────────────────────────────

export interface SignerRecord {
  id: string;
  position: number;
  name: string;
  email: string;
  role: string;
  weight: number;
  interested: boolean;
  status: SignerStatus;
  decision: Decision | null;
  comment: string;
  signatureKind: "typed" | "drawn" | null;
  signatureText: string | null;
  signatureImage: string | null;
  verification: Verification | null;
  viewedAt: string | null;
  respondedAt: string | null;
  ip: string | null;
  userAgent: string | null;
  documentHash: string | null;
  notifiedAt: string | null;
  linkActive: boolean;
}

export interface EnvelopeRecord {
  id: string;
  companyId: string;
  kind: EnvelopeKind;
  rule: ApprovalRule;
  title: string;
  body: string;
  bodyHash: string;
  version: number;
  status: EnvelopeStatus;
  outcomeReason: string;
  meetingId: string | null;
  createdBy: string;
  createdAt: string;
  sentAt: string | null;
  dueAt: string | null;
  closedAt: string | null;
  certificateHash: string | null;
  signers: SignerRecord[];
}

export interface VersionRecord {
  version: number;
  title: string;
  body: string;
  bodyHash: string;
  note: string;
  createdBy: string;
  createdAt: string;
}

function mapSigner(r: Record<string, unknown>): SignerRecord {
  return {
    id: String(r.id),
    position: Number(r.position ?? 0),
    name: String(r.name),
    email: String(r.email),
    role: String(r.role ?? ""),
    weight: Number(r.weight ?? 1),
    interested: Boolean(r.interested),
    status: (r.status as SignerStatus) ?? "pending",
    decision: (r.decision as Decision | null) ?? null,
    comment: String(r.comment ?? ""),
    signatureKind: (r.signature_kind as SignerRecord["signatureKind"]) ?? null,
    signatureText: (r.signature_text as string | null) ?? null,
    signatureImage: (r.signature_image as string | null) ?? null,
    verification: (r.verification as Verification | null) ?? null,
    viewedAt: iso(r.viewed_at),
    respondedAt: iso(r.responded_at),
    ip: (r.ip as string | null) ?? null,
    userAgent: (r.user_agent as string | null) ?? null,
    documentHash: (r.document_hash as string | null) ?? null,
    notifiedAt: iso(r.notified_at),
    linkActive: Boolean(r.token_hash) && (!r.token_expires_at || new Date(r.token_expires_at as string).getTime() > Date.now()),
  };
}

function mapEnvelope(r: Record<string, unknown>, signers: SignerRecord[]): EnvelopeRecord {
  return {
    id: String(r.id),
    companyId: String(r.company_id),
    kind: r.kind as EnvelopeKind,
    rule: r.rule as ApprovalRule,
    title: String(r.title),
    body: String(r.body),
    bodyHash: String(r.body_hash),
    version: Number(r.version ?? 1),
    status: r.status as EnvelopeStatus,
    outcomeReason: String(r.outcome_reason ?? ""),
    meetingId: (r.meeting_id as string | null) ?? null,
    createdBy: String(r.created_by),
    createdAt: iso(r.created_at)!,
    sentAt: iso(r.sent_at),
    dueAt: iso(r.due_at),
    closedAt: iso(r.closed_at),
    certificateHash: (r.certificate_hash as string | null) ?? null,
    signers,
  };
}

// ── Events (hash chain per envelope) ─────────────────────────────────────────

export interface EventInput {
  actor: string;
  action: string;
  ip?: string | null;
  userAgent?: string | null;
  detail?: Record<string, unknown>;
}

export async function appendEnvelopeEvent(envelopeId: string, companyId: string, input: EventInput): Promise<EnvelopeEvent> {
  const db = await getDb();
  for (let attempt = 0; attempt < 5; attempt++) {
    const last = rowsOf(
      await db.execute(sql`SELECT "seq", "hash" FROM "esign_events" WHERE "envelope_id" = ${envelopeId} ORDER BY "seq" DESC LIMIT 1`),
    )[0];
    const seq = last ? Number(last.seq) + 1 : 1;
    const prevHash = last ? String(last.hash) : EVENT_GENESIS;
    const ev = {
      seq,
      at: new Date().toISOString(),
      actor: input.actor.slice(0, 200),
      action: input.action,
      ip: input.ip?.slice(0, 64) ?? null,
      userAgent: input.userAgent?.slice(0, 300) ?? null,
      detail: input.detail ?? {},
    };
    const hash = eventHash(prevHash, ev);
    const res = rowsOf(
      await db.execute(sql`
        INSERT INTO "esign_events" ("envelope_id", "seq", "company_id", "at", "actor", "action", "ip", "user_agent", "detail", "prev_hash", "hash")
        VALUES (${envelopeId}, ${seq}, ${companyId}, ${ev.at}, ${ev.actor}, ${ev.action}, ${ev.ip}, ${ev.userAgent}, ${JSON.stringify(ev.detail)}::jsonb, ${prevHash}, ${hash})
        ON CONFLICT DO NOTHING RETURNING "seq"`),
    );
    if (res.length) return { ...ev, prevHash, hash };
  }
  throw new Error("Could not record the signing event; please retry.");
}

export async function listEnvelopeEvents(envelopeId: string, companyId: string): Promise<EnvelopeEvent[]> {
  await ensureEsignTables();
  const db = await getDb();
  return rowsOf(
    await db.execute(sql`SELECT * FROM "esign_events" WHERE "envelope_id" = ${envelopeId} AND "company_id" = ${companyId} ORDER BY "seq" ASC`),
  ).map((r) => ({
    seq: Number(r.seq),
    at: new Date(r.at as string).toISOString(),
    actor: String(r.actor),
    action: String(r.action),
    ip: (r.ip as string | null) ?? null,
    userAgent: (r.user_agent as string | null) ?? null,
    detail: (typeof r.detail === "string" ? JSON.parse(r.detail) : r.detail) as Record<string, unknown>,
    prevHash: String(r.prev_hash),
    hash: String(r.hash),
  }));
}

// ── Versions ─────────────────────────────────────────────────────────────────

export async function addVersion(input: { companyId: string; subjectType: "envelope" | "minutes"; subjectId: string; title: string; body: string; note?: string; createdBy: string }): Promise<number> {
  await ensureEsignTables();
  const db = await getDb();
  const last = rowsOf(
    await db.execute(sql`SELECT max("version") AS v FROM "esign_versions" WHERE "subject_type" = ${input.subjectType} AND "subject_id" = ${input.subjectId}`),
  )[0];
  const version = Number(last?.v ?? 0) + 1;
  await db.execute(sql`
    INSERT INTO "esign_versions" ("id", "company_id", "subject_type", "subject_id", "version", "title", "body", "body_hash", "note", "created_by")
    VALUES (${crypto.randomUUID()}, ${input.companyId}, ${input.subjectType}, ${input.subjectId}, ${version}, ${input.title}, ${input.body}, ${documentHash(input.title, input.body)}, ${input.note ?? ""}, ${input.createdBy})`);
  return version;
}

export async function listVersions(companyId: string, subjectType: "envelope" | "minutes", subjectId: string): Promise<VersionRecord[]> {
  await ensureEsignTables();
  const db = await getDb();
  return rowsOf(
    await db.execute(
      sql`SELECT * FROM "esign_versions" WHERE "company_id" = ${companyId} AND "subject_type" = ${subjectType} AND "subject_id" = ${subjectId} ORDER BY "version" ASC`,
    ),
  ).map((r) => ({
    version: Number(r.version),
    title: String(r.title),
    body: String(r.body),
    bodyHash: String(r.body_hash),
    note: String(r.note ?? ""),
    createdBy: String(r.created_by),
    createdAt: iso(r.created_at)!,
  }));
}

// ── Envelopes (organiser side, always scoped by company) ─────────────────────

export interface NewSigner {
  name: string;
  email: string;
  role?: string;
  weight?: number;
  interested?: boolean;
}

export async function createEnvelope(input: {
  companyId: string;
  kind: EnvelopeKind;
  rule: ApprovalRule;
  title: string;
  body: string;
  meetingId?: string | null;
  signers: NewSigner[];
  createdBy: string;
  dueAt?: string | null;
}): Promise<string> {
  await ensureEsignTables();
  const db = await getDb();
  const id = crypto.randomUUID();
  await db.execute(sql`
    INSERT INTO "esign_envelopes" ("id", "company_id", "kind", "rule", "title", "body", "body_hash", "meeting_id", "created_by", "due_at")
    VALUES (${id}, ${input.companyId}, ${input.kind}, ${input.rule}, ${input.title}, ${input.body}, ${documentHash(input.title, input.body)},
            ${input.meetingId ?? null}, ${input.createdBy}, ${input.dueAt ?? null})`);
  await replaceSigners(id, input.companyId, input.signers);
  await addVersion({ companyId: input.companyId, subjectType: "envelope", subjectId: id, title: input.title, body: input.body, note: "First draft", createdBy: input.createdBy });
  await appendEnvelopeEvent(id, input.companyId, { actor: input.createdBy, action: "created", detail: { title: input.title, rule: input.rule, signers: input.signers.length } });
  return id;
}

async function replaceSigners(envelopeId: string, companyId: string, signers: NewSigner[]): Promise<void> {
  const db = await getDb();
  await db.execute(sql`DELETE FROM "esign_signers" WHERE "envelope_id" = ${envelopeId} AND "company_id" = ${companyId}`);
  let pos = 0;
  for (const s of signers) {
    await db.execute(sql`
      INSERT INTO "esign_signers" ("id", "envelope_id", "company_id", "position", "name", "email", "role", "weight", "interested")
      VALUES (${crypto.randomUUID()}, ${envelopeId}, ${companyId}, ${pos++}, ${s.name}, ${s.email.toLowerCase()}, ${s.role ?? "Director"}, ${s.weight ?? 1}, ${Boolean(s.interested)})`);
  }
}

async function loadSigners(envelopeIds: string[]): Promise<Map<string, SignerRecord[]>> {
  const out = new Map<string, SignerRecord[]>();
  if (envelopeIds.length === 0) return out;
  const db = await getDb();
  const rows = rowsOf(
    await db.execute(
      sql`SELECT * FROM "esign_signers" WHERE "envelope_id" IN (${sql.join(envelopeIds.map((i) => sql`${i}`), sql`, `)}) ORDER BY "position" ASC`,
    ),
  );
  for (const r of rows) {
    const k = String(r.envelope_id);
    out.set(k, [...(out.get(k) ?? []), mapSigner(r)]);
  }
  return out;
}

export async function listEnvelopes(companyId: string, opts: { meetingId?: string } = {}): Promise<EnvelopeRecord[]> {
  await ensureEsignTables();
  const db = await getDb();
  const rows = rowsOf(
    await db.execute(
      opts.meetingId
        ? sql`SELECT * FROM "esign_envelopes" WHERE "company_id" = ${companyId} AND "meeting_id" = ${opts.meetingId} ORDER BY "created_at" DESC`
        : sql`SELECT * FROM "esign_envelopes" WHERE "company_id" = ${companyId} ORDER BY "created_at" DESC LIMIT 200`,
    ),
  );
  const signers = await loadSigners(rows.map((r) => String(r.id)));
  const envs = rows.map((r) => mapEnvelope(r, signers.get(String(r.id)) ?? []));
  for (const e of envs) await refreshIfDue(e);
  return envs;
}

/** Owning company of an envelope, for access checks. */
export async function envelopeCompanyId(id: string): Promise<string | null> {
  await ensureEsignTables();
  const db = await getDb();
  const r = rowsOf(await db.execute(sql`SELECT "company_id" FROM "esign_envelopes" WHERE "id" = ${id} LIMIT 1`))[0];
  return r ? String(r.company_id) : null;
}

export async function getEnvelope(id: string, companyId: string): Promise<EnvelopeRecord | null> {
  await ensureEsignTables();
  const db = await getDb();
  const r = rowsOf(await db.execute(sql`SELECT * FROM "esign_envelopes" WHERE "id" = ${id} AND "company_id" = ${companyId} LIMIT 1`))[0];
  if (!r) return null;
  const env = mapEnvelope(r, (await loadSigners([id])).get(id) ?? []);
  await refreshIfDue(env);
  return env;
}

/** Closes a past-due envelope on read, so outcomes don't wait for a cron. */
async function refreshIfDue(env: EnvelopeRecord): Promise<void> {
  if (env.status !== "sent" || !env.dueAt || new Date(env.dueAt).getTime() > Date.now()) return;
  await recomputeOutcome(env.id, env.companyId, "system");
  const db = await getDb();
  const r = rowsOf(await db.execute(sql`SELECT "status", "outcome_reason", "closed_at" FROM "esign_envelopes" WHERE "id" = ${env.id}`))[0];
  if (r) {
    env.status = r.status as EnvelopeStatus;
    env.outcomeReason = String(r.outcome_reason ?? "");
    env.closedAt = iso(r.closed_at);
  }
}

export async function updateDraft(id: string, companyId: string, input: { title: string; body: string; rule: ApprovalRule; signers: NewSigner[]; dueAt: string | null; note?: string }, actor: string): Promise<boolean> {
  const env = await getEnvelope(id, companyId);
  if (!env || env.status !== "draft") return false;
  const db = await getDb();
  const changed = env.title !== input.title || env.body !== input.body;
  await db.execute(sql`
    UPDATE "esign_envelopes" SET "title" = ${input.title}, "body" = ${input.body}, "body_hash" = ${documentHash(input.title, input.body)},
      "rule" = ${input.rule}, "due_at" = ${input.dueAt}, "version" = "version" + ${changed ? 1 : 0}
    WHERE "id" = ${id} AND "company_id" = ${companyId} AND "status" = 'draft'`);
  await replaceSigners(id, companyId, input.signers);
  if (changed) await addVersion({ companyId, subjectType: "envelope", subjectId: id, title: input.title, body: input.body, note: input.note ?? "Edited", createdBy: actor });
  await appendEnvelopeEvent(id, companyId, { actor, action: "edited", detail: { textChanged: changed, signers: input.signers.length } });
  return true;
}

/**
 * Sends the envelope: freezes the text, issues one private link per signer. Returns the raw links so the
 * caller can email them (and, when no email provider is configured, show them once to the organiser).
 */
export async function sendEnvelope(id: string, companyId: string, actor: string, meta: { ip: string; userAgent: string }): Promise<Array<{ signerId: string; name: string; email: string; token: string }> | null> {
  const env = await getEnvelope(id, companyId);
  if (!env || env.status !== "draft" || env.signers.length === 0) return null;
  const db = await getDb();
  const due = env.dueAt ? new Date(env.dueAt) : new Date(Date.now() + 7 * 86_400_000);
  const linkExpiry = new Date(Math.max(due.getTime(), Date.now()) + 30 * 86_400_000).toISOString();
  const out: Array<{ signerId: string; name: string; email: string; token: string }> = [];
  for (const s of env.signers) {
    const token = newSigningToken();
    await db.execute(sql`UPDATE "esign_signers" SET "token_hash" = ${hashToken(token)}, "token_expires_at" = ${linkExpiry}, "notified_at" = now() WHERE "id" = ${s.id} AND "company_id" = ${companyId}`);
    out.push({ signerId: s.id, name: s.name, email: s.email, token });
  }
  await db.execute(sql`UPDATE "esign_envelopes" SET "status" = 'sent', "sent_at" = now(), "due_at" = ${due.toISOString()}, "outcome_reason" = 'Waiting for responses.' WHERE "id" = ${id} AND "company_id" = ${companyId}`);
  await appendEnvelopeEvent(id, companyId, {
    actor,
    action: "sent",
    ip: meta.ip,
    userAgent: meta.userAgent,
    detail: { documentHash: env.bodyHash, version: env.version, dueAt: due.toISOString(), signers: env.signers.map((s) => ({ name: s.name, email: s.email })) },
  });
  return out;
}

/** New links for signers who have not answered (old links stop working). */
export async function reissueLinks(id: string, companyId: string, actor: string, signerId?: string): Promise<Array<{ signerId: string; name: string; email: string; token: string }>> {
  const env = await getEnvelope(id, companyId);
  if (!env || env.status !== "sent") return [];
  const db = await getDb();
  const out: Array<{ signerId: string; name: string; email: string; token: string }> = [];
  for (const s of env.signers) {
    if (s.decision || (signerId && s.id !== signerId)) continue;
    const token = newSigningToken();
    await db.execute(sql`UPDATE "esign_signers" SET "token_hash" = ${hashToken(token)}, "otp_hash" = NULL, "otp_attempts" = 0, "notified_at" = now() WHERE "id" = ${s.id} AND "company_id" = ${companyId}`);
    out.push({ signerId: s.id, name: s.name, email: s.email, token });
  }
  await appendEnvelopeEvent(id, companyId, { actor, action: "reminded", detail: { signers: out.map((s) => s.email) } });
  return out;
}

export async function voidEnvelope(id: string, companyId: string, actor: string, reason: string): Promise<boolean> {
  const env = await getEnvelope(id, companyId);
  if (!env || isFinal(env.status)) return false;
  const db = await getDb();
  await db.execute(sql`UPDATE "esign_envelopes" SET "status" = 'voided', "closed_at" = now(), "outcome_reason" = ${`Withdrawn: ${reason || "no reason given"}`} WHERE "id" = ${id} AND "company_id" = ${companyId}`);
  await db.execute(sql`UPDATE "esign_signers" SET "token_hash" = NULL WHERE "envelope_id" = ${id} AND "company_id" = ${companyId}`);
  await appendEnvelopeEvent(id, companyId, { actor, action: "voided", detail: { reason } });
  return true;
}

/** Re-opens a sent envelope as a new draft version: earlier answers are kept in the log but cleared. */
export async function reviseEnvelope(id: string, companyId: string, actor: string): Promise<boolean> {
  const env = await getEnvelope(id, companyId);
  if (!env || env.status !== "sent") return false;
  const db = await getDb();
  await db.execute(sql`UPDATE "esign_envelopes" SET "status" = 'draft', "sent_at" = NULL, "outcome_reason" = 'Being revised.' WHERE "id" = ${id} AND "company_id" = ${companyId}`);
  await db.execute(sql`
    UPDATE "esign_signers" SET "token_hash" = NULL, "status" = 'pending', "decision" = NULL, "comment" = '', "signature_kind" = NULL,
      "signature_text" = NULL, "signature_image" = NULL, "otp_hash" = NULL, "otp_verified_at" = NULL, "verification" = NULL,
      "responded_at" = NULL, "viewed_at" = NULL, "document_hash" = NULL
    WHERE "envelope_id" = ${id} AND "company_id" = ${companyId}`);
  await appendEnvelopeEvent(id, companyId, { actor, action: "revised", detail: { previousVersion: env.version, clearedResponses: env.signers.filter((s) => s.decision).length } });
  return true;
}

export async function recomputeOutcome(id: string, companyId: string, actor: string): Promise<EnvelopeStatus> {
  const db = await getDb();
  const r = rowsOf(await db.execute(sql`SELECT * FROM "esign_envelopes" WHERE "id" = ${id} AND "company_id" = ${companyId}`))[0];
  if (!r || r.status !== "sent") return (r?.status as EnvelopeStatus) ?? "draft";
  const signers = (await loadSigners([id])).get(id) ?? [];
  const windowClosed = r.due_at ? new Date(r.due_at as string).getTime() <= Date.now() : false;
  const outcome = decideOutcome(
    r.rule as ApprovalRule,
    signers.map((s) => ({ decision: s.decision, weight: s.weight, interested: s.interested })),
    windowClosed,
  );
  if (outcome.status === "sent") {
    await db.execute(sql`UPDATE "esign_envelopes" SET "outcome_reason" = ${outcome.reason} WHERE "id" = ${id}`);
    return "sent";
  }
  const certificateHash = await certificateHashFor(id, companyId);
  const updated = rowsOf(
    await db.execute(sql`
      UPDATE "esign_envelopes" SET "status" = ${outcome.status}, "outcome_reason" = ${outcome.reason}, "closed_at" = now(), "certificate_hash" = ${certificateHash}
      WHERE "id" = ${id} AND "status" = 'sent' RETURNING "id"`),
  );
  if (updated.length) {
    await db.execute(sql`UPDATE "esign_signers" SET "token_expires_at" = LEAST(COALESCE("token_expires_at", now() + interval '30 days'), now() + interval '30 days') WHERE "envelope_id" = ${id}`);
    await appendEnvelopeEvent(id, companyId, { actor, action: "closed", detail: { status: outcome.status, reason: outcome.reason, certificateHash } });
  }
  return outcome.status;
}

/** One hash over the document and every answer: the fingerprint printed on the certificate. */
async function certificateHashFor(id: string, companyId: string): Promise<string> {
  const db = await getDb();
  const r = rowsOf(await db.execute(sql`SELECT "body_hash" FROM "esign_envelopes" WHERE "id" = ${id} AND "company_id" = ${companyId}`))[0];
  const signers = (await loadSigners([id])).get(id) ?? [];
  const events = await listEnvelopeEvents(id, companyId);
  const material = JSON.stringify({
    documentHash: r?.body_hash,
    signers: signers.map((s) => [s.email, s.decision, s.respondedAt, s.documentHash, s.verification, s.signatureText, s.signatureImage ? crypto.createHash("sha256").update(s.signatureImage).digest("hex") : null]),
    lastEvent: events[events.length - 1]?.hash ?? null,
  });
  return crypto.createHash("sha256").update(material).digest("hex");
}

export function verifyEnvelopeEvents(events: EnvelopeEvent[]) {
  return verifyEventChain(events);
}

// ── Signer side (token-addressed) ────────────────────────────────────────────

export interface SignerSession {
  signer: SignerRecord & { otpHash: string | null; otpExpiresAt: string | null; otpAttempts: number; otpVerifiedAt: string | null };
  envelope: EnvelopeRecord;
}

export async function findByToken(token: string): Promise<SignerSession | null> {
  if (typeof token !== "string" || token.length < 30 || token.length > 100) return null;
  await ensureEsignTables();
  const db = await getDb();
  const r = rowsOf(
    await db.execute(sql`SELECT * FROM "esign_signers" WHERE "token_hash" = ${hashToken(token)} AND ("token_expires_at" IS NULL OR "token_expires_at" > now()) LIMIT 1`),
  )[0];
  if (!r) return null;
  const env = await getEnvelope(String(r.envelope_id), String(r.company_id));
  if (!env) return null;
  return {
    signer: {
      ...mapSigner(r),
      otpHash: (r.otp_hash as string | null) ?? null,
      otpExpiresAt: iso(r.otp_expires_at),
      otpAttempts: Number(r.otp_attempts ?? 0),
      otpVerifiedAt: iso(r.otp_verified_at),
    },
    envelope: env,
  };
}

const otpPepper = () => resolveServerSecret("esign-otp");

export async function markViewed(s: SignerSession, meta: { ip: string; userAgent: string }): Promise<void> {
  if (s.signer.viewedAt) return;
  const db = await getDb();
  const res = rowsOf(
    await db.execute(sql`UPDATE "esign_signers" SET "viewed_at" = now(), "status" = CASE WHEN "status" = 'pending' THEN 'viewed' ELSE "status" END WHERE "id" = ${s.signer.id} AND "viewed_at" IS NULL RETURNING "id"`),
  );
  if (res.length) {
    await appendEnvelopeEvent(s.envelope.id, s.envelope.companyId, { actor: `${s.signer.name} <${s.signer.email}>`, action: "viewed", ip: meta.ip, userAgent: meta.userAgent, detail: { documentHash: s.envelope.bodyHash } });
  }
}

/** Creates a fresh one-time code for this signer and returns it (the caller emails it). */
export async function issueOtp(s: SignerSession, meta: { ip: string; userAgent: string }): Promise<string> {
  const otp = newOtp();
  const db = await getDb();
  await db.execute(sql`
    UPDATE "esign_signers" SET "otp_hash" = ${hashSecret(`${s.signer.id}:${otp}`, otpPepper())}, "otp_expires_at" = ${new Date(Date.now() + OTP_TTL_MS).toISOString()}, "otp_attempts" = 0
    WHERE "id" = ${s.signer.id}`);
  await appendEnvelopeEvent(s.envelope.id, s.envelope.companyId, { actor: `${s.signer.name} <${s.signer.email}>`, action: "otp_sent", ip: meta.ip, userAgent: meta.userAgent, detail: { to: s.signer.email } });
  return otp;
}

export async function checkOtp(s: SignerSession, code: string): Promise<"ok" | "wrong" | "expired" | "locked"> {
  if (!s.signer.otpHash || !s.signer.otpExpiresAt) return "expired";
  if (s.signer.otpAttempts >= OTP_MAX_ATTEMPTS) return "locked";
  if (new Date(s.signer.otpExpiresAt).getTime() < Date.now()) return "expired";
  const db = await getDb();
  const want = hashSecret(`${s.signer.id}:${String(code).trim()}`, otpPepper());
  if (/^\d{6}$/.test(String(code).trim()) && safeEqualHex(want, s.signer.otpHash)) {
    await db.execute(sql`UPDATE "esign_signers" SET "otp_verified_at" = now(), "otp_hash" = NULL WHERE "id" = ${s.signer.id}`);
    return "ok";
  }
  await db.execute(sql`UPDATE "esign_signers" SET "otp_attempts" = "otp_attempts" + 1 WHERE "id" = ${s.signer.id}`);
  return s.signer.otpAttempts + 1 >= OTP_MAX_ATTEMPTS ? "locked" : "wrong";
}

export async function recordResponse(
  s: SignerSession,
  input: { decision: Decision; comment: string; signatureKind: "typed" | "drawn" | null; signatureText: string | null; signatureImage: string | null; verification: Verification },
  meta: { ip: string; userAgent: string },
): Promise<boolean> {
  const db = await getDb();
  const res = rowsOf(
    await db.execute(sql`
      UPDATE "esign_signers" SET "decision" = ${input.decision}, "comment" = ${input.comment}, "status" = 'responded',
        "signature_kind" = ${input.signatureKind}, "signature_text" = ${input.signatureText}, "signature_image" = ${input.signatureImage},
        "verification" = ${input.verification}, "responded_at" = now(), "ip" = ${meta.ip.slice(0, 64)}, "user_agent" = ${meta.userAgent.slice(0, 300)},
        "document_hash" = ${s.envelope.bodyHash}
      WHERE "id" = ${s.signer.id} AND "decision" IS NULL RETURNING "id"`),
  );
  if (!res.length) return false;
  await appendEnvelopeEvent(s.envelope.id, s.envelope.companyId, {
    actor: `${s.signer.name} <${s.signer.email}>`,
    action: "responded",
    ip: meta.ip,
    userAgent: meta.userAgent,
    detail: {
      decision: input.decision,
      verification: input.verification,
      documentHash: s.envelope.bodyHash,
      signature: input.signatureKind === "typed" ? input.signatureText : input.signatureImage ? `drawn:${crypto.createHash("sha256").update(input.signatureImage).digest("hex")}` : null,
      comment: input.comment || undefined,
    },
  });
  await recomputeOutcome(s.envelope.id, s.envelope.companyId, "system");
  return true;
}
