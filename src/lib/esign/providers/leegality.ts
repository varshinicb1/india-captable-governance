import crypto from "node:crypto";
import type { Verification } from "@/lib/esign/labels";
import type { LeegalityMethod } from "./methods";

export type { LeegalityMethod } from "./methods";

/**
 * Leegality (https://www.leegality.com) e-signing and e-stamping over its v3 REST API.
 * API reference: https://knowledge.leegality.com/llms.txt (every article has a .txt version).
 *
 * In v3 the eSign type, signing order, invitee slots and webhook URLs belong to a published WORKFLOW,
 * not to the request. So each signing method we offer is its own workflow id:
 *
 *  LEEGALITY_AUTH_TOKEN        Settings > API > Auth Token (sandbox and production have different tokens)
 *  LEEGALITY_PRIVATE_SALT      Settings > API > Private Salt (keys the webhook MAC)
 *  LEEGALITY_WORKFLOW_ID       PDF workflow, signers on Aadhaar eSign. Required; turns Leegality on.
 *  LEEGALITY_WORKFLOW_DSC      optional: same, signers on DSC token / cloud DSC
 *  LEEGALITY_WORKFLOW_ESTAMP   optional: Aadhaar eSign workflow with "Use stamps" on, the stamp group or
 *                              series chosen when it runs (we pass it per document)
 *  LEEGALITY_ENV               "production" for app1.leegality.com; anything else uses the sandbox
 *
 * Every workflow: Webhook URL and Error Webhook URL = https://<app>/api/esign/leegality/webhook,
 * webhook version v2.5, "Allow sender to make changes while running" on, enough signer slots.
 *
 * Only the document id in a webhook is trusted (it is what the MAC covers). Every status change is
 * read back from the Details API before it is recorded.
 */

export interface LeegalityConfig {
  token: string;
  salt: string;
  /** The Aadhaar eSign workflow (always present). */
  workflowId: string;
  workflows: Partial<Record<LeegalityMethod, string>>;
  baseUrl: string;
  production: boolean;
}

export function leegalityConfig(): LeegalityConfig | null {
  const token = process.env.LEEGALITY_AUTH_TOKEN?.trim();
  const salt = process.env.LEEGALITY_PRIVATE_SALT?.trim();
  const workflowId = process.env.LEEGALITY_WORKFLOW_ID?.trim();
  if (!token || !salt || !workflowId) return null;
  const production = process.env.LEEGALITY_ENV?.trim().toLowerCase() === "production";
  const workflows: Partial<Record<LeegalityMethod, string>> = { aadhaar: workflowId };
  const dsc = process.env.LEEGALITY_WORKFLOW_DSC?.trim();
  const estamp = process.env.LEEGALITY_WORKFLOW_ESTAMP?.trim();
  if (dsc) workflows.dsc = dsc;
  if (estamp) workflows.aadhaar_estamp = estamp;
  // LEEGALITY_BASE_URL points at a local stand-in for development screenshots; never honoured in production.
  const devBase = process.env.NODE_ENV !== "production" ? process.env.LEEGALITY_BASE_URL?.trim() : undefined;
  return { token, salt, workflowId, workflows, production, baseUrl: devBase || (production ? "https://app1.leegality.com" : "https://sandbox.leegality.com") };
}

/** The signing methods this deployment has a workflow for, in display order. */
export function availableMethods(cfg: LeegalityConfig | null): LeegalityMethod[] {
  if (!cfg) return [];
  return (["aadhaar", "dsc", "aadhaar_estamp"] as const).filter((m) => Boolean(cfg.workflows[m]));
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

async function callJson(cfg: LeegalityConfig, path: string, init: RequestInit = {}): Promise<Json> {
  const res = await call(cfg, path, init);
  let body: Json;
  try {
    body = (await res.json()) as Json;
  } catch {
    throw new LeegalityError(`Leegality answered ${res.status} without JSON.`);
  }
  return unwrap(body);
}

const IRN_UNSAFE = /[^A-Za-z0-9+|\-:(),_.[\]&/@ ]/g;
export const safeIrn = (s: string) => s.replace(IRN_UNSAFE, "").slice(0, 255);

/** A sign URL is only ever one of Leegality's own hosts; anything else is dropped. */
export function safeSignUrl(v: unknown): string | null {
  if (typeof v !== "string") return null;
  try {
    const u = new URL(v);
    return u.protocol === "https:" && /^(app1|sandbox)\.leegality\.com$/.test(u.hostname) && /^\/sign\/[A-Za-z0-9-]{8,80}$/.test(u.pathname) ? `${u.origin}${u.pathname}` : null;
  } catch {
    return null;
  }
}

/** Leegality's "customise signing journey": send the signer back to us after signing. */
export function withRedirect(signUrl: string, redirectUrl: string | null): string {
  if (!redirectUrl) return signUrl;
  const u = new URL(signUrl);
  u.searchParams.set("redirectUrl", redirectUrl);
  u.searchParams.set("timer", "8");
  return u.toString();
}

export interface LeegalityInvitee {
  name: string;
  email: string;
  signUrl: string | null;
  active: boolean;
}

/** Stamp paper to attach. Either a state stamp group with a total duty value, or one series with a count. */
export type StampChoice = { kind: "group"; group: string; value: number } | { kind: "series"; series: string; quantity: number };

export function parseStampChoice(v: unknown): StampChoice | string | null {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v !== "object") return "Choose the stamp paper again.";
  const o = v as Json;
  if (o.kind === "group") {
    const group = String(o.group ?? "").trim();
    const value = Number(o.value);
    if (!/^[A-Za-z0-9]{2,12}$/.test(group)) return "Choose the state for the stamp paper.";
    if (!Number.isInteger(value) || value < 1 || value > 10_000_000) return "Enter the stamp duty in whole rupees.";
    return { kind: "group", group, value };
  }
  if (o.kind === "series") {
    const series = String(o.series ?? "").trim();
    const quantity = Number(o.quantity ?? 1);
    if (!/^[0-9]{1,6}$/.test(series)) return "Choose the stamp paper again.";
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 99) return "Use between 1 and 99 stamp papers.";
    return { kind: "series", series, quantity };
  }
  return "Choose the stamp paper again.";
}

export async function createSignRequest(
  cfg: LeegalityConfig,
  input: {
    fileName: string;
    pdfBase64: string;
    reference: string;
    invitees: Array<{ name: string; email: string }>;
    method?: LeegalityMethod;
    stamp?: StampChoice | null;
    cc?: Array<{ name: string; email: string }>;
  },
): Promise<{ documentId: string; invitees: LeegalityInvitee[] }> {
  const method = input.method ?? "aadhaar";
  const profileId = cfg.workflows[method];
  if (!profileId) throw new LeegalityError("This signing method is not set up yet.", "method");
  // Ask Leegality to score how close the name on the Aadhaar / DSC certificate is to the name we hold.
  // Whether a low score blocks signing is the department setting on Leegality; the score goes on its audit trail.
  const check = { verifySmartName: true };
  const body: Json = {
    profileId,
    file: { name: safeIrn(input.fileName) || "Agreement", file: input.pdfBase64 },
    invitees: input.invitees.map((i) => ({
      name: i.name.slice(0, 255),
      email: i.email,
      ...(method === "dsc" ? { dscConfig: check } : { aadhaarConfig: check }),
    })),
    irn: safeIrn(input.reference),
  };
  if (input.cc?.length) body.cc = input.cc.slice(0, 5).map((c) => ({ name: c.name.slice(0, 255), email: c.email }));
  if (input.stamp?.kind === "group") Object.assign(body, { seriesGroup: input.stamp.group, stampValue: String(input.stamp.value) });
  if (input.stamp?.kind === "series") {
    if (input.stamp.quantity === 1) body.stampSeries = input.stamp.series;
    else body.multipleStampSeries = [{ stampSeries: input.stamp.series, seriesQuantity: String(input.stamp.quantity) }];
  }
  const data = await callJson(cfg, "/api/v3.0/sign/request", { method: "POST", body: JSON.stringify(body) });
  const documentId = String(data.documentId ?? "");
  if (!/^[A-Za-z0-9_-]{4,100}$/.test(documentId)) throw new LeegalityError("Leegality did not return a document id.");
  const invitees = (Array.isArray(data.invitees) ? (data.invitees as Json[]) : []).map((i) => ({
    name: String(i.name ?? ""),
    email: String(i.email ?? "").toLowerCase(),
    signUrl: safeSignUrl(i.signUrl),
    active: i.active !== false,
  }));
  return { documentId, invitees };
}

export interface LeegalityInvitation {
  name: string;
  email: string;
  signUrl: string | null;
  /** It is this person's turn (signing order). */
  active: boolean;
  signed: boolean;
  rejected: boolean;
  expired: boolean;
  signedAt: string | null;
  expiresAt: string | null;
  rejectionMessage: string;
  failureReason: string;
  signType: string | null;
  /** Name on the Aadhaar / DSC certificate used to sign. */
  certificateName: string | null;
}

export interface LeegalityStampPaper {
  series: string;
  amount: string;
  serialNumber: string;
}

export interface LeegalityDetails {
  status: "DRAFT" | "SENT" | "COMPLETED" | string;
  signingOrder: boolean;
  stamps: { state: string; value: string; papers: LeegalityStampPaper[] } | null;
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

/** Webhooks say "AADHAAR" / "DSC"; the Details API says "Aadhaar eSign" / "DSC Token" / "Cloud DSC". */
export function normaliseSignType(v: unknown): string | null {
  if (typeof v !== "string" || !v.trim()) return null;
  const s = v.trim().toUpperCase().replace(/[\s-]+/g, "_");
  if (s.includes("NESL")) return "NESL_SIGN";
  if (s.includes("AADHAAR")) return "AADHAAR";
  if (s.includes("DOC_SIGNER") || s.includes("DOCSIGNER")) return "DOC_SIGNER";
  if (s.includes("DSC")) return "DSC";
  if (s.includes("VIRTUAL")) return "VIRTUAL_SIGN";
  if (s.includes("QUICK")) return "QUICK_SIGN";
  return s.slice(0, 40);
}

const DETAIL_FLAGS = [
  "document_requestSigningOrder",
  "stampDetails",
  "stampDetails_stamps",
  "invitations_invitationStatus_signRejectionMessage",
  "invitations_invitationStatus_failureReason",
  "invitations_certificateData",
];

export async function getDocumentDetails(cfg: LeegalityConfig, documentId: string): Promise<LeegalityDetails> {
  const q = new URLSearchParams({ documentId, ...Object.fromEntries(DETAIL_FLAGS.map((f) => [f, "true"])) });
  const data = await callJson(cfg, `/api/v3.3/document/details?${q}`);
  const doc = (data.document as Json) ?? data;
  const list = Array.isArray(data.invitations) ? (data.invitations as Json[]) : Array.isArray(doc.invitations) ? (doc.invitations as Json[]) : [];
  const sd = data.stampDetails as Json | undefined;
  const papers = Array.isArray(sd?.stamps) ? (sd!.stamps as Json[]) : [];
  return {
    status: String(doc.status ?? data.status ?? "").toUpperCase(),
    signingOrder: doc.requestSigningOrder === true,
    stamps:
      sd && (sd.state || papers.length)
        ? {
            state: String(sd.state ?? "").slice(0, 60),
            value: String(sd.stampValue ?? "").slice(0, 20),
            papers: papers.slice(0, 99).map((p) => ({ series: String(p.series ?? "").slice(0, 20), amount: String(p.amount ?? "").slice(0, 20), serialNumber: String(p.serialNumber ?? "").slice(0, 80) })),
          }
        : null,
    invitations: list.map((i) => {
      const st = ((i.invitationStatus as Json) ?? i) as Json;
      const cert = (i.certificateData as Json | undefined) ?? undefined;
      return {
        name: String(i.name ?? ""),
        email: String(i.email ?? "").toLowerCase(),
        signUrl: safeSignUrl(i.invitationUrl ?? i.signUrl),
        active: st.active === true,
        signed: st.signed === true,
        rejected: st.rejected === true,
        expired: st.expired === true,
        signedAt: parseLeegalityDate(st.signDate ?? st.signedOn),
        expiresAt: parseLeegalityDate(st.expiryDate),
        rejectionMessage: String(st.signRejectionMessage ?? "").slice(0, 500),
        failureReason: String(st.failureReason ?? "").slice(0, 300),
        signType: normaliseSignType(i.usedSignatureType ?? i.signType ?? st.signType),
        certificateName: typeof cert?.name === "string" ? cert.name.slice(0, 200) : null,
      };
    }),
  };
}

/** The signed PDF or Leegality's audit trail (the audit trail only once the document is completed). */
export async function fetchDocumentPdf(cfg: LeegalityConfig, documentId: string, kind: "DOCUMENT" | "AUDIT_TRAIL"): Promise<Uint8Array> {
  const q = new URLSearchParams({ documentId, documentDownloadType: kind });
  const res = await call(cfg, `/api/v3.1/document/fetchDocument?${q}`);
  const type = res.headers.get("content-type") ?? "";
  if (type.includes("application/json")) unwrap((await res.json()) as Json);
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes.length < 5 || String.fromCharCode(...bytes.slice(0, 5)) !== "%PDF-") throw new LeegalityError("Leegality did not return a PDF.");
  return bytes;
}

/** Emails (and texts) the invitation again to signers who haven't signed. Leegality allows 5 per signer. */
export async function resendInvitations(cfg: LeegalityConfig, signUrls: string[]): Promise<Array<{ signUrl: string; ok: boolean; message: string }>> {
  const data = await callJson(cfg, "/api/v3.0/sign/request/resend", { method: "POST", body: JSON.stringify({ signUrls: signUrls.slice(0, 15) }) });
  return (Array.isArray(data.invitations) ? (data.invitations as Json[]) : []).map((r) => ({ signUrl: String(r.signUrl ?? ""), ok: Number(r.status) === 1, message: String(r.message ?? "").slice(0, 300) }));
}

/** Lets a later signer sign now, out of the signing order (does not change the order for anyone else). */
export async function activateInvitation(cfg: LeegalityConfig, signUrl: string): Promise<void> {
  await callJson(cfg, `/api/v3.1/invitation/activate?${new URLSearchParams({ signUrl })}`, { method: "PUT" });
}

/** Re-opens expired invitations (deadline passed, or the certificate check failed) for `days` more days. */
export async function reactivateDocument(cfg: LeegalityConfig, documentId: string, days: number): Promise<void> {
  await callJson(cfg, "/api/v3.0/sign/request/reactivate", { method: "POST", body: JSON.stringify({ documentId, expiryDays: Math.min(60, Math.max(1, Math.round(days))) }) });
}

/** Removes one unsigned invitation, so that person can no longer sign. Signatures already made stay. */
export async function deleteInvitation(cfg: LeegalityConfig, signUrl: string): Promise<void> {
  await callJson(cfg, `/api/v3.0/sign/request/invitation?${new URLSearchParams({ signUrl })}`, { method: "DELETE" });
}

export interface StampOptions {
  groups: Array<{ number: string; name: string; state: string; max: number }>;
  series: Array<{ number: string; state: string; denomination: number; unused: number | null }>;
}

/** Stamp groups (one per state) and stamp series held in the Leegality account. */
export async function listStampOptions(cfg: LeegalityConfig): Promise<StampOptions> {
  const [groups, series] = await Promise.all([
    callJson(cfg, "/api/v3.0/series/groups/list"),
    callJson(cfg, `/api/v3.1/series/list?${new URLSearchParams({ unused: "true" })}`),
  ]);
  return {
    groups: (Array.isArray(groups.seriesGroups) ? (groups.seriesGroups as Json[]) : []).map((g) => ({
      number: String(g.groupNumber ?? "").slice(0, 20),
      name: String(g.groupName ?? "").slice(0, 80),
      state: String(g.state ?? "").slice(0, 60),
      max: Number(g.maximumValuePermitted ?? 0) || 0,
    })),
    series: (Array.isArray(series.seriesList) ? (series.seriesList as Json[]) : []).map((s) => ({
      number: String(s.seriesNumber ?? "").slice(0, 20),
      state: String(s.state ?? "").slice(0, 60),
      denomination: Number(s.denomination ?? 0) || 0,
      unused: s.unused === undefined ? null : Number(s.unused) || 0,
    })),
  };
}

/** eSign credits left in the (shared) Leegality wallet. */
export async function walletUnused(cfg: LeegalityConfig): Promise<number | null> {
  const data = await callJson(cfg, "/api/v3.0/wallet/balance/details");
  const n = Number(data.unused);
  return Number.isFinite(n) ? n : null;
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
  const t = normaliseSignType(signType);
  if (t === "AADHAAR" || t === "NESL_SIGN") return "aadhaar_esign";
  if (t === "DSC") return "dsc";
  return "provider_esign";
}
