import crypto from "node:crypto";
import type { Verification } from "@/lib/esign/labels";

/**
 * Leegality (https://www.leegality.com) e-signing over its v3 REST API.
 *
 * Set as Worker secrets:
 *  LEEGALITY_AUTH_TOKEN    Settings > API > Auth Token (sandbox and production have different tokens)
 *  LEEGALITY_PRIVATE_SALT  Settings > API > Private Salt (keys the webhook MAC)
 *  LEEGALITY_WORKFLOW_ID   a published workflow: PDF document, Signer invitees, Aadhaar eSign; its
 *                          Webhook URL and Error Webhook URL point at /api/esign/leegality/webhook
 *  LEEGALITY_ENV           "production" for app1.leegality.com; anything else uses the sandbox
 *
 * Only the document id in a webhook is trusted (it is what the MAC covers). Every status change is
 * read back from the Details API before it is recorded.
 */

export interface LeegalityConfig {
  token: string;
  salt: string;
  workflowId: string;
  baseUrl: string;
  production: boolean;
}

export function leegalityConfig(): LeegalityConfig | null {
  const token = process.env.LEEGALITY_AUTH_TOKEN?.trim();
  const salt = process.env.LEEGALITY_PRIVATE_SALT?.trim();
  const workflowId = process.env.LEEGALITY_WORKFLOW_ID?.trim();
  if (!token || !salt || !workflowId) return null;
  const production = process.env.LEEGALITY_ENV?.trim().toLowerCase() === "production";
  return { token, salt, workflowId, production, baseUrl: production ? "https://app1.leegality.com" : "https://sandbox.leegality.com" };
}

export class LeegalityError extends Error {
  constructor(message: string, readonly code: string | null = null) {
    super(message);
  }
}

type Json = Record<string, unknown>;

async function call(cfg: LeegalityConfig, path: string, init: RequestInit = {}): Promise<Response> {
  const res = await fetch(`${cfg.baseUrl}${path}`, {
    ...init,
    headers: { "X-Auth-Token": cfg.token, "Content-Type": "application/json", Accept: "application/json, application/pdf", ...(init.headers ?? {}) },
    signal: AbortSignal.timeout(25_000),
  });
  if (res.status === 401 || res.status === 403) throw new LeegalityError("Leegality refused the API token. Check LEEGALITY_AUTH_TOKEN and LEEGALITY_ENV.", "auth");
  return res;
}

/** Leegality answers errors with HTTP 200 and status 0, so the body decides. */
function unwrap(body: Json): Json {
  const messages = Array.isArray(body.messages) ? (body.messages as Json[]) : [];
  if (Number(body.status) !== 1) {
    const m = messages[0];
    throw new LeegalityError(String(m?.message ?? "Leegality could not process the request."), m?.code ? String(m.code) : null);
  }
  return (body.data as Json) ?? {};
}

const IRN_UNSAFE = /[^A-Za-z0-9+|\-:(),_.[\]&/@ ]/g;
export const safeIrn = (s: string) => s.replace(IRN_UNSAFE, "").slice(0, 255);

export interface LeegalityInvitee {
  name: string;
  email: string;
  signUrl: string | null;
}

export async function createSignRequest(
  cfg: LeegalityConfig,
  input: { fileName: string; pdfBase64: string; reference: string; invitees: Array<{ name: string; email: string }> },
): Promise<{ documentId: string; invitees: LeegalityInvitee[] }> {
  const res = await call(cfg, "/api/v3.0/sign/request", {
    method: "POST",
    body: JSON.stringify({
      profileId: cfg.workflowId,
      file: { name: safeIrn(input.fileName) || "Agreement", file: input.pdfBase64 },
      invitees: input.invitees.map((i) => ({ name: i.name.slice(0, 255), email: i.email })),
      irn: safeIrn(input.reference),
    }),
  });
  const data = unwrap((await res.json()) as Json);
  const documentId = String(data.documentId ?? "");
  if (!documentId) throw new LeegalityError("Leegality did not return a document id.");
  const invitees = (Array.isArray(data.invitees) ? (data.invitees as Json[]) : []).map((i) => ({
    name: String(i.name ?? ""),
    email: String(i.email ?? "").toLowerCase(),
    signUrl: typeof i.signUrl === "string" && i.signUrl.startsWith("https://") ? i.signUrl : null,
  }));
  return { documentId, invitees };
}

export interface LeegalityInvitation {
  name: string;
  email: string;
  signed: boolean;
  rejected: boolean;
  expired: boolean;
  signedAt: string | null;
  rejectionMessage: string;
  signType: string | null;
}

export interface LeegalityDetails {
  status: "DRAFT" | "SENT" | "COMPLETED" | string;
  invitations: LeegalityInvitation[];
}

/** "DD-MM-YYYY HH:MM:SS" (India time) or ISO, to ISO. */
export function parseLeegalityDate(v: unknown): string | null {
  if (typeof v !== "string" || !v.trim()) return null;
  const m = v.trim().match(/^(\d{2})-(\d{2})-(\d{4})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (m) return new Date(`${m[3]}-${m[2]}-${m[1]}T${m[4]}:${m[5]}:${m[6] ?? "00"}+05:30`).toISOString();
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export async function getDocumentDetails(cfg: LeegalityConfig, documentId: string): Promise<LeegalityDetails> {
  const q = new URLSearchParams({ documentId, invitations_invitationStatus_signRejectionMessage: "true" });
  const res = await call(cfg, `/api/v3.3/document/details?${q}`);
  const data = unwrap((await res.json()) as Json);
  const doc = (data.document as Json) ?? data;
  const list = Array.isArray(data.invitations) ? (data.invitations as Json[]) : Array.isArray(doc.invitations) ? (doc.invitations as Json[]) : [];
  return {
    status: String(doc.status ?? data.status ?? "").toUpperCase(),
    invitations: list.map((i) => {
      const st = ((i.invitationStatus as Json) ?? i) as Json;
      return {
        name: String(i.name ?? ""),
        email: String(i.email ?? "").toLowerCase(),
        signed: st.signed === true,
        rejected: st.rejected === true,
        expired: st.expired === true,
        signedAt: parseLeegalityDate(st.signDate ?? st.signedOn),
        rejectionMessage: String(st.signRejectionMessage ?? "").slice(0, 500),
        signType: typeof (i.signType ?? st.signType) === "string" ? String(i.signType ?? st.signType).toUpperCase() : null,
      };
    }),
  };
}

/** The signed PDF or Leegality's audit trail (only once the document is completed). */
export async function fetchDocumentPdf(cfg: LeegalityConfig, documentId: string, kind: "DOCUMENT" | "AUDIT_TRAIL"): Promise<Uint8Array> {
  const q = new URLSearchParams({ documentId, documentDownloadType: kind });
  const res = await call(cfg, `/api/v3.1/document/fetchDocument?${q}`);
  const type = res.headers.get("content-type") ?? "";
  if (type.includes("application/json")) unwrap((await res.json()) as Json);
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes.length < 5 || String.fromCharCode(...bytes.slice(0, 5)) !== "%PDF-") throw new LeegalityError("Leegality did not return a PDF.");
  return bytes;
}

/** Webhook MAC: hex HMAC-SHA1 of the document id, keyed by the Private Salt. */
export function webhookMac(salt: string, documentId: string): string {
  return crypto.createHmac("sha1", salt).update(documentId).digest("hex");
}

export function verifyWebhookMac(salt: string, documentId: string, mac: unknown): boolean {
  if (typeof mac !== "string" || !/^[0-9a-f]{40}$/i.test(mac)) return false;
  const want = Buffer.from(webhookMac(salt, documentId), "hex");
  const got = Buffer.from(mac.toLowerCase(), "hex");
  return want.length === got.length && crypto.timingSafeEqual(want, got);
}

/** The document id from either webhook shape (v3: top level; Webhook 4.0: document.documentId). */
export function webhookDocumentId(body: Json): string | null {
  const v = body.documentId ?? (body.document as Json | undefined)?.documentId;
  return typeof v === "string" && /^[A-Za-z0-9_-]{4,100}$/.test(v) ? v : null;
}

export function verificationFor(signType: string | null): Verification {
  if (signType === "AADHAAR") return "aadhaar_esign";
  if (signType === "DSC") return "dsc";
  return "provider_esign";
}
