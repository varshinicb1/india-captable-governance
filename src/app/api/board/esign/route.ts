import { NextResponse } from "next/server";
import { readJson } from "@/lib/access/http";
import { logger } from "@/lib/logger";
import { requireOpsAccess } from "@/lib/access/ops-guard";
import { appendAuditEntry } from "@/lib/security/audit-chain";
import { isEmailConfigured } from "@/lib/email/mailer";
import { type EnvelopeKind } from "@/lib/esign/core";
import { createEnvelope, listEnvelopes } from "@/lib/esign/store";
import { parseEnvelopeInput } from "@/lib/esign/input";

export const dynamic = "force-dynamic";
const NO_STORE = { "Cache-Control": "no-store" };

const KINDS: EnvelopeKind[] = ["document", "circular_resolution", "minutes", "members_resolution"];

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const g = await requireOpsAccess(req, "read", url.searchParams.get("company"), "secretarial");
    if (!g.ok) return g.response;
    const envelopes = await listEnvelopes(g.ctx.companyId, { meetingId: url.searchParams.get("meeting") ?? undefined });
    return NextResponse.json({ envelopes: envelopes.map(stripForList), emailCodes: isEmailConfigured() }, { headers: NO_STORE });
  } catch (err) {
    logger.error("Failed to list e-sign documents", { error: err instanceof Error ? err.message : String(err) });
    return NextResponse.json({ error: "Could not load documents." }, { status: 500, headers: NO_STORE });
  }
}

export async function POST(req: Request) {
  try {
    const read = await readJson(req, { optional: true });
    if (!read.ok) return read.response;
    const body = read.body as Record<string, unknown>;
    const g = await requireOpsAccess(req, "write", typeof body.companyId === "string" ? body.companyId : null, "secretarial");
    if (!g.ok) return g.response;
    const parsed = parseEnvelopeInput(body);
    if (typeof parsed === "string") return NextResponse.json({ error: parsed }, { status: 400, headers: NO_STORE });
    const kind = KINDS.includes(body.kind as EnvelopeKind) ? (body.kind as EnvelopeKind) : parsed.rule === "sec175" ? "circular_resolution" : "document";
    const id = await createEnvelope({
      companyId: g.ctx.companyId,
      kind,
      rule: parsed.rule,
      title: parsed.title,
      body: parsed.body,
      signers: parsed.signers,
      meetingId: typeof body.meetingId === "string" ? body.meetingId.slice(0, 100) : null,
      createdBy: g.ctx.actor,
      dueAt: parsed.dueAt,
    });
    await appendAuditEntry({
      actor: g.ctx.actor,
      action: "ESIGN_DRAFT_CREATED",
      resourceType: "esign_envelope",
      resourceId: id,
      summary: `Drafted "${parsed.title}" for ${parsed.signers.length} signer(s)`,
      metadata: { companyId: g.ctx.companyId, rule: parsed.rule },
    }).catch(() => {});
    return NextResponse.json({ id }, { status: 201, headers: NO_STORE });
  } catch (err) {
    logger.error("Failed to create e-sign document", { error: err instanceof Error ? err.message : String(err) });
    return NextResponse.json({ error: "Could not create the document." }, { status: 500, headers: NO_STORE });
  }
}

function stripForList<T extends { body: string; signers: Array<{ signatureImage: string | null }> }>(e: T) {
  return { ...e, body: e.body.slice(0, 280), signers: e.signers.map((s) => ({ ...s, signatureImage: null })) };
}
