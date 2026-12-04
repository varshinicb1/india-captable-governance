import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { rowsOf } from "@/lib/security/store";
import { sha256Hex } from "@/lib/audit/trail";
import { appendEnvelopeEvent, getEnvelope, recomputeOutcome, type EnvelopeRecord } from "@/lib/esign/store";
import { createSignRequest, getDocumentDetails, leegalityConfig, LeegalityError, verificationFor, type LeegalityConfig } from "./leegality";

/**
 * Links an e-sign envelope to the document a provider holds. The envelope, its signers and its
 * hash-chained events stay the company's record; the provider runs identity checks (Aadhaar eSign,
 * DSC) and holds the signed PDF. Rows are always read with the envelope's company id.
 */

export type EsignProviderId = "builtin" | "leegality";

export function activeAgreementProvider(): EsignProviderId {
  return leegalityConfig() ? "leegality" : "builtin";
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
  })().catch((e) => {
    ready = null;
    throw e;
  });
  return ready;
}

function mapLink(r: Record<string, unknown>): ProviderLink {
  return {
    envelopeId: String(r.envelope_id),
    companyId: String(r.company_id),
    provider: "leegality",
    externalId: String(r.external_id),
    pdfSha256: String(r.pdf_sha256),
    pdfBytes: Number(r.pdf_bytes ?? 0),
    status: String(r.status),
    syncedAt: r.synced_at ? new Date(r.synced_at as string).toISOString() : null,
    production: Boolean(r.production),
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

/**
 * Sends a draft envelope through Leegality. On success the envelope is marked sent (no Stakethread
 * signing links are issued) and the provider's per-signer links are returned for delivery.
 */
export async function sendViaLeegality(
  env: EnvelopeRecord,
  actor: string,
  pdf: Uint8Array,
  meta: { ip: string; userAgent: string },
): Promise<{ links: Array<{ name: string; email: string; url: string | null }>; pdfSha256: string } | string> {
  const cfg = leegalityConfig();
  if (!cfg) return "Leegality is not set up.";
  if (env.status !== "draft" || env.signers.length === 0) return "Only a draft with at least one signer can be sent.";
  await ensureProviderTable();
  const pdfSha256 = sha256Hex(pdf);
  let created;
  try {
    created = await createSignRequest(cfg, {
      fileName: env.title,
      pdfBase64: Buffer.from(pdf).toString("base64"),
      reference: `stakethread-${env.id}`,
      invitees: env.signers.map((s) => ({ name: s.name, email: s.email })),
    });
  } catch (e) {
    return e instanceof LeegalityError ? `Leegality: ${e.message}` : "Could not reach Leegality. Try again in a minute.";
  }
  const db = await getDb();
  const due = env.dueAt ? new Date(env.dueAt) : new Date(Date.now() + 7 * 86_400_000);
  await db.execute(sql`
    INSERT INTO "esign_provider_documents" ("envelope_id", "company_id", "provider", "external_id", "pdf_sha256", "pdf_bytes", "production")
    VALUES (${env.id}, ${env.companyId}, 'leegality', ${created.documentId}, ${pdfSha256}, ${pdf.length}, ${cfg.production})`);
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
      sandbox: !cfg.production,
      pdfSha256,
      textHash: env.bodyHash,
      dueAt: due.toISOString(),
      signers: env.signers.map((s) => ({ name: s.name, email: s.email })),
    },
  });
  const byEmail = new Map(created.invitees.map((i) => [i.email, i.signUrl]));
  return { pdfSha256, links: env.signers.map((s, i) => ({ name: s.name, email: s.email, url: byEmail.get(s.email.toLowerCase()) ?? created.invitees[i]?.signUrl ?? null })) };
}

export interface SyncChange {
  name: string;
  email: string;
  decision: "sign" | "decline";
  verification: string;
}

/**
 * Reads the document's state from Leegality and records any new signature or rejection on the
 * envelope (as hash-chained events), then recomputes the outcome. Safe to call repeatedly.
 */
export async function syncFromLeegality(link: ProviderLink, cfgIn?: LeegalityConfig | null): Promise<{ changes: SyncChange[]; status: string } | string> {
  const cfg = cfgIn ?? leegalityConfig();
  if (!cfg) return "Leegality is not set up.";
  const env = await getEnvelope(link.envelopeId, link.companyId);
  if (!env) return "Not found.";
  let details;
  try {
    details = await getDocumentDetails(cfg, link.externalId);
  } catch (e) {
    return e instanceof LeegalityError ? `Leegality: ${e.message}` : "Could not reach Leegality.";
  }
  const db = await getDb();
  const changes: SyncChange[] = [];
  if (env.status === "sent") {
    for (let i = 0; i < env.signers.length; i++) {
      const s = env.signers[i]!;
      if (s.decision) continue;
      const inv = details.invitations.find((x) => x.email && x.email === s.email.toLowerCase()) ?? (details.invitations.length === env.signers.length ? details.invitations[i] : undefined);
      if (!inv || (!inv.signed && !inv.rejected)) continue;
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
        detail: { decision, verification, provider: "leegality", providerDocumentId: link.externalId, signType: inv.signType, signedAt: at, documentHash: link.pdfSha256, comment: inv.rejectionMessage || undefined },
      });
      changes.push({ name: s.name, email: s.email, decision, verification });
    }
    if (changes.length) await recomputeOutcome(env.id, env.companyId, "leegality");
  }
  await db.execute(sql`UPDATE "esign_provider_documents" SET "status" = ${details.status || link.status}, "synced_at" = now() WHERE "envelope_id" = ${link.envelopeId} AND "company_id" = ${link.companyId}`);
  return { changes, status: details.status };
}
