import { NextResponse } from "next/server";
import { readJson } from "@/lib/access/http";
import { logger } from "@/lib/logger";
import { appendAuditEntry } from "@/lib/security/audit-chain";
import { clientIpFromRequest } from "@/lib/security/auth";
import { appBaseUrl, isEmailConfigured, sendEmail } from "@/lib/email/mailer";
import { getLetterhead } from "@/lib/ops/store";
import { RULE_LABEL } from "@/lib/esign/core";
import { parseEnvelopeInput } from "@/lib/esign/input";
import {
  getEnvelope,
  listEnvelopeEvents,
  listVersions,
  reissueLinks,
  reviseEnvelope,
  sendEnvelope,
  updateDraft,
  verifyEnvelopeEvents,
  voidEnvelope,
} from "@/lib/esign/store";
import { requireBoardRecordAccess } from "@/lib/board/guard";

export const dynamic = "force-dynamic";
const NO_STORE = { "Cache-Control": "no-store" };

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const g = await requireBoardRecordAccess(req, "read", "envelope", id);
    if (!g.ok) return g.response;
    const envelope = await getEnvelope(id, g.ctx.companyId);
    if (!envelope) return NextResponse.json({ error: "Not found." }, { status: 404, headers: NO_STORE });
    const [events, versions] = await Promise.all([listEnvelopeEvents(id, g.ctx.companyId), listVersions(g.ctx.companyId, "envelope", id)]);
    return NextResponse.json({ envelope, events, versions, chain: verifyEnvelopeEvents(events), emailCodes: isEmailConfigured() }, { headers: NO_STORE });
  } catch (err) {
    logger.error("Failed to load e-sign document", { error: err instanceof Error ? err.message : String(err) });
    return NextResponse.json({ error: "Could not load the document." }, { status: 500, headers: NO_STORE });
  }
}

type Link = { signerId: string; name: string; email: string; token: string };

async function deliver(req: Request, companyId: string, title: string, rule: keyof typeof RULE_LABEL, links: Link[], dueAt: string | null, reminder: boolean) {
  const base = appBaseUrl(req);
  const company = await getLetterhead(companyId).catch(() => null);
  const emailOn = isEmailConfigured();
  const out: Array<{ name: string; email: string; url: string | null; emailed: boolean }> = [];
  for (const l of links) {
    const url = `${base}/sign/${l.token}`;
    let emailed = false;
    if (emailOn) {
      const r = await sendEmail({
        kind: "esign_request",
        to: l.email,
        mood: reminder ? "point" : undefined,
        subject: `${reminder ? "Reminder: " : ""}${company?.companyName ?? "A company"} asks you to ${rule === "all_sign" ? "sign" : "approve"}: ${title}`,
        text: `Hello ${l.name},\n\n${company?.companyName ?? "A company"} has sent you "${title}" (${RULE_LABEL[rule]}).${dueAt ? `\n\nPlease respond by ${new Date(dueAt).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" })}.` : ""}\n\nThe link is private to you. We'll email you a one-time code when you sign.`,
        action: { label: "Review and respond", url },
      });
      emailed = r.delivered;
    }
    // Links are shown to the sender only when email isn't available, so they can be passed on by hand.
    out.push({ name: l.name, email: l.email, url: emailed ? null : url, emailed });
  }
  return out;
}

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const g = await requireBoardRecordAccess(req, "write", "envelope", id);
    if (!g.ok) return g.response;
    const companyId = g.ctx.companyId;
    const read = await readJson(req, { optional: true });
    if (!read.ok) return read.response;
    const body = read.body as Record<string, unknown>;
    const action = body.action;
    const env = await getEnvelope(id, companyId);
    if (!env) return NextResponse.json({ error: "Not found." }, { status: 404, headers: NO_STORE });
    const m = { ip: clientIpFromRequest(req), userAgent: req.headers.get("user-agent") ?? "" };

    if (action === "edit") {
      const parsed = parseEnvelopeInput(body);
      if (typeof parsed === "string") return NextResponse.json({ error: parsed }, { status: 400, headers: NO_STORE });
      const ok = await updateDraft(id, companyId, { ...parsed, note: typeof body.note === "string" ? body.note.slice(0, 200) : undefined }, g.ctx.actor);
      if (!ok) return NextResponse.json({ error: "Only drafts can be edited. Revise the document first." }, { status: 409, headers: NO_STORE });
    } else if (action === "send") {
      const links = await sendEnvelope(id, companyId, g.ctx.actor, m);
      if (!links) return NextResponse.json({ error: "Only a draft with at least one signer can be sent." }, { status: 409, headers: NO_STORE });
      const fresh = await getEnvelope(id, companyId);
      const delivery = await deliver(req, companyId, env.title, env.rule, links, fresh?.dueAt ?? null, false);
      await appendAuditEntry({ actor: g.ctx.actor, action: "ESIGN_SENT", resourceType: "esign_envelope", resourceId: id, summary: `Sent "${env.title}" to ${links.length} signer(s)`, metadata: { companyId, documentHash: env.bodyHash } }).catch(() => {});
      return NextResponse.json({ ok: true, delivery }, { headers: NO_STORE });
    } else if (action === "remind") {
      const links = await reissueLinks(id, companyId, g.ctx.actor, typeof body.signerId === "string" ? body.signerId : undefined);
      const delivery = await deliver(req, companyId, env.title, env.rule, links, env.dueAt, true);
      return NextResponse.json({ ok: true, delivery }, { headers: NO_STORE });
    } else if (action === "void") {
      const ok = await voidEnvelope(id, companyId, g.ctx.actor, typeof body.reason === "string" ? body.reason.slice(0, 300) : "");
      if (!ok) return NextResponse.json({ error: "This document is already closed." }, { status: 409, headers: NO_STORE });
      await appendAuditEntry({ actor: g.ctx.actor, action: "ESIGN_VOIDED", resourceType: "esign_envelope", resourceId: id, summary: `Withdrew "${env.title}"`, metadata: { companyId } }).catch(() => {});
    } else if (action === "revise") {
      const ok = await reviseEnvelope(id, companyId, g.ctx.actor);
      if (!ok) return NextResponse.json({ error: "Only a document that is out for signature can be revised." }, { status: 409, headers: NO_STORE });
    } else {
      return NextResponse.json({ error: "Unknown action." }, { status: 400, headers: NO_STORE });
    }
    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  } catch (err) {
    logger.error("Failed to update e-sign document", { error: err instanceof Error ? err.message : String(err) });
    return NextResponse.json({ error: "Could not update the document." }, { status: 500, headers: NO_STORE });
  }
}
