import { eq, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { rowsOf } from "@/lib/security/store";
import { sha256Hex } from "@/lib/audit/trail";
import { logger } from "@/lib/logger";
import { decryptSecret, encryptSecret } from "@/lib/security/crypto";
import { AGREEMENT_FILE_CATEGORY, AGREEMENT_LABEL, AGREEMENT_PREFIX, isAgreementType, type AgreementType } from "@/lib/esign/agreements";
import { appendEnvelopeEvent, getEnvelope, recomputeOutcome, type EnvelopeRecord } from "@/lib/esign/store";
import {
  activateInvitation,
  createSignRequest,
  deleteInvitation,
  fetchDocumentPdf,
  getDocumentDetails,
  leegalityConfig,
  LeegalityError,
  reactivateDocument,
  resendInvitations,
  verificationFor,
  walletUnused,
  withRedirect,
  type LeegalityConfig,
  type LeegalityDetails,
  type LeegalityMethod,
  type StampChoice,
} from "./leegality";
import { chargeForSend, reverseCharge } from "@/lib/esign/wallet/wallet";
import type { SigningQuote } from "@/lib/esign/wallet/prices";

/**
 * Links an e-sign envelope to the document a provider holds. The envelope, its signers and its
 * hash-chained events stay the company's record; the provider runs identity checks (Aadhaar eSign,
 * DSC), attaches e-stamp paper and holds the signed PDF until we copy it into the company's documents.
 * Rows are always read with the envelope's company id.
 *
 * Signing links are bearer links to one signer's invitation, so they are kept encrypted under the
 * company's key, bound to the envelope and signer email, and never sent to the browser after sending.
 */

export type EsignProviderId = "builtin" | "leegality";

export function activeAgreementProvider(): EsignProviderId {
  return leegalityConfig() ? "leegality" : "builtin";
}

/** What we last saw of one signer's Leegality invitation (no link). */
export interface InviteState {
  email: string;
  name: string;
  active: boolean;
  expired: boolean;
  signed: boolean;
  rejected: boolean;
  expiresAt: string | null;
  certificateName: string | null;
  failureReason: string;
}

export interface ProviderLink {
  envelopeId: string;
  companyId: string;
  provider: "leegality";
  externalId: string;
  pdfSha256: string;
  pdfBytes: number;
  status: string;
  syncedAt: string | null;
  production: boolean;
  method: LeegalityMethod;
  docType: AgreementType;
  stamp: (StampChoice & { papers?: Array<{ series: string; amount: string; serialNumber: string }>; state?: string }) | null;
  signingOrder: boolean;
  invites: InviteState[];
  signerCount: number;
  signedFileId: string | null;
  auditFileId: string | null;
  archivedAt: string | null;
}

let ready: Promise<void> | null = null;
export function ensureProviderTable(): Promise<void> {
  ready ??= (async () => {
    const db = await getDb();
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "esign_provider_documents" (
        "envelope_id" text PRIMARY KEY,
        "company_id" text NOT NULL,
        "provider" text NOT NULL,
        "external_id" text NOT NULL UNIQUE,
        "pdf_sha256" text NOT NULL,
        "pdf_bytes" integer NOT NULL DEFAULT 0,
        "status" text NOT NULL DEFAULT 'SENT',
        "production" boolean NOT NULL DEFAULT false,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "synced_at" timestamptz
      )`);
    for (const col of [
      sql`ADD COLUMN IF NOT EXISTS "method" text NOT NULL DEFAULT 'aadhaar'`,
      sql`ADD COLUMN IF NOT EXISTS "doc_type" text NOT NULL DEFAULT 'other'`,
      sql`ADD COLUMN IF NOT EXISTS "stamp" jsonb`,
      sql`ADD COLUMN IF NOT EXISTS "signing_order" boolean NOT NULL DEFAULT false`,
      sql`ADD COLUMN IF NOT EXISTS "sign_links" jsonb NOT NULL DEFAULT '[]'::jsonb`,
      sql`ADD COLUMN IF NOT EXISTS "invites" jsonb NOT NULL DEFAULT '[]'::jsonb`,
      sql`ADD COLUMN IF NOT EXISTS "signer_count" integer NOT NULL DEFAULT 0`,
      sql`ADD COLUMN IF NOT EXISTS "signed_file_id" text`,
      sql`ADD COLUMN IF NOT EXISTS "audit_file_id" text`,
      sql`ADD COLUMN IF NOT EXISTS "archived_at" timestamptz`,
    ]) {
      await db.execute(sql`ALTER TABLE "esign_provider_documents" ${col}`);
    }
    await db.execute(sql`CREATE INDEX IF NOT EXISTS "esign_provider_documents_company_idx" ON "esign_provider_documents" ("company_id", "created_at")`);
  })().catch((e) => {
    ready = null;
    throw e;
  });
  return ready;
}

const json = <T>(v: unknown, fallback: T): T => {
  if (v === null || v === undefined) return fallback;
  if (typeof v === "string") {
    try {
      return JSON.parse(v) as T;
    } catch {
      return fallback;
    }
  }
  return v as T;
};
const iso = (v: unknown) => (v ? new Date(v as string).toISOString() : null);

function mapLink(r: Record<string, unknown>): ProviderLink {
  const method = String(r.method ?? "aadhaar");
  return {
    envelopeId: String(r.envelope_id),
    companyId: String(r.company_id),
    provider: "leegality",
    externalId: String(r.external_id),
    pdfSha256: String(r.pdf_sha256),
    pdfBytes: Number(r.pdf_bytes ?? 0),
    status: String(r.status),
    syncedAt: iso(r.synced_at),
    production: Boolean(r.production),
    method: (method === "dsc" || method === "aadhaar_estamp" ? method : "aadhaar") as LeegalityMethod,
    docType: isAgreementType(r.doc_type) ? r.doc_type : "other",
    stamp: json(r.stamp, null),
    signingOrder: Boolean(r.signing_order),
    invites: json<InviteState[]>(r.invites, []),
    signerCount: Number(r.signer_count ?? 0),
    signedFileId: (r.signed_file_id as string | null) ?? null,
    auditFileId: (r.audit_file_id as string | null) ?? null,
    archivedAt: iso(r.archived_at),
  };
}

export async function getProviderLink(envelopeId: string, companyId: string): Promise<ProviderLink | null> {
  await ensureProviderTable();
  const db = await getDb();
  const r = rowsOf(await db.execute(sql`SELECT * FROM "esign_provider_documents" WHERE "envelope_id" = ${envelopeId} AND "company_id" = ${companyId}`))[0];
  return r ? mapLink(r) : null;
}

export async function listProviderLinks(companyId: string): Promise<Map<string, ProviderLink>> {
  await ensureProviderTable();
  const db = await getDb();
  const rows = rowsOf(await db.execute(sql`SELECT * FROM "esign_provider_documents" WHERE "company_id" = ${companyId}`));
  return new Map(rows.map((r) => [String(r.envelope_id), mapLink(r)]));
}

export async function findLinkByExternalId(externalId: string): Promise<ProviderLink | null> {
  await ensureProviderTable();
  const db = await getDb();
  const r = rowsOf(await db.execute(sql`SELECT * FROM "esign_provider_documents" WHERE "external_id" = ${externalId} AND "provider" = 'leegality'`))[0];
  return r ? mapLink(r) : null;
}

// ── Usage (every company draws on Stakethread's one Leegality wallet) ─────────

/**
 * Optional safety limit on Leegality signers a company may send each calendar month (IST).
 * Customers pay for their own signatures from a prepaid balance, so there is no limit unless
 * LEEGALITY_MONTHLY_SIGNER_CAP is set (0 or unset = no limit).
 */
export function monthlySignerCap(): number {
  const n = Number(process.env.LEEGALITY_MONTHLY_SIGNER_CAP?.trim() || 0);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
}

function istMonthStart(now = new Date()): Date {
  const ist = new Date(now.getTime() + 330 * 60_000);
  return new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), 1) - 330 * 60_000);
}

export async function signersUsedThisMonth(companyId: string, now = new Date()): Promise<number> {
  await ensureProviderTable();
  const db = await getDb();
  const r = rowsOf(
    await db.execute(sql`SELECT COALESCE(SUM("signer_count"), 0) AS n FROM "esign_provider_documents" WHERE "company_id" = ${companyId} AND "created_at" >= ${istMonthStart(now).toISOString()}`),
  )[0];
  return Number(r?.n ?? 0);
}

export async function usageSummary(companyId: string): Promise<{ used: number; cap: number }> {
  return { used: await signersUsedThisMonth(companyId), cap: monthlySignerCap() };
}

// ── Sending ──────────────────────────────────────────────────────────────────

const MAX_PDF = 15 * 1024 * 1024;

/** Decodes and checks a base64 PDF from the browser. Returns an error string when it is not usable. */
export function decodePdf(b64: unknown): Uint8Array | string {
  if (typeof b64 !== "string" || b64.length < 20) return "Attach the agreement as a PDF.";
  const clean = b64.replace(/^data:application\/pdf;base64,/, "");
  if (clean.length > Math.ceil((MAX_PDF * 4) / 3) + 8) return "The PDF is larger than 15 MB.";
  const bytes = new Uint8Array(Buffer.from(clean, "base64"));
  if (bytes.length < 5 || String.fromCharCode(...bytes.slice(0, 5)) !== "%PDF-") return "That file is not a PDF.";
  if (bytes.length > MAX_PDF) return "The PDF is larger than 15 MB.";
  return bytes;
}

const linkAad = (envelopeId: string, email: string) => `esign-link:${envelopeId}:${email.toLowerCase()}`;

function sealLinks(companyId: string, envelopeId: string, links: Array<{ email: string; url: string }>) {
  return links.map((l) => ({ email: l.email.toLowerCase(), url: encryptSecret(l.url, companyId, linkAad(envelopeId, l.email)) }));
}

async function signLinks(link: ProviderLink): Promise<Map<string, string>> {
  const db = await getDb();
  const r = rowsOf(await db.execute(sql`SELECT "sign_links" FROM "esign_provider_documents" WHERE "envelope_id" = ${link.envelopeId} AND "company_id" = ${link.companyId}`))[0];
  const out = new Map<string, string>();
  for (const l of json<Array<{ email: string; url: string }>>(r?.sign_links, [])) {
    try {
      out.set(l.email, decryptSecret(l.url, link.companyId, linkAad(link.envelopeId, l.email)));
    } catch {
      logger.warn("Leegality sign link could not be decrypted", { envelopeId: link.envelopeId });
    }
  }
  return out;
}

export interface SendOptions {
  method: LeegalityMethod;
  docType: AgreementType;
  stamp: StampChoice | null;
  /** Receives the signed copy from Leegality when everyone has signed (the sender). */
  cc: Array<{ name: string; email: string }>;
  /** Where Leegality sends the signer after signing. */
  redirectUrl: string | null;
  /** Charged to the company's prepaid signing balance before the document goes to Leegality. */
  charge?: { orgId: string; quote: SigningQuote } | null;
}

/**
 * Sends a draft envelope through Leegality. On success the envelope is marked sent (no Stakethread
 * signing links are issued) and the provider's per-signer links are returned for delivery.
 */
export async function sendViaLeegality(
  env: EnvelopeRecord,
  actor: string,
  pdf: Uint8Array,
  meta: { ip: string; userAgent: string },
  opts: SendOptions = { method: "aadhaar", docType: "other", stamp: null, cc: [], redirectUrl: null },
): Promise<{ links: Array<{ name: string; email: string; url: string | null }>; pdfSha256: string } | string> {
  const cfg = leegalityConfig();
  if (!cfg) return "Leegality is not set up.";
  if (!cfg.workflows[opts.method]) return "That signing method is not set up yet. Choose another.";
  if (opts.method === "aadhaar_estamp" && !opts.stamp) return "Choose the state and the stamp duty for the e-stamp paper.";
  if (env.status !== "draft" || env.signers.length === 0) return "Only a draft with at least one signer can be sent.";
  await ensureProviderTable();

  const cap = monthlySignerCap();
  if (cap > 0) {
    const used = await signersUsedThisMonth(env.companyId);
    if (used + env.signers.length > cap) {
      return `This company has used ${used} of its ${cap} Aadhaar eSign and DSC signatures this month. Send this one with the simple e-signature, or write to support to raise the limit.`;
    }
  }
  try {
    const unused = await walletUnused(cfg);
    if (unused !== null && unused < env.signers.length) {
      logger.error("Leegality wallet is out of eSign credits", { unused });
      return "Aadhaar eSign is paused for a moment while we top up signing credits. Use the simple e-signature, or try again later.";
    }
    if (unused !== null && unused < 30) logger.warn("Leegality wallet is low", { unused });
  } catch (e) {
    // The wallet check is advisory; Leegality refuses the request itself if there are no credits.
    logger.warn("Leegality wallet check failed", { error: e instanceof Error ? e.message : String(e) });
  }

  const pdfSha256 = sha256Hex(pdf);
  if (opts.charge) {
    const paid = await chargeForSend({ companyId: env.companyId, orgId: opts.charge.orgId, envelopeId: env.id, title: env.title, quote: opts.charge.quote, actor });
    if (!paid.ok) return paid.message;
  }
  let created;
  try {
    created = await createSignRequest(cfg, {
      fileName: env.title,
      pdfBase64: Buffer.from(pdf).toString("base64"),
      reference: `stakethread-${env.id}`,
      invitees: env.signers.map((s) => ({ name: s.name, email: s.email })),
      method: opts.method,
      stamp: opts.method === "aadhaar_estamp" ? opts.stamp : null,
      cc: opts.cc,
    });
  } catch (e) {
    const msg = e instanceof LeegalityError ? `Leegality: ${e.message}` : "Could not reach Leegality. Try again in a minute.";
    if (opts.charge) await reverseCharge(env.companyId, env.id, msg).catch((err) => logger.error("Signing charge not reversed", { envelopeId: env.id, error: err instanceof Error ? err.message : String(err) }));
    return opts.charge ? `${msg} Nothing was taken from the signing balance.` : msg;
  }
  const byEmail = new Map(created.invitees.map((i) => [i.email, i]));
  const links = env.signers.map((s, i) => {
    const inv = byEmail.get(s.email.toLowerCase()) ?? created.invitees[i];
    return { name: s.name, email: s.email.toLowerCase(), url: inv?.signUrl ?? null, active: inv?.active ?? true };
  });
  const invites: InviteState[] = links.map((l) => ({ email: l.email, name: l.name, active: l.active, expired: false, signed: false, rejected: false, expiresAt: null, certificateName: null, failureReason: "" }));
  const signingOrder = links.some((l) => !l.active);

  const db = await getDb();
  const due = env.dueAt ? new Date(env.dueAt) : new Date(Date.now() + 7 * 86_400_000);
  await db.execute(sql`
    INSERT INTO "esign_provider_documents" ("envelope_id", "company_id", "provider", "external_id", "pdf_sha256", "pdf_bytes", "production",
      "method", "doc_type", "stamp", "signing_order", "sign_links", "invites", "signer_count")
    VALUES (${env.id}, ${env.companyId}, 'leegality', ${created.documentId}, ${pdfSha256}, ${pdf.length}, ${cfg.production},
      ${opts.method}, ${opts.docType}, ${opts.stamp ? JSON.stringify(opts.stamp) : null}::jsonb, ${signingOrder},
      ${JSON.stringify(sealLinks(env.companyId, env.id, links.filter((l): l is typeof l & { url: string } => Boolean(l.url))))}::jsonb,
      ${JSON.stringify(invites)}::jsonb, ${env.signers.length})`);
  await db.execute(sql`
    UPDATE "esign_envelopes" SET "status" = 'sent', "sent_at" = now(), "due_at" = ${due.toISOString()}, "outcome_reason" = 'Waiting for signatures on Leegality.'
    WHERE "id" = ${env.id} AND "company_id" = ${env.companyId} AND "status" = 'draft'`);
  await db.execute(sql`UPDATE "esign_signers" SET "token_hash" = NULL, "notified_at" = now() WHERE "envelope_id" = ${env.id} AND "company_id" = ${env.companyId}`);
  await appendEnvelopeEvent(env.id, env.companyId, {
    actor,
    action: "sent",
    ip: meta.ip,
    userAgent: meta.userAgent,
    detail: {
      provider: "leegality",
      providerDocumentId: created.documentId,
      method: opts.method,
      stamp: opts.method === "aadhaar_estamp" ? opts.stamp : undefined,
      signingOrder,
      sandbox: !cfg.production,
      pdfSha256,
      textHash: env.bodyHash,
      dueAt: due.toISOString(),
      signers: env.signers.map((s) => ({ name: s.name, email: s.email })),
    },
  });
  return { pdfSha256, links: links.map((l) => ({ name: l.name, email: l.email, url: l.url ? withRedirect(l.url, opts.redirectUrl) : null })) };
}

// ── Following up ─────────────────────────────────────────────────────────────

export type FollowUp = { ok: true; message: string } | { ok: false; error: string; status: number };

const fail = (e: unknown): FollowUp => ({ ok: false, status: 502, error: e instanceof LeegalityError ? `Leegality: ${e.message}` : "Could not reach Leegality. Try again in a minute." });

/** Has Leegality email the invitation again to everyone (or one signer) who hasn't signed. */
export async function remindViaLeegality(link: ProviderLink, email?: string): Promise<FollowUp> {
  const cfg = leegalityConfig();
  if (!cfg) return { ok: false, status: 409, error: "Leegality is not set up." };
  const urls = await signLinks(link);
  const pending = link.invites.filter((i) => !i.signed && !i.rejected && !i.expired && (!email || i.email === email.toLowerCase()));
  const targets = pending.map((i) => urls.get(i.email)).filter((u): u is string => Boolean(u));
  if (!targets.length) return { ok: false, status: 409, error: "Nobody is waiting to sign." };
  try {
    const res = await resendInvitations(cfg, targets);
    const sent = res.filter((r) => r.ok).length;
    if (!sent) return { ok: false, status: 409, error: res[0]?.message || "Leegality did not resend the invitation." };
    return { ok: true, message: `Leegality emailed ${sent} reminder${sent === 1 ? "" : "s"}.` };
  } catch (e) {
    return fail(e);
  }
}

/** Signing order: lets this signer sign now instead of waiting for the people before them. */
export async function activateSignerViaLeegality(link: ProviderLink, email: string): Promise<FollowUp> {
  const cfg = leegalityConfig();
  if (!cfg) return { ok: false, status: 409, error: "Leegality is not set up." };
  const inv = link.invites.find((i) => i.email === email.toLowerCase());
  if (!inv || inv.signed || inv.rejected || inv.expired || inv.active) return { ok: false, status: 409, error: "This signer can already sign, or has finished." };
  const url = (await signLinks(link)).get(inv.email);
  if (!url) return { ok: false, status: 409, error: "No Leegality invitation for this signer." };
  try {
    await activateInvitation(cfg, url);
  } catch (e) {
    return fail(e);
  }
  await appendEnvelopeEvent(link.envelopeId, link.companyId, { actor: "Leegality", action: "signer_activated", detail: { provider: "leegality", email: inv.email } });
  return { ok: true, message: `${inv.name} can sign now.` };
}

/** Re-opens expired invitations (missed deadline or a failed name check) for more days. */
export async function reopenViaLeegality(link: ProviderLink, days: number): Promise<FollowUp> {
  const cfg = leegalityConfig();
  if (!cfg) return { ok: false, status: 409, error: "Leegality is not set up." };
  if (!link.invites.some((i) => i.expired && !i.signed)) return { ok: false, status: 409, error: "No invitation has expired." };
  try {
    await reactivateDocument(cfg, link.externalId, days);
  } catch (e) {
    return fail(e);
  }
  await appendEnvelopeEvent(link.envelopeId, link.companyId, { actor: "Leegality", action: "reopened", detail: { provider: "leegality", days } });
  return { ok: true, message: `Expired invitations are open again for ${days} days.` };
}

/** Before withdrawing: removes the unsigned invitations on Leegality so nobody can sign a withdrawn document. */
export async function withdrawOnLeegality(link: ProviderLink): Promise<void> {
  const cfg = leegalityConfig();
  if (!cfg) return;
  const urls = await signLinks(link);
  for (const i of link.invites) {
    const url = urls.get(i.email);
    if (!url || i.signed || i.rejected) continue;
    await deleteInvitation(cfg, url).catch((e) => logger.warn("Leegality invitation not removed", { error: e instanceof Error ? e.message : String(e) }));
  }
}

// ── Reading state back ───────────────────────────────────────────────────────

export interface SyncChange {
  name: string;
  email: string;
  decision: "sign" | "decline";
  verification: string;
}

function matchInvitation(details: LeegalityDetails, email: string, index: number, total: number) {
  return details.invitations.find((x) => x.email && x.email === email.toLowerCase()) ?? (details.invitations.length === total ? details.invitations[index] : undefined);
}

/**
 * Reads the document's state from Leegality and records any new signature, rejection or expiry on the
 * envelope (as hash-chained events), then recomputes the outcome. When the document is complete, the
 * signed PDF and Leegality's audit trail are copied into the company's documents. Safe to call repeatedly.
 */
export async function syncFromLeegality(link: ProviderLink, cfgIn?: LeegalityConfig | null): Promise<{ changes: SyncChange[]; status: string; archived: boolean } | string> {
  const cfg = cfgIn ?? leegalityConfig();
  if (!cfg) return "Leegality is not set up.";
  const env = await getEnvelope(link.envelopeId, link.companyId);
  if (!env) return "Not found.";
  let details: LeegalityDetails;
  try {
    details = await getDocumentDetails(cfg, link.externalId);
  } catch (e) {
    return e instanceof LeegalityError ? `Leegality: ${e.message}` : "Could not reach Leegality.";
  }
  const db = await getDb();
  const changes: SyncChange[] = [];
  const before = new Map(link.invites.map((i) => [i.email, i]));
  const invites: InviteState[] = [];
  for (let i = 0; i < env.signers.length; i++) {
    const s = env.signers[i]!;
    const inv = matchInvitation(details, s.email, i, env.signers.length);
    const prev = before.get(s.email.toLowerCase());
    invites.push({
      email: s.email.toLowerCase(),
      name: s.name,
      active: inv?.active ?? prev?.active ?? false,
      expired: inv?.expired ?? false,
      signed: inv?.signed ?? false,
      rejected: inv?.rejected ?? false,
      expiresAt: inv?.expiresAt ?? prev?.expiresAt ?? null,
      certificateName: inv?.certificateName ?? prev?.certificateName ?? null,
      failureReason: inv?.failureReason ?? "",
    });
    if (!inv || env.status !== "sent") continue;
    if (inv.expired && !inv.signed && !prev?.expired) {
      await appendEnvelopeEvent(env.id, env.companyId, {
        actor: `${s.name} <${s.email}>`,
        action: "invitation_expired",
        detail: { provider: "leegality", providerDocumentId: link.externalId, reason: inv.failureReason || "Deadline passed" },
      });
    }
    if (s.decision || (!inv.signed && !inv.rejected)) continue;
    const decision = inv.signed ? "sign" : "decline";
    const verification = verificationFor(inv.signType);
    const at = inv.signedAt ?? new Date().toISOString();
    const updated = rowsOf(
      await db.execute(sql`
        UPDATE "esign_signers" SET "decision" = ${decision}, "status" = 'responded', "verification" = ${verification},
          "comment" = ${inv.rejected ? inv.rejectionMessage : ""}, "signature_kind" = NULL, "signature_text" = ${inv.signed ? `Leegality ${inv.signType ?? "e-signature"}` : null},
          "responded_at" = ${at}, "document_hash" = ${link.pdfSha256}
        WHERE "id" = ${s.id} AND "company_id" = ${link.companyId} AND "decision" IS NULL RETURNING "id"`),
    );
    if (!updated.length) continue;
    await appendEnvelopeEvent(env.id, env.companyId, {
      actor: `${s.name} <${s.email}>`,
      action: "responded",
      detail: {
        decision,
        verification,
        provider: "leegality",
        providerDocumentId: link.externalId,
        signType: inv.signType,
        certificateName: inv.certificateName ?? undefined,
        signedAt: at,
        documentHash: link.pdfSha256,
        comment: inv.rejectionMessage || undefined,
      },
    });
    changes.push({ name: s.name, email: s.email, decision, verification });
  }
  if (changes.length) await recomputeOutcome(env.id, env.companyId, "leegality");

  let stamp = link.stamp;
  if (details.stamps && details.stamps.papers.length && !link.stamp?.papers?.length) {
    stamp = { ...(link.stamp ?? { kind: "group", group: "", value: Number(details.stamps.value) || 0 }), state: details.stamps.state, papers: details.stamps.papers };
    await appendEnvelopeEvent(env.id, env.companyId, { actor: "Leegality", action: "stamped", detail: { provider: "leegality", state: details.stamps.state, value: details.stamps.value, papers: details.stamps.papers } });
  }
  await db.execute(sql`
    UPDATE "esign_provider_documents" SET "status" = ${details.status || link.status}, "synced_at" = now(), "invites" = ${JSON.stringify(invites)}::jsonb,
      "signing_order" = ${details.signingOrder || link.signingOrder}, "stamp" = ${stamp ? JSON.stringify(stamp) : null}::jsonb
    WHERE "envelope_id" = ${link.envelopeId} AND "company_id" = ${link.companyId}`);

  let archived = Boolean(link.archivedAt);
  if (!archived && details.status === "COMPLETED") archived = await archiveSigned({ ...link, status: details.status }, cfg);
  return { changes, status: details.status, archived };
}

/**
 * Copies the signed PDF and Leegality's audit trail into the company's documents (encrypted on R2), once.
 * Only agreements of a cap-table company (company id "startup:<id>") have a document vault.
 */
export async function archiveSigned(link: ProviderLink, cfg: LeegalityConfig): Promise<boolean> {
  if (!link.companyId.startsWith(AGREEMENT_PREFIX)) return false;
  const startupId = link.companyId.slice(AGREEMENT_PREFIX.length);
  const db = await getDb();
  // Claim the job so two webhooks don't both archive.
  const claimed = rowsOf(
    await db.execute(sql`
      UPDATE "esign_provider_documents" SET "archived_at" = now()
      WHERE "envelope_id" = ${link.envelopeId} AND "company_id" = ${link.companyId} AND "archived_at" IS NULL RETURNING "envelope_id"`),
  );
  if (!claimed.length) return true;
  try {
    const [startup] = await db.select({ id: schema.startups.id, slug: schema.startups.slug, name: schema.startups.name }).from(schema.startups).where(eq(schema.startups.id, startupId)).limit(1);
    const env = await getEnvelope(link.envelopeId, link.companyId);
    if (!startup || !env) throw new Error("Company or agreement not found");
    const { uploadFile } = await import("@/lib/files/vault");
    const [signed, audit] = await Promise.all([fetchDocumentPdf(cfg, link.externalId, "DOCUMENT"), fetchDocumentPdf(cfg, link.externalId, "AUDIT_TRAIL")]);
    const base = env.title.replace(/[^A-Za-z0-9 ()_.,-]/g, "").trim().slice(0, 90) || "Agreement";
    const by = { userId: null, actor: "Leegality (automatic copy)" };
    const how = link.method === "dsc" ? "DSC" : "Aadhaar eSign";
    const category = AGREEMENT_FILE_CATEGORY[link.docType];
    const signedFile = await uploadFile({
      startup,
      filename: `${base} - signed.pdf`,
      bytes: signed,
      category,
      description: `${AGREEMENT_LABEL[link.docType]} signed by ${env.signers.length} through Leegality (${how}${link.method === "aadhaar_estamp" ? ", e-stamped" : ""}). Leegality document ${link.externalId}.`,
      by,
    });
    const auditFile = await uploadFile({
      startup,
      filename: `${base} - Leegality audit trail.pdf`,
      bytes: audit,
      category,
      description: `Leegality audit trail for "${env.title}" (Leegality document ${link.externalId}).`,
      by,
    });
    await db.execute(sql`
      UPDATE "esign_provider_documents" SET "signed_file_id" = ${signedFile.file.id}, "audit_file_id" = ${auditFile.file.id}
      WHERE "envelope_id" = ${link.envelopeId} AND "company_id" = ${link.companyId}`);
    await appendEnvelopeEvent(link.envelopeId, link.companyId, {
      actor: "Stakethread",
      action: "filed",
      detail: { provider: "leegality", signedFileId: signedFile.file.id, signedSha256: sha256Hex(signed), auditFileId: auditFile.file.id, auditSha256: sha256Hex(audit) },
    });
    return true;
  } catch (e) {
    // Release the claim so the next webhook or "check for new signatures" tries again.
    await db.execute(sql`UPDATE "esign_provider_documents" SET "archived_at" = NULL WHERE "envelope_id" = ${link.envelopeId} AND "company_id" = ${link.companyId} AND "signed_file_id" IS NULL`);
    logger.error("Could not file the signed agreement", { envelopeId: link.envelopeId, error: e instanceof Error ? e.message : String(e) });
    return false;
  }
}

/** The per-signer view the browser gets (never the links). */
export function publicInvites(link: ProviderLink) {
  return link.invites.map((i) => ({
    email: i.email,
    turn: i.signed || i.rejected ? "done" : i.expired ? "expired" : i.active ? "can_sign" : "waiting",
    expiresAt: i.expiresAt,
    certificateName: i.certificateName,
    failureReason: i.failureReason || null,
  }));
}
