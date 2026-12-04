import { NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { recordAudit } from "@/lib/audit/trail";
import { clientIpFromRequest } from "@/lib/security/auth";
import { consumeRateLimit } from "@/lib/security/throttle";
import { AGREEMENT_PREFIX } from "@/lib/esign/agreements";
import { getEnvelope } from "@/lib/esign/store";
import { leegalityConfig, verifyWebhookMac, webhookDocumentId } from "@/lib/esign/providers/leegality";
import { findLinkByExternalId, syncFromLeegality } from "@/lib/esign/providers/sync";

/**
 * Leegality calls this when an invitee signs or rejects. The body is only a hint: the MAC (HMAC-SHA1 of
 * the document id with our Private Salt) must match, and the new state is then read back from
 * Leegality's Details API. Any 2xx acknowledges; unknown documents are acknowledged and ignored.
 */

export const dynamic = "force-dynamic";
const H = { "Cache-Control": "no-store" };

export async function POST(req: Request) {
  const cfg = leegalityConfig();
  if (!cfg) return NextResponse.json({ error: "Not configured." }, { status: 404, headers: H });
  const rl = await consumeRateLimit(`leegality-webhook:${clientIpFromRequest(req)}`, 120, 60_000);
  if (!rl.allowed) return NextResponse.json({ error: "Too many requests." }, { status: 429, headers: H });
  const raw = await req.text();
  if (raw.length > 200_000) return NextResponse.json({ error: "Too large." }, { status: 413, headers: H });
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Bad JSON." }, { status: 400, headers: H });
  }
  const documentId = webhookDocumentId(body);
  if (!documentId || !verifyWebhookMac(cfg.salt, documentId, body.mac)) {
    logger.warn("Leegality webhook rejected", { reason: documentId ? "mac" : "no_document_id" });
    return NextResponse.json({ error: "Signature check failed." }, { status: 401, headers: H });
  }
  try {
    const link = await findLinkByExternalId(documentId);
    if (!link) return NextResponse.json({ ok: true, ignored: true }, { headers: H });
    const res = await syncFromLeegality(link, cfg);
    if (typeof res === "string") {
      logger.error("Leegality sync failed", { error: res });
      // 503 so Leegality retries, if it does.
      return NextResponse.json({ error: "Sync failed." }, { status: 503, headers: H });
    }
    if (res.changes.length) {
      const env = await getEnvelope(link.envelopeId, link.companyId);
      const startupId = link.companyId.startsWith(AGREEMENT_PREFIX) ? link.companyId.slice(AGREEMENT_PREFIX.length) : null;
      for (const c of res.changes) {
        // No request passed: the caller's IP is Leegality's server, not the signer's.
        await recordAudit(null, { guest: true, label: c.name, email: c.email, via: "leegality" }, {
          action: c.decision === "sign" ? "esign.signed" : "esign.declined",
          category: "signature",
          resourceType: "esign_envelope",
          resourceId: link.envelopeId,
          summary: `${c.name} ${c.decision === "sign" ? "signed" : "declined to sign"} "${env?.title ?? "an agreement"}" on Leegality (${c.verification.replace(/_/g, " ")})`,
          startupId,
          document: { kind: env?.kind ?? "document", title: env?.title ?? "", sha256: link.pdfSha256 },
          metadata: { provider: "leegality", providerDocumentId: documentId },
        });
      }
    }
    return NextResponse.json({ ok: true }, { headers: H });
  } catch (err) {
    logger.error("Leegality webhook failed", { error: err instanceof Error ? err.message : String(err) });
    return NextResponse.json({ error: "Failed." }, { status: 500, headers: H });
  }
}
